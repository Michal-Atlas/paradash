import type { AnalysisSettings, Rect } from '../model/types';
import { isJunkToken, lineBox, type Line, type PageLines, type Word } from '../pdf/lines';

/**
 * Automatic links: find words the document emphasises (large headings, bold runs, Paranoia names),
 * then link every other place where the same words appear back to the first emphasised one.
 * No reading order or page layout is needed: only the OCR's lines/paragraphs and word boxes.
 */

export type TermKind = 'heading' | 'bold' | 'name';

export interface Occurrence {
  page: number;
  rects: Rect[];
}

export interface Term {
  /** normalised words, used as the key */
  id: string;
  label: string;
  kind: TermKind;
  /** the emphasised occurrence (the heading / bold words) */
  def: Occurrence;
  /** the text block around the definition, shown in previews */
  block: Occurrence;
  /** every other occurrence */
  occ: Occurrence[];
}

export type LinkSettings = Pick<AnalysisSettings, 'headingFactor' | 'boldFactor' | 'names' | 'ignore'>;

// ------------------------------------------------------------------ tokens

/** Normalises one word for comparison: case, dashes, surrounding punctuation, possessive 's. */
export function normWord(t: string): string {
  return t
    .toLowerCase()
    .replace(/[‐‑–—]/g, '-')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .replace(/['’]s$/u, '');
}

export const normKey = (s: string) => s.split(/\s+/).map(normWord).filter(Boolean).join(' ');

interface Token {
  key: string;
  raw: string;
  rects: Rect[];
  page: number;
}

/** Words of one paragraph, with words hyphenated across line ends joined back together. */
function tokens(page: number, words: Word[]): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (isJunkToken(w.t)) continue;
    let raw = w.t;
    const rects: Rect[] = [rectOf(w)];
    // "Randalf-R-" + "ALF-1" -> "Randalf-R-ALF-1"; "conse-" + "quences" -> "consequences"
    while (/[\p{L}\p{N}]-$/u.test(raw) && i + 1 < words.length && /^[\p{L}\p{N}]/u.test(words[i + 1].t) && words[i + 1].y > w.y + w.h * 0.5) {
      const next = words[++i];
      raw = /^[\p{Lu}\p{N}]/u.test(next.t) ? raw + next.t : raw.slice(0, -1) + next.t;
      rects.push(rectOf(next));
    }
    const key = normWord(raw);
    if (key) out.push({ key, raw, rects, page });
  }
  return out;
}

const rectOf = (w: Word): Rect => ({ x: w.x, y: w.y, w: w.w, h: w.h });

// ------------------------------------------------------------------ candidates

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

const STOP = new Set(
  'the a an and or of to in on at for with by from as is are be it this that these those he she they we you i not no yes but if then else note gm notes see page table'.split(' '),
);

/** Something worth linking: has 3+ letters, and isn't a lone common or lowercase word. */
function linkable(key: string, raw: string): boolean {
  if (key.replace(/[^\p{L}]/gu, '').length < 3) return false;
  const parts = key.split(' ');
  if (parts.every((p) => STOP.has(p))) return false;
  if (parts.length === 1 && !/^[^\p{L}\p{N}]*[\p{Lu}\p{N}]/u.test(raw)) return false;
  return true;
}

/** Headings start with a capital/digit and don't end like a sentence ("eye contact." is a paragraph's last line). */
function looksLikeHeading(text: string): boolean {
  if (!/^[^\p{L}\p{N}]*[\p{Lu}\p{N}]/u.test(text)) return false;
  if (/[,;]$/.test(text)) return false;
  return !(/\.$/.test(text) && /\p{Ll}/u.test(text));
}

/** "ll EQUIPMENT DEPOT", "B R&D LAB": a 1–2 letter token that isn't a word, before a capitalised word. */
const isBulletJunk = (t: string, next: string) =>
  /^\p{Lu}/u.test(next) && (/^[^\p{L}\p{N}]+$/u.test(t) || (t.length <= 2 && t !== 'A' && /^[lIi1|BEHmn]{1,2}$/.test(t)));

