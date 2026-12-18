import {
  CLEARANCES,
  ENTITY_TYPES,
  emptyAdventure,
  type Adventure,
  type Anchor,
  type Chapter,
  type Choice,
  type Clearance,
  type Entity,
  type EntityType,
  type Rect,
  type Variant,
  type AnalysisSettings,
  defaultAnalysis,
} from './types';

export class AdventureParseError extends Error {}

const split = (s: string | null) => (s ?? '').split(/\s+/).filter(Boolean);
const splitList = (s: string | null) =>
  (s ?? '')
    .split('|')
    .map((x) => x.trim())
    .filter(Boolean);

function kids(el: Element, tag: string): Element[] {
  return Array.from(el.children).filter((c) => c.tagName === tag);
}
function kid(el: Element, tag: string): Element | undefined {
  return kids(el, tag)[0];
}

function parseRects(s: string | null): Rect[] {
  return (s ?? '')
    .split(';')
    .map((r) => r.split(',').map(Number))
    .filter((r) => r.length === 4 && r.every((n) => Number.isFinite(n)))
    .map(([x, y, w, h]) => ({ x, y, w, h }));
}

function parseAnchors(el: Element): Anchor[] {
  return kids(el, 'anchor').map((a) =>
    a.hasAttribute('page')
      ? { kind: 'pdf', page: Number(a.getAttribute('page')), rects: parseRects(a.getAttribute('rects')) }
      : { kind: 'text', start: Number(a.getAttribute('start')), end: Number(a.getAttribute('end')) },
  );
}

function parseChapter(el: Element): Chapter {
  const id = el.getAttribute('id');
  if (!id) throw new AdventureParseError('<chapter> without id');
  const page = el.getAttribute('page');
  return {
    id,
    title: el.getAttribute('title') ?? id,
    ...(page ? { page: Number(page) } : {}),
    anchors: parseAnchors(el),
    children: kids(el, 'chapter').map(parseChapter),
    ...(el.getAttribute('origin') === 'auto' ? { origin: 'auto' as const } : {}),
  };
}

function parseChoice(el: Element): Choice {
  const id = el.getAttribute('id');
  if (!id) throw new AdventureParseError('<choice> without id');
  return {
    id,
    chapter: el.getAttribute('chapter') ?? '',
    label: el.getAttribute('label') ?? id,
    options: kids(el, 'option').map((o) => ({
      id: o.getAttribute('id') ?? '',
      label: o.getAttribute('label') ?? o.getAttribute('id') ?? '',
    })),
  };
}

function parseEntity(el: Element): Entity {
  const id = el.getAttribute('id');
  const name = el.getAttribute('name');
  if (!id || !name) throw new AdventureParseError('<entity> needs id and name');
  const type = (el.getAttribute('type') ?? 'other') as EntityType;
  const clearance = el.getAttribute('clearance') as Clearance | null;
  const anchors = parseAnchors(el);
  const variants: Variant[] = kids(el, 'when').map((w) => ({
    choice: w.getAttribute('choice') ?? '',
    is: w.getAttribute('is') ?? '',
    chapters: split(w.getAttribute('chapters')),
    text: w.textContent ?? '',
  }));
  return {
    id,
    name,
    type: ENTITY_TYPES.includes(type) ? type : 'other',
    aliases: splitList(el.getAttribute('aliases')),
    ...(clearance && CLEARANCES.includes(clearance) ? { clearance } : {}),
    chapters: split(el.getAttribute('chapters')),
    pinned: el.getAttribute('pinned') === 'true',
    description: kid(el, 'description')?.textContent ?? '',
    variants,
    anchors,
    notes: kid(el, 'notes')?.textContent ?? '',
    ...(el.getAttribute('origin') === 'auto' ? { origin: 'auto' as const } : {}),
  };
}

function parseAnalysis(el: Element): AnalysisSettings {
  const d = defaultAnalysis();
  const num = (n: string) => (el.hasAttribute(n) ? Number(el.getAttribute(n)) : undefined);
  return {
    start: num('start') ?? d.start,
    ...(num('end') ? { end: num('end') } : {}),
    headingFactor: num('heading-factor') ?? d.headingFactor,
    boldFactor: num('bold-factor') ?? d.boldFactor,
    names: el.getAttribute('names') !== 'false',
    ignore: kids(el, 'ignore').map((i) => i.textContent ?? '').filter(Boolean),
  };
}

