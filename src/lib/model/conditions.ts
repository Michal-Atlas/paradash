import type { Adventure, Chapter, Entity, Variant } from './types';

export interface FlatChapter {
  chapter: Chapter;
  depth: number;
  /** ids of all ancestors, root first */
  path: string[];
}

export function flattenChapters(chapters: Chapter[], depth = 0, path: string[] = []): FlatChapter[] {
  return chapters.flatMap((c) => [
    { chapter: c, depth, path },
    ...flattenChapters(c.children, depth + 1, [...path, c.id]),
  ]);
}

export function findChapter(chapters: Chapter[], id: string): Chapter | undefined {
  return flattenChapters(chapters).find((f) => f.chapter.id === id)?.chapter;
}

/** The chapter itself plus its ancestors (an entity assigned to "Act 2" is in play in "Act 2 / Briefing"). */
export function chapterScope(chapters: Chapter[], id: string | undefined): Set<string> {
  if (!id) return new Set();
  const f = flattenChapters(chapters).find((x) => x.chapter.id === id);
  return new Set(f ? [...f.path, id] : [id]);
}

/** Entities assigned to a parent chapter are in play in its subchapters, and entities
 *  assigned to a subchapter are listed (as "later in this chapter") from the parent. */
export function entityInChapter(e: Entity, chapters: Chapter[], current: string | undefined): boolean {
  if (!current) return false;
  const scope = chapterScope(chapters, current);
  if (e.chapters.some((c) => scope.has(c))) return true;
  const sub = findChapter(chapters, current);
  if (!sub) return false;
  const descendants = new Set(flattenChapters(sub.children).map((f) => f.chapter.id));
  return e.chapters.some((c) => descendants.has(c));
}

export function inPlay(e: Entity, adv: Adventure): boolean {
  return e.pinned || entityInChapter(e, adv.chapters, adv.session.current);
}

/** Variants whose choice has been recorded with the matching option and whose chapter filter fits. */
export function activeVariants(e: Entity, adv: Adventure): Variant[] {
  const scope = chapterScope(adv.chapters, adv.session.current);
  return e.variants.filter(
    (v) =>
      adv.session.records[v.choice] === v.is &&
      (v.chapters.length === 0 || v.chapters.some((c) => scope.has(c))),
  );
}

/** All variants with their state, for edit views. */
export function variantStatus(v: Variant, adv: Adventure): 'active' | 'other-chapter' | 'not-chosen' | 'pending' {
  const rec = adv.session.records[v.choice];
  if (rec === undefined) return 'pending';
  if (rec !== v.is) return 'not-chosen';
  const scope = chapterScope(adv.chapters, adv.session.current);
  return v.chapters.length === 0 || v.chapters.some((c) => scope.has(c)) ? 'active' : 'other-chapter';
}

export type DropPlace = 'before' | 'after' | 'inside';

/** Moves chapter `id` before/after `target`, or makes it `target`'s last subchapter.
 *  Refuses (returns false) to move a chapter into itself or one of its own subchapters. */
export function moveChapterTo(chapters: Chapter[], id: string, target: string, where: DropPlace): boolean {
  if (id === target) return false;
  const moving = findChapter(chapters, id);
  if (!moving || findChapter(moving.children, target)) return false;
  const locate = (list: Chapter[], cid: string): { list: Chapter[]; i: number } | undefined => {
    const i = list.findIndex((c) => c.id === cid);
    if (i >= 0) return { list, i };
    for (const c of list) {
      const r = locate(c.children, cid);
      if (r) return r;
    }
  };
  const from = locate(chapters, id)!;
  const [node] = from.list.splice(from.i, 1);
  if (where === 'inside') {
    findChapter(chapters, target)!.children.push(node);
    return true;
  }
  const to = locate(chapters, target)!;
  to.list.splice(where === 'before' ? to.i : to.i + 1, 0, node);
  return true;
}

/** Makes a chapter a sibling following its parent (one level up). */
export function outdentChapter(chapters: Chapter[], id: string): boolean {
  const f = flattenChapters(chapters).find((x) => x.chapter.id === id);
  const parent = f?.path.at(-1);
  return parent ? moveChapterTo(chapters, id, parent, 'after') : false;
}

/** Makes a chapter the last subchapter of the chapter just above it at the same level. */
export function indentChapter(chapters: Chapter[], id: string): boolean {
  const f = flattenChapters(chapters).find((x) => x.chapter.id === id);
  if (!f) return false;
  const siblings = f.path.length ? findChapter(chapters, f.path.at(-1)!)!.children : chapters;
  const i = siblings.findIndex((c) => c.id === id);
  return i > 0 ? moveChapterTo(chapters, id, siblings[i - 1].id, 'inside') : false;
}