const NAME_RE = new RegExp(
  String.raw`^(\p{Lu}[\p{L}']{1,20})-(IR|ULTRAVIOLET|UV|[ROYGBIVU])-([A-Z]{3})-([0-9]{1,2})$`,
  'u',
);

interface Candidate {
  kind: TermKind;
  words: Word[];
  label: string;
  page: number;
  /** index of the line (in page.lines) and the paragraph stream */
  line: number;
  stream: string;
  aliases?: string[];
}

function streamKey(l: Line, i: number) {
  return l.para >= 0 ? `${l.block}:${l.para}` : `line:${i}`;
}

const cleanLabel = (s: string) => s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})'’]+$/gu, '').replace(/\s+/g, ' ');

function candidates(page: number, pl: PageLines, s: LinkSettings): Candidate[] {
  const lines = pl.lines.filter((l) => l.words.length);
  const sized = lines.filter((l) => l.size != null);
  const body = median(sized.flatMap((l) => l.words.map(() => l.size!)));
  const bold = median(lines.flatMap((l) => l.words.filter((w) => w.b != null && w.t.length >= 3).map((w) => w.b!)));
  const out: Candidate[] = [];
  let prevHeading: Candidate | null = null;

  lines.forEach((l, i) => {
    const stream = streamKey(l, i);
    // --- heading lines (wrapped headings are joined)
    let words = l.words;
    if (words.length > 1 && isBulletJunk(words[0].t, words[1].t)) words = words.slice(1);
    const text = words.map((w) => w.t).join(' ');
    const big = body > 0 && l.size != null && l.size >= body * s.headingFactor;
    if (big && looksLikeHeading(text) && words.length <= 12) {
      if (prevHeading && prevHeading.stream === stream && prevHeading.line === i - 1) {
        prevHeading.words = [...prevHeading.words, ...words];
        prevHeading.label = cleanLabel(prevHeading.label + ' ' + text);
        prevHeading.line = i;
      } else {
        prevHeading = { kind: 'heading', words, label: cleanLabel(text), page, line: i, stream };
        out.push(prevHeading);
      }
      return;
    }
    prevHeading = null;

    // --- bold runs inside the line (1–6 words: a name or term, not a bold paragraph)
    if (bold > 0) {
      let run: Word[] = [];
      const flush = () => {
        // a bold term starts with a capital or digit (names, places, items); bold lowercase is emphasis
        if (run.length && run.length <= 6 && /^[^\p{L}\p{N}]*[\p{Lu}\p{N}]/u.test(run[0].t)) out.push({ kind: 'bold', words: run, label: cleanLabel(run.map((w) => w.t).join(' ')), page, line: i, stream });
        run = [];
      };
      for (const w of l.words) {
        if (w.b != null && w.b >= bold * s.boldFactor && /[\p{L}\p{N}]/u.test(w.t)) {
          run.push(w);
          if (/[.:;,]$/.test(w.t)) flush();
        } else flush();
      }
      flush();
    }
  });

  // --- Paranoia names: Name-R-ABC-1 (also linked by the short form Name-R)
  if (s.names) {
    lines.forEach((l, i) => {
      for (const t of tokens(page, l.words)) {
        const m = NAME_RE.exec(t.raw.replace(/[‐‑–—]/g, '-').replace(/^[^\p{L}]+|[^\p{L}\p{N}]+$/gu, ''));
        if (!m) continue;
        const words = l.words.filter((w) => t.rects.some((r) => r.x === w.x && r.y === w.y));
        out.push({ kind: 'name', words, label: m[0], page, line: i, stream: streamKey(l, i), aliases: [normWord(`${m[1]}-${m[2]}`)] });
      }
    });
  }
  return out;
}

