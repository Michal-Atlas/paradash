import { buildMatcher } from '../linker/matcher';
import { flattenChapters } from '../model/conditions';
import {
  newEntity,
  type Adventure,
  type AnalysisSettings,
  type Anchor,
  type Chapter,
  type Clearance,
  type Entity,
} from '../model/types';
import { rangeToAnchors, type Block, type DocText } from './layout';

export interface LocationSuggestion {
  key: string;
  title: string;
  page: number;
  /** text range of heading + section (up to the next location heading) */
  start: number;
  end: number;
  anchors: Anchor[];
  /** the heading line alone */
  headingAnchors: Anchor[];
  /** suggested parent chapter (a user chapter starting at or before this page) */
  parentId?: string;
  /** an existing chapter with the same title */
  existingId?: string;
  /** the heading spans the page's columns: likely a chapter title, not a location */
  spanning: boolean;
}

export interface CharacterSuggestion {
  key: string;
  /** full form, e.g. "Randalf-R-ALF-1" */
  name: string;
  /** short form, e.g. "Randalf-R" */
  short: string;
  first: string;
  clearance?: Clearance;
  aliases: string[];
  mentions: number;
  description: string;
  descStart: number;
  descEnd: number;
  anchors: Anchor[];
  /** keys of the location suggestions whose sections mention the character */
  locations: string[];
  existingId?: string;
}

export interface AnalysisResult {
  locations: LocationSuggestion[];
  characters: CharacterSuggestion[];
  /** existing (non-detected) entities -> location keys where they are mentioned */
  existingMentions: Record<string, string[]>;
}

// ------------------------------------------------------------------ characters

