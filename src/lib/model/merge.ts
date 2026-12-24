import type { Adventure, Chapter, Entity } from './types';

/**
 * Three-way merge of adventures, used when two browser tabs edit the same saved adventure.
 *
 * `base` is what both sides started from (what this tab last read from or wrote to storage),
 * `mine` is this tab's adventure and `theirs` is what another tab saved since. A side's change
 * is anything that differs from `base`. Changes are merged per field of each entity and chapter
 * (and of the title, source and current chapter), so edits to different things all survive.
 * When both sides changed the same field, or one deleted what the other changed, `prefer` decides
 * (the side that made the more recent edit) and the clash is reported in `conflicts`.
 */
export interface MergeResult {
  adv: Adventure;
  /** names of the things both sides changed, where `prefer`'s version was kept */
  conflicts: string[];
}

type Side = 'mine' | 'theirs';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Merges one value: whichever side changed it, or `prefer`'s when both did (differently). */
function pick<T>(b: T, m: T, t: T, prefer: Side, clash: () => void): T {
  if (same(m, t)) return m;
  if (same(m, b)) return t;
  if (same(t, b)) return m;
  clash();
  return prefer === 'mine' ? m : t;
}

/** Merges two versions of a record field by field. A missing record is a deletion. */
function mergeRecord<T extends object>(
  b: T | undefined,
  m: T | undefined,
  t: T | undefined,
  prefer: Side,
  clash: () => void,
): T | undefined {
  if (!m && !t) return undefined;
  if (!b) {
    // added on one side (or, with the same id, on both)
    if (m && t && !same(m, t)) {
      clash();
      return prefer === 'mine' ? m : t;
    }
    return m ?? t;
  }
  if (!m || !t) {
    // deleted on one side: gone, unless the other side changed it meanwhile
    const kept = (m ?? t)!;
    if (same(kept, b)) return undefined;
    clash();
    return (prefer === 'mine' ? m : t) ?? undefined;
  }
  const out = { ...m } as Record<string, unknown>;
  const keys = new Set([...Object.keys(b), ...Object.keys(m), ...Object.keys(t)]);
  for (const k of keys) {
    const v = pick((b as Record<string, unknown>)[k], (m as Record<string, unknown>)[k], (t as Record<string, unknown>)[k], prefer, clash);
    if (v === undefined) delete out[k];
    else out[k] = v;
  }
  return out as T;
}

/**
 * Merges the order of a list of ids: the side that reordered wins (else `theirs`, which has the
 * other side's additions in place); ids only in the other list go before the item that follows them there.
 */
function mergeOrder(b: string[], m: string[], t: string[], keep: Set<string>, prefer: Side): string[] {
  const relOrder = (list: string[]) => list.filter((id) => b.includes(id));
  const mineMoved = !same(relOrder(m), b.filter((id) => m.includes(id)));
  const theirsMoved = !same(relOrder(t), b.filter((id) => t.includes(id)));
  const [main, other] = mineMoved && (!theirsMoved || prefer === 'mine') ? [m, t] : [t, m];
  const out = main.filter((id) => keep.has(id));
  other.forEach((id, i) => {
    if (!keep.has(id) || out.includes(id)) return;
    // goes just before the item that follows it on its side, or at the end
    const next = other.slice(i + 1).find((x) => out.includes(x));
    out.splice(next ? out.indexOf(next) : out.length, 0, id);
  });
  return out;
}

const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));

function mergeEntities(b: Entity[], m: Entity[], t: Entity[], prefer: Side, conflicts: string[]): Entity[] {
  const [bm, mm, tm] = [byId(b), byId(m), byId(t)];
  const merged = new Map<string, Entity>();
  for (const id of new Set([...mm.keys(), ...tm.keys(), ...bm.keys()])) {
    const name = (bm.get(id) ?? mm.get(id) ?? tm.get(id))!.name;
    const e = mergeRecord(bm.get(id), mm.get(id), tm.get(id), prefer, () => conflicts.push(name));
    if (e) merged.set(id, e);
  }
  const ids = (l: Entity[]) => l.map((e) => e.id);
  return mergeOrder(ids(b), ids(m), ids(t), new Set(merged.keys()), prefer).map((id) => merged.get(id)!);
}

/** A chapter tree as flat records: fields, parent and position among its siblings. */
type FlatChapter = Omit<Chapter, 'children'> & { parent: string };

function flat(chapters: Chapter[], parent = '', out = new Map<string, FlatChapter>()) {
  for (const c of chapters) {
    const { children, ...rest } = c;
    out.set(c.id, { ...rest, parent });
    flat(children, c.id, out);
  }
  return out;
}

function childIds(chapters: Chapter[], parent: string): string[] {
  if (!parent) return chapters.map((c) => c.id);
  for (const c of chapters) {
    if (c.id === parent) return c.children.map((x) => x.id);
    const found = childIds(c.children, parent);
    if (found.length) return found;
  }
  return [];
}

function mergeChapters(b: Chapter[], m: Chapter[], t: Chapter[], prefer: Side, conflicts: string[]): Chapter[] {
  const [fb, fm, ft] = [flat(b), flat(m), flat(t)];
  const merged = new Map<string, FlatChapter>();
  for (const id of new Set([...fm.keys(), ...ft.keys(), ...fb.keys()])) {
    const title = (fb.get(id) ?? fm.get(id) ?? ft.get(id))!.title;
    const c = mergeRecord(fb.get(id), fm.get(id), ft.get(id), prefer, () => conflicts.push(`chapter “${title}”`));
    if (c) merged.set(id, c);
  }
  // a chapter whose parent is gone (or that would end up inside itself) moves to the top level
  const inside = (id: string, ancestor: string): boolean => {
    for (let p = merged.get(id)?.parent, n = 0; p && n < 1000; p = merged.get(p)?.parent, n++) if (p === ancestor) return true;
    return false;
  };
  for (const [id, c] of merged) if (c.parent && (!merged.has(c.parent) || inside(c.parent, id))) c.parent = '';
  const build = (parent: string): Chapter[] => {
    const here = [...merged.values()].filter((c) => c.parent === parent).map((c) => c.id);
    const order = mergeOrder(childIds(b, parent), childIds(m, parent), childIds(t, parent), new Set(here), prefer);
    for (const id of here) if (!order.includes(id)) order.push(id);
    return order.map((id) => {
      const { parent: _p, ...c } = merged.get(id)!;
      return { ...c, children: build(id) };
    });
  };
  return build('');
}

export function mergeAdventures(base: Adventure, mine: Adventure, theirs: Adventure, prefer: Side): MergeResult {
  const conflicts: string[] = [];
  const top = (k: string) => () => conflicts.push(k);
  const id = mine.id ?? theirs.id;
  const adv: Adventure = {
    ...(id ? { id } : {}),
    title: pick(base.title, mine.title, theirs.title, prefer, top('the title')),
    source: pick(base.source, mine.source, theirs.source, prefer, top('the PDF')),
    session: mergeRecord(base.session, mine.session, theirs.session, prefer, () => {}) ?? {},
    entities: mergeEntities(base.entities, mine.entities, theirs.entities, prefer, conflicts),
    chapters: mergeChapters(base.chapters, mine.chapters, theirs.chapters, prefer, conflicts),
  };
  return { adv, conflicts: [...new Set(conflicts)] };
}