// ------------------------------------------------------------------ block around a definition

function blockAround(pl: PageLines, c: Candidate): Rect[] {
  const lines = pl.lines.filter((l) => l.words.length);
  const idx = lines.map((l, i) => streamKey(l, i));
  const own = lines.filter((_, i) => idx[i] === c.stream);
  const chosen = [...own];
  const first = lineBox(own[0]);
  // a heading (or a one-line paragraph) on its own says little: add the text that follows it in the same column
  if (c.kind === 'heading' || own.length <= 2) {
    const last = lines.lastIndexOf(own[own.length - 1]);
    let streams = 0;
    let cur = '';
    for (let i = last + 1; i < lines.length && chosen.length < 12; i++) {
      const b = lineBox(lines[i]);
      if (Math.abs(b.x - first.x) > 0.08 || b.y < first.y) break;
      if (idx[i] !== cur) {
        cur = idx[i];
        if (++streams > 2) break;
      }
      chosen.push(lines[i]);
    }
  }
  return chosen.map(lineBox);
}

// ------------------------------------------------------------------ main

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function findTerms(pages: { page: number; lines: PageLines }[], s: LinkSettings): Term[] {
  const ignore = new Set(s.ignore);
  const terms = new Map<string, Term>();
  const keys = new Map<string, string>(); // form (full or alias) -> term id

  for (const p of pages) {
    for (const c of candidates(p.page, p.lines, s)) {
      const id = normKey(c.label);
      if (!id || ignore.has(id) || !linkable(id, c.label)) continue;
      const existing = keys.get(id);
      if (existing) {
        // first emphasised occurrence wins; later ones can still add short forms (Name-R)
        for (const a of c.aliases ?? []) if (!keys.has(a) && !ignore.has(a)) keys.set(a, existing);
        continue;
      }
      terms.set(id, {
        id,
        label: c.label,
        kind: c.kind,
        def: { page: c.page, rects: c.words.map(rectOf) },
        block: { page: c.page, rects: blockAround(p.lines, c) },
        occ: [],
      });
      keys.set(id, id);
      for (const a of c.aliases ?? []) if (!keys.has(a) && !ignore.has(a)) keys.set(a, id);
    }
  }
  if (!terms.size) return [];

  // index forms by first word, longest first
  const byFirst = new Map<string, { words: string[]; id: string }[]>();
  for (const [form, id] of keys) {
    const words = form.split(' ');
    const list = byFirst.get(words[0]) ?? [];
    list.push({ words, id });
    byFirst.set(words[0], list);
  }
  for (const l of byFirst.values()) l.sort((a, b) => b.words.length - a.words.length);

  for (const p of pages) {
    // paragraph streams so multi-word terms match across line breaks
    const streams = new Map<string, Word[]>();
    p.lines.lines.forEach((l, i) => {
      const k = streamKey(l, i);
      streams.set(k, [...(streams.get(k) ?? []), ...l.words]);
    });
    for (const ws of streams.values()) {
      const toks = tokens(p.page, ws);
      for (let i = 0; i < toks.length; i++) {
        const cands = byFirst.get(toks[i].key);
        if (!cands) continue;
        const hit = cands.find((c) => c.words.every((w, j) => toks[i + j]?.key === w));
        if (!hit) continue;
        // a single word only counts where it is capitalised (a name, not the ordinary word)
        if (hit.words.length === 1 && !/^[^\p{L}\p{N}]*[\p{Lu}\p{N}]/u.test(toks[i].raw)) continue;
        const rects = toks.slice(i, i + hit.words.length).flatMap((t) => t.rects);
        const t = terms.get(hit.id)!;
        const isDef = t.def.page === p.page && rects.some((r) => t.def.rects.some((d) => overlaps(r, d)));
        if (!isDef) t.occ.push({ page: p.page, rects });
        i += hit.words.length - 1;
      }
    }
  }
  return [...terms.values()];
}
