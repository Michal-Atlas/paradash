/**
 * Reading and writing the adventure XML. The format is documented in docs/xml-format.md:
 * keep that document, and tests/xml-format.test.ts, in step with any change here.
 */
import { CLEARANCES, ENTITY_TYPES, emptyAdventure, type Adventure, type Anchor, type Chapter, type Clearance, type Entity, type EntityType, type Rect } from './types';

/** Format version this code writes. Files with a higher version are refused; lower ones are read. */
export const FORMAT_VERSION = 2;

export class AdventureParseError extends Error {}

const split = (s: string | null) => (s ?? '').split(/\s+/).filter(Boolean);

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

/** Boxes of an element. Anchors without a page (text ranges of version 1 pasted-text adventures) are skipped. */
function parseAnchors(el: Element): Anchor[] {
  return kids(el, 'anchor').flatMap((a) => {
    const page = Number(a.getAttribute('page'));
    if (!a.hasAttribute('page') || !Number.isInteger(page) || page < 1) return [];
    const rotate = Number(a.getAttribute('rotate'));
    return [{ page, rects: parseRects(a.getAttribute('rects')), ...(rotate ? { rotate } : {}) }];
  });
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
  };
}

function parseEntity(el: Element): Entity {
  const id = el.getAttribute('id');
  const name = el.getAttribute('name');
  if (!id || !name) throw new AdventureParseError('<entity> needs id and name');
  const type = (el.getAttribute('type') ?? 'other') as EntityType;
  const clearance = el.getAttribute('clearance') as Clearance | null;
  return {
    id,
    name,
    type: ENTITY_TYPES.includes(type) ? type : 'other',
    ...(clearance && CLEARANCES.includes(clearance) ? { clearance } : {}),
    chapters: split(el.getAttribute('chapters')),
    pinned: el.getAttribute('pinned') === 'true',
    anchors: parseAnchors(el),
  };
}

export function parseAdventure(xml: string): Adventure {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const err = doc.getElementsByTagName('parsererror')[0];
  if (err) throw new AdventureParseError('Invalid XML: ' + (err.textContent ?? '').trim().slice(0, 300));
  const root = doc.documentElement;
  if (root.tagName !== 'adventure') throw new AdventureParseError('Root element must be <adventure>');
  const version = Number(root.getAttribute('version') ?? '1');
  if (!(version >= 1)) throw new AdventureParseError(`Unknown format version "${root.getAttribute('version')}"`);
  if (version > FORMAT_VERSION)
    throw new AdventureParseError(`This adventure was saved by a newer Paradash (format version ${version}); this one reads up to ${FORMAT_VERSION}.`);

  const adv = emptyAdventure();
  adv.title = root.getAttribute('title') ?? adv.title;
  const id = root.getAttribute('id');
  if (id) adv.id = id;

  const src = kid(root, 'source');
  // version 1 also had kind="text" (pasted text), which is no longer supported
  if (src && (src.getAttribute('kind') ?? 'pdf') === 'pdf') {
    const name = src.getAttribute('name');
    const sha256 = src.getAttribute('sha256');
    adv.source = { ...(name ? { name } : {}), ...(sha256 ? { sha256 } : {}) };
  }

  const chapters = kid(root, 'chapters');
  if (chapters) adv.chapters = kids(chapters, 'chapter').map(parseChapter);
  const entities = kid(root, 'entities');
  if (entities) adv.entities = kids(entities, 'entity').map(parseEntity);

  const cur = kid(root, 'session')?.getAttribute('current');
  if (cur) adv.session.current = cur;
  return adv;
}

// ---------------------------------------------------------------- serialize

const escAttr = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#10;');

function attrs(o: Record<string, string | number | boolean | null | undefined>): string {
  return Object.entries(o)
    .filter(([, v]) => v != null && v !== '')
    .map(([k, v]) => ` ${k}="${escAttr(String(v))}"`)
    .join('');
}

const fmt = (n: number) => String(Math.round(n * 10000) / 10000);

function anchorXml(a: Anchor, ind: string): string {
  const rects = a.rects.map((r) => [r.x, r.y, r.w, r.h].map(fmt).join(',')).join(';');
  return `${ind}<anchor${attrs({ page: a.page, rects, rotate: a.rotate ? fmt(a.rotate) : undefined })}/>\n`;
}

function chapterXml(c: Chapter, ind: string): string {
  const a = attrs({ id: c.id, title: c.title, page: c.page });
  if (!c.children.length && !c.anchors.length) return `${ind}<chapter${a}/>\n`;
  return (
    `${ind}<chapter${a}>\n` +
    c.anchors.map((x) => anchorXml(x, ind + '  ')).join('') +
    c.children.map((k) => chapterXml(k, ind + '  ')).join('') +
    `${ind}</chapter>\n`
  );
}

function entityXml(e: Entity): string {
  const a = attrs({
    id: e.id,
    type: e.type,
    name: e.name,
    clearance: e.clearance,
    chapters: e.chapters.join(' '),
    pinned: e.pinned ? 'true' : undefined,
  });
  if (!e.anchors.length) return `    <entity${a}/>\n`;
  return `    <entity${a}>\n` + e.anchors.map((x) => anchorXml(x, '      ')).join('') + '    </entity>\n';
}

export function serializeAdventure(adv: Adventure): string {
  let out = `<?xml version="1.0" encoding="UTF-8"?>\n<adventure${attrs({ version: FORMAT_VERSION, id: adv.id, title: adv.title })}>\n`;
  if (adv.source.name || adv.source.sha256) out += `  <source${attrs({ name: adv.source.name, sha256: adv.source.sha256 })}/>\n`;
  out += '  <chapters>\n' + adv.chapters.map((c) => chapterXml(c, '    ')).join('') + '  </chapters>\n';
  out += '  <entities>\n' + adv.entities.map(entityXml).join('') + '  </entities>\n';
  out += `  <session${attrs({ current: adv.session.current })}/>\n</adventure>\n`;
  return out;
}