export function parseAdventure(xml: string): Adventure {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const err = doc.getElementsByTagName('parsererror')[0];
  if (err) throw new AdventureParseError('Invalid XML: ' + (err.textContent ?? '').trim().slice(0, 300));
  const root = doc.documentElement;
  if (root.tagName !== 'adventure') throw new AdventureParseError('Root element must be <adventure>');

  const adv = emptyAdventure();
  adv.title = root.getAttribute('title') ?? adv.title;

  const src = kid(root, 'source');
  if (src) {
    const kind = src.getAttribute('kind');
    if (kind === 'pdf') {
      adv.source = {
        kind: 'pdf',
        name: src.getAttribute('name') ?? undefined,
        sha256: src.getAttribute('sha256') ?? undefined,
      };
    } else if (kind === 'text') {
      adv.source = { kind: 'text', name: src.getAttribute('name') ?? undefined, text: src.textContent ?? '' };
    }
  }

  const chapters = kid(root, 'chapters');
  if (chapters) adv.chapters = kids(chapters, 'chapter').map(parseChapter);
  const choices = kid(root, 'choices');
  if (choices) adv.choices = kids(choices, 'choice').map(parseChoice);
  const entities = kid(root, 'entities');
  if (entities) adv.entities = kids(entities, 'entity').map(parseEntity);

  const analysis = kid(root, 'analysis');
  if (analysis) adv.analysis = parseAnalysis(analysis);

  const session = kid(root, 'session');
  if (session) {
    const cur = session.getAttribute('current');
    if (cur) adv.session.current = cur;
    for (const r of kids(session, 'record')) {
      const c = r.getAttribute('choice');
      const v = r.getAttribute('value');
      if (c && v) adv.session.records[c] = v;
    }
  }
  return adv;
}

// ---------------------------------------------------------------- serialize

const escAttr = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#10;');
const escText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function attrs(o: Record<string, string | number | boolean | null | undefined>): string {
  return Object.entries(o)
    .filter(([, v]) => v != null && v !== '')
    .map(([k, v]) => ` ${k}="${escAttr(String(v))}"`)
    .join('');
}

const fmt = (n: number) => String(Math.round(n * 10000) / 10000);

function anchorXml(a: Anchor, ind: string): string {
  return a.kind === 'pdf'
    ? `${ind}<anchor${attrs({ page: a.page, rects: a.rects.map((r) => [r.x, r.y, r.w, r.h].map(fmt).join(',')).join(';') })}/>\n`
    : `${ind}<anchor${attrs({ start: a.start, end: a.end })}/>\n`;
}

function chapterXml(c: Chapter, ind: string): string {
  const a = attrs({ id: c.id, title: c.title, page: c.page, origin: c.origin });
  if (!c.children.length && !c.anchors.length) return `${ind}<chapter${a}/>\n`;
  return (
    `${ind}<chapter${a}>\n` +
    c.anchors.map((x) => anchorXml(x, ind + '  ')).join('') +
    c.children.map((k) => chapterXml(k, ind + '  ')).join('') +
    `${ind}</chapter>\n`
  );
}

function entityXml(e: Entity): string {
  const ind = '      ';
  let out = `    <entity${attrs({
    id: e.id,
    type: e.type,
    name: e.name,
    aliases: e.aliases.join(' | '),
    clearance: e.clearance,
    chapters: e.chapters.join(' '),
    pinned: e.pinned ? 'true' : undefined,
    origin: e.origin,
  })}>\n`;
  if (e.description) out += `${ind}<description>${escText(e.description)}</description>\n`;
  for (const v of e.variants)
    out += `${ind}<when${attrs({ choice: v.choice, is: v.is, chapters: v.chapters.join(' ') })}>${escText(v.text)}</when>\n`;
  for (const a of e.anchors) out += anchorXml(a, ind);
  if (e.notes) out += `${ind}<notes>${escText(e.notes)}</notes>\n`;
  return out + '    </entity>\n';
}

export function serializeAdventure(adv: Adventure): string {
  let out = `<?xml version="1.0" encoding="UTF-8"?>\n<adventure${attrs({ version: 1, title: adv.title })}>\n`;
  const s = adv.source;
  if (s.kind === 'pdf') out += `  <source${attrs({ kind: 'pdf', name: s.name, sha256: s.sha256 })}/>\n`;
  if (s.kind === 'text') out += `  <source${attrs({ kind: 'text', name: s.name })}>${escText(s.text ?? '')}</source>\n`;

  out += '  <chapters>\n' + adv.chapters.map((c) => chapterXml(c, '    ')).join('') + '  </chapters>\n';

  out += '  <choices>\n';
  for (const c of adv.choices) {
    out += `    <choice${attrs({ id: c.id, chapter: c.chapter, label: c.label })}>\n`;
    for (const o of c.options) out += `      <option${attrs({ id: o.id, label: o.label })}/>\n`;
    out += '    </choice>\n';
  }
  out += '  </choices>\n';

  out += '  <entities>\n' + adv.entities.map(entityXml).join('') + '  </entities>\n';

  const an = adv.analysis;
  if (an) {
    const a = attrs({
      start: an.start,
      end: an.end,
      'heading-factor': an.headingFactor,
      'bold-factor': an.boldFactor,
      names: an.names ? undefined : 'false',
    });
    out += an.ignore.length
      ? `  <analysis${a}>\n${an.ignore.map((k) => `    <ignore>${escText(k)}</ignore>\n`).join('')}  </analysis>\n`
      : `  <analysis${a}/>\n`;
  }

  out += `  <session${attrs({ current: adv.session.current })}>\n`;
  for (const [choice, value] of Object.entries(adv.session.records))
    out += `    <record${attrs({ choice, value })}/>\n`;
  out += '  </session>\n</adventure>\n';
  return out;
}