const DASH = String.raw`\s?[-‐‑–—~=]\s?`;
const RANK = String.raw`(?:IR|ULTRAVIOLET|UV|[ROYGBIVU0])`;
/** Name-R-ABC-1, tolerant to common OCR misreads (1/l/I, 0/O, spaces around dashes). */
export const CHARACTER_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(\p{Lu}[\p{L}0-9']{1,20})${DASH}(${RANK})${DASH}([A-Z01]{3})${DASH}([0-9OoIlS|]{1,2})(?![\p{L}\p{N}])`,
  'gu',
);

const normRank = (r: string): Clearance => {
  const u = r.toUpperCase().replace(/0/g, 'O');
  if (u === 'UV' || u === 'ULTRAVIOLET') return 'U';
  return u as Clearance;
};

const normName = (n: string) => {
  // digits inside a word are OCR misreads of letters
  const fixed = n.replace(/1|\|/g, 'l').replace(/0/g, 'o').replace(/5/g, 's');
  return fixed[0].toUpperCase() + fixed.slice(1);
};
const normLetters = (l: string) => l.toUpperCase().replace(/0/g, 'O').replace(/1/g, 'I');
const normNumber = (n: string) => n.replace(/[OoQ]/g, '0').replace(/[Il|]/g, '1').replace(/S/g, '5');

export interface CharacterHit {
  start: number;
  end: number;
  raw: string;
  name: string;
  rank: Clearance;
  letters: string;
  number: string;
}

export function findCharacterHits(text: string): CharacterHit[] {
  const out: CharacterHit[] = [];
  for (const m of text.matchAll(CHARACTER_RE)) {
    out.push({
      start: m.index!,
      end: m.index! + m[0].length,
      raw: m[0],
      name: normName(m[1]),
      rank: normRank(m[2]),
      letters: normLetters(m[3]),
      number: normNumber(m[4]),
    });
  }
  return out;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const lc = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase();

/** Regex for the short form Name-R, tolerant to dash spacing (not followed by another -ABC). */
function shortRe(name: string, rank: string): RegExp {
  return new RegExp(
    String.raw`(?<![\p{L}\p{N}])${escapeRe(name)}${DASH}${escapeRe(rank)}(?![\p{L}\p{N}])`,
    'giu',
  );
}

// ------------------------------------------------------------------ locations

function titleOf(text: string): string {
  let t = text
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/[^\p{L}\p{N}).!?'"]+$/u, '')
    .trim();
  const letters = t.replace(/[^\p{L}]/gu, '');
  if (letters && letters === letters.toUpperCase()) {
    t = t.toLowerCase().replace(/(^|[\s\-/(&])(\p{L})/gu, (_, p, c) => p + c.toUpperCase());
  }
  return t;
}

function isLocationHeading(b: Block, text: string): boolean {
  if (b.kind !== 'heading') return false;
  const t = text.slice(b.start, b.end);
  const letters = t.replace(/[^\p{L}]/gu, '').length;
  return letters >= 2 && t.length <= 90;
}

// ------------------------------------------------------------------ main

export function detect(doc: DocText, adv: Adventure, settings: AnalysisSettings): AnalysisResult {
  const { text, blocks } = doc;
  const flat = flattenChapters(adv.chapters);
  const userChapters = flat.filter((f) => f.chapter.origin !== 'auto');

  // --- locations
  const heads = blocks.filter((b) => isLocationHeading(b, text));
  const byTitle = new Map(flat.map((f) => [lc(f.chapter.title), f.chapter]));
  const usedKeys = new Set<string>();
  const locations: LocationSuggestion[] = heads.map((h, i) => {
    const end = i + 1 < heads.length ? heads[i + 1].start : text.length;
    const title = titleOf(text.slice(h.start, h.end)) || `Location ${i + 1}`;
    let key = lc(title);
    for (let n = 2; usedKeys.has(key); n++) key = `${lc(title)}#${n}`;
    usedKeys.add(key);
    let parent: Chapter | undefined;
    for (const f of userChapters) {
      if (f.chapter.page !== undefined && f.chapter.page <= h.page && (!parent || f.chapter.page >= parent.page!))
        parent = f.chapter;
    }
    const existing = byTitle.get(lc(title));
    return {
      key,
      title,
      page: h.page,
      start: h.start,
      end: trimEnd(text, end),
      anchors: rangeToAnchors(doc, h.start, end),
      headingAnchors: rangeToAnchors(doc, h.start, h.end),
      parentId: existing?.origin === 'auto' ? undefined : parent?.id,
      existingId: existing?.id,
      spanning: h.spanning,
    };
  });
  const locationAt = (pos: number) => locations.find((l) => pos >= l.start && pos < l.end);

  // --- characters
  type Group = { hits: CharacterHit[]; name: string; rank: Clearance; letters: string; raws: Set<string> };
  const groups = new Map<string, Group>();
  for (const h of findCharacterHits(text)) {
    const k = `${h.name.toLowerCase()}|${h.rank}|${h.letters}`;
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { hits: [], name: h.name, rank: h.rank, letters: h.letters, raws: new Set() }));
    g.hits.push(h);
    g.raws.add(h.raw.replace(/\s+/g, ''));
  }

  const entityByTerm = new Map<string, Entity>();
  for (const e of adv.entities) for (const t of [e.name, ...e.aliases]) entityByTerm.set(lc(t), e);

  const prelim = [...groups.values()].map((g) => {
    // canonical clone number: the most common one (the first if tied)
    const counts = new Map<string, number>();
    for (const h of g.hits) counts.set(h.number, (counts.get(h.number) ?? 0) + 1);
    const number = [...counts].sort((a, b) => b[1] - a[1])[0][0];
    const name = `${g.name}-${g.rank}-${g.letters}-${number}`;
    const short = `${g.name}-${g.rank}`;
    const sre = shortRe(g.name, g.rank);
    // short-form sightings (not part of a full form)
    const shortHits: { start: number; end: number }[] = [];
    for (const m of text.matchAll(sre)) {
      const s = m.index!;
      if (!g.hits.some((h) => s >= h.start && s < h.end)) shortHits.push({ start: s, end: s + m[0].length });
    }
    const all = [...g.hits.map((h) => ({ start: h.start, end: h.end })), ...shortHits].sort((a, b) => a.start - b.start);
    const aliases = new Set<string>([short]);
    for (const n of counts.keys()) if (n !== number) aliases.add(`${g.name}-${g.rank}-${g.letters}-${n}`);
    // spellings as the OCR read them, so the PDF layer links them too
    for (const r of g.raws) if (lc(r) !== lc(name)) aliases.add(r);
    if (settings.bareNames) aliases.add(g.name);
    return { g, name, short, sre, all, aliases };
  });

  const blockAt = (pos: number) => blocks.find((b) => pos >= b.start && pos < b.end);
  /** another character is the subject (or appears) in this paragraph: a description stops before it */
  const mentionsOther = (b: Block, exceptIdx: number) =>
    prelim.some((p, i) => i !== exceptIdx && p.all.some((h) => h.start >= b.start && h.start < b.end));

  const characters: CharacterSuggestion[] = prelim.map((p, idx) => {
    const { g, name, short, all, aliases, sre } = p;
    // description: the paragraph that starts with the name (a stat block / intro), else where it first appears
    const intro = blocks.find((b) => b.kind === 'para' && startsWith(text, b, sre));
    let descStart: number;
    let descEnd: number;
    if (intro) {
      descStart = intro.start;
      descEnd = intro.end;
      for (let i = blocks.indexOf(intro) + 1; i < blocks.length; i++) {
        const b = blocks[i];
        if (b.kind !== 'para' || mentionsOther(b, idx)) break;
        if (startsWith(text, b, sre)) break;
        if (b.end - descStart > 1500) break;
        descEnd = b.end;
      }
    } else {
      const b = blockAt(all[0].start);
      descStart = b?.start ?? all[0].start;
      descEnd = b?.end ?? all[0].end;
    }
    let description = text.slice(descStart, descEnd).replace(/[ \t]+/g, ' ').trim();
    if (description.length > 1800) description = description.slice(0, 1800).replace(/\s+\S*$/, '') + ' …';

    const locs = new Set<string>();
    for (const h of all) {
      const l = locationAt(h.start);
      if (l) locs.add(l.key);
    }
    const existing = entityByTerm.get(lc(name)) ?? entityByTerm.get(lc(short));
    return {
      key: lc(name),
      name,
      short,
      first: g.name,
      clearance: g.rank,
      aliases: [...aliases],
      mentions: all.length,
      description,
      descStart,
      descEnd,
      anchors: rangeToAnchors(doc, descStart, descEnd),
      locations: [...locs],
      existingId: existing?.id,
    };
  });

  // --- existing entities: where are they mentioned?
  const detected = new Set(characters.map((c) => c.existingId).filter(Boolean));
  const others = adv.entities.filter((e) => e.origin !== 'auto' && !detected.has(e.id));
  const existingMentions: Record<string, string[]> = {};
  const m = buildMatcher(others);
  if (m.size) {
    for (const hit of m.find(text)) {
      const l = locationAt(hit.start);
      if (!l) continue;
      const list = (existingMentions[hit.entityId] ??= []);
      if (!list.includes(l.key)) list.push(l.key);
    }
  }

  return { locations, characters, existingMentions };
}

function startsWith(text: string, b: Block, re: RegExp): boolean {
  const head = text.slice(b.start, Math.min(b.end, b.start + 80));
  re.lastIndex = 0;
  const m = re.exec(head);
  re.lastIndex = 0;
  return !!m && /^[^\p{L}\p{N}]{0,3}$/u.test(head.slice(0, m.index));
}

const trimEnd = (text: string, end: number) => {
  while (end > 0 && /\s/.test(text[end - 1])) end--;
  return end;
};

// ------------------------------------------------------------------ applying

export interface ApplyChoice {
  locations: Map<string, { title: string; parentId?: string }>;
  characters: Map<string, { name: string }>;
  assignExisting: boolean;
}

export interface ApplySummary {
  chaptersCreated: number;
  chaptersUpdated: number;
  entitiesCreated: number;
  entitiesUpdated: number;
}

/** Writes accepted suggestions into the adventure (mutates `adv`). Idempotent: re-applying updates instead of duplicating. */
export function applyAnalysis(
  adv: Adventure,
  res: AnalysisResult,
  choice: ApplyChoice,
  makeId: (base: string, taken: Iterable<string>) => string,
  slug: (s: string) => string,
): ApplySummary {
  const sum: ApplySummary = { chaptersCreated: 0, chaptersUpdated: 0, entitiesCreated: 0, entitiesUpdated: 0 };
  const chapterIds = () => flattenChapters(adv.chapters).map((f) => f.chapter.id);
  const find = (id: string) => flattenChapters(adv.chapters).find((f) => f.chapter.id === id)?.chapter;
  const locToChapter = new Map<string, string>();

  for (const loc of res.locations) {
    const c = choice.locations.get(loc.key);
    const existing = loc.existingId ? find(loc.existingId) : undefined;
    if (!c) {
      if (existing) locToChapter.set(loc.key, existing.id);
      continue;
    }
    if (existing) {
      existing.title = c.title;
      existing.page ??= loc.page;
      if (existing.origin === 'auto' || !existing.anchors.length) existing.anchors = loc.anchors;
      locToChapter.set(loc.key, existing.id);
      sum.chaptersUpdated++;
      continue;
    }
    const ch: Chapter = {
      id: makeId(slug(c.title), chapterIds()),
      title: c.title,
      page: loc.page,
      anchors: loc.anchors,
      children: [],
      origin: 'auto',
    };
    const parent = c.parentId ? find(c.parentId) : undefined;
    const list = parent ? parent.children : adv.chapters;
    // keep page order among siblings
    const at = list.findIndex((x) => x.page !== undefined && x.page > loc.page);
    if (at < 0) list.push(ch);
    else list.splice(at, 0, ch);
    locToChapter.set(loc.key, ch.id);
    sum.chaptersCreated++;
  }

  const chaptersFor = (keys: string[]) => keys.map((k) => locToChapter.get(k)).filter((x): x is string => !!x);
  const addAll = (list: string[], more: string[]) => {
    for (const x of more) if (!list.includes(x)) list.push(x);
  };

  for (const s of res.characters) {
    const c = choice.characters.get(s.key);
    if (!c) continue;
    const existing = s.existingId ? adv.entities.find((e) => e.id === s.existingId) : undefined;
    if (existing) {
      if (existing.origin === 'auto') existing.name = c.name;
      addAll(existing.aliases, s.aliases.filter((a) => lc(a) !== lc(existing.name)));
      addAll(existing.chapters, chaptersFor(s.locations));
      existing.clearance ??= s.clearance;
      if (!existing.description.trim() || existing.origin === 'auto') existing.description = s.description;
      if (!existing.anchors.length || existing.origin === 'auto') existing.anchors = s.anchors;
      sum.entitiesUpdated++;
      continue;
    }
    adv.entities.push(
      newEntity({
        id: makeId(slug(c.name), adv.entities.map((e) => e.id)),
        name: c.name,
        type: 'character',
        aliases: s.aliases.filter((a) => lc(a) !== lc(c.name)),
        clearance: s.clearance,
        chapters: chaptersFor(s.locations),
        description: s.description,
        anchors: s.anchors,
        origin: 'auto',
      }),
    );
    sum.entitiesCreated++;
  }

  if (choice.assignExisting) {
    for (const [id, keys] of Object.entries(res.existingMentions)) {
      const e = adv.entities.find((x) => x.id === id);
      if (!e) continue;
      const before = e.chapters.length;
      addAll(e.chapters, chaptersFor(keys));
      if (e.chapters.length > before) sum.entitiesUpdated++;
    }
  }
  return sum;
}

/** Removes everything analysis created (origin="auto"); children of removed chapters move up. */
export function removeAutoDetected(adv: Adventure): { chapters: number; entities: number } {
  let chapters = 0;
  const removed = new Set<string>();
  const strip = (list: Chapter[]): Chapter[] =>
    list.flatMap((c) => {
      const kids = strip(c.children);
      if (c.origin === 'auto') {
        chapters++;
        removed.add(c.id);
        return kids;
      }
      c.children = kids;
      return [c];
    });
  adv.chapters = strip(adv.chapters);
  const before = adv.entities.length;
  adv.entities = adv.entities.filter((e) => e.origin !== 'auto');
  for (const e of adv.entities) e.chapters = e.chapters.filter((c) => !removed.has(c));
  for (const ch of adv.choices) if (removed.has(ch.chapter)) ch.chapter = '';
  if (adv.session.current && removed.has(adv.session.current)) adv.session.current = undefined;
  return { chapters, entities: before - adv.entities.length };
}
