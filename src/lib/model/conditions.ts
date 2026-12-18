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
