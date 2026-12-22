import { describe, expect, it } from 'vitest';
import { mergeAdventures } from '../src/lib/model/merge';
import type { Adventure, Chapter, Entity } from '../src/lib/model/types';
import { flattenChapters } from '../src/lib/model/conditions';

const ent = (id: string, more: Partial<Entity> = {}): Entity => ({ id, type: 'character', name: id.toUpperCase(), chapters: [], pinned: false, anchors: [], ...more });
const ch = (id: string, children: Chapter[] = []): Chapter => ({ id, title: id, anchors: [], children });
const base = (): Adventure => ({
  title: 'T',
  source: {},
  session: {},
  entities: [ent('a'), ent('b'), ent('c')],
  chapters: [ch('x', [ch('x1'), ch('x2')]), ch('y')],
});
const copy = (a: Adventure) => structuredClone(a);
const names = (a: Adventure) => a.entities.map((e) => e.name).join(' ');
const tree = (a: Adventure) => flattenChapters(a.chapters).map((f) => '.'.repeat(f.depth) + f.chapter.title).join(' ');

describe('merging changes from two tabs', () => {
  it('keeps edits to different entities and different fields', () => {
    const b = base();
    const m = copy(b);
    const t = copy(b);
    m.entities[0].name = 'Alpha';
    t.entities[1].pinned = true;
    t.entities[0].clearance = 'R';
    const r = mergeAdventures(b, m, t, 'mine');
    expect(r.conflicts).toEqual([]);
    expect(names(r.adv)).toBe('Alpha B C');
    expect(r.adv.entities[0].clearance).toBe('R');
    expect(r.adv.entities[1].pinned).toBe(true);
  });

  it('keeps entities added on both sides and deletions from either', () => {
    const b = base();
    const m = copy(b);
    const t = copy(b);
    m.entities.push(ent('m'));
    t.entities.splice(1, 0, ent('t'));
    t.entities = t.entities.filter((e) => e.id !== 'c');
    const r = mergeAdventures(b, m, t, 'mine');
    expect(names(r.adv)).toBe('A T B M');
    expect(r.conflicts).toEqual([]);
  });

  it('lets the preferred side win when both changed the same field, and reports it', () => {
    const b = base();
    const m = copy(b);
    const t = copy(b);
    m.entities[0].name = 'Mine';
    t.entities[0].name = 'Theirs';
    expect(names(mergeAdventures(b, m, t, 'mine').adv)).toBe('Mine B C');
    const r = mergeAdventures(b, m, t, 'theirs');
    expect(names(r.adv)).toBe('Theirs B C');
    expect(r.conflicts).toEqual(['A']);
  });

  it('keeps an entity one side changed and the other deleted, when that side is preferred', () => {
    const b = base();
    const m = copy(b);
    const t = copy(b);
    m.entities[2].pinned = true;
    t.entities.pop();
    expect(names(mergeAdventures(b, m, t, 'mine').adv)).toBe('A B C');
    expect(names(mergeAdventures(b, m, t, 'theirs').adv)).toBe('A B');
  });

  it('keeps a reordering made on one side together with additions on the other', () => {
    const b = base();
    const m = copy(b);
    const t = copy(b);
    m.entities.reverse();
    t.entities.push(ent('d'));
    expect(names(mergeAdventures(b, m, t, 'theirs').adv)).toBe('C B A D');
  });

  it('merges chapter moves, renames and new subchapters', () => {
    const b = base();
    const m = copy(b);
    const t = copy(b);
    // mine: move y into x (first); theirs: rename x2 and add a subchapter to y
    const y = m.chapters.pop()!;
    m.chapters[0].children.unshift(y);
    t.chapters[0].children[1].title = 'X2!';
    t.chapters[1].children.push(ch('y1'));
    const r = mergeAdventures(b, m, t, 'mine');
    expect(tree(r.adv)).toBe('x .y ..y1 .x1 .X2!');
    expect(r.conflicts).toEqual([]);
  });

  it('moves a kept chapter to the top level when its parent was deleted on the other side', () => {
    const b = base();
    const m = copy(b);
    const t = copy(b);
    m.chapters[0].children[0].title = 'kept';
    t.chapters.shift();
    const r = mergeAdventures(b, m, t, 'mine');
    expect(tree(r.adv)).toBe('y kept');
    expect(r.conflicts).toEqual(['chapter “x1”']);
    expect(tree(mergeAdventures(b, m, t, 'theirs').adv)).toBe('y');
  });

  it('merges the title and the current chapter', () => {
    const b = base();
    const m = copy(b);
    const t = copy(b);
    m.title = 'New title';
    t.session.current = 'y';
    const r = mergeAdventures(b, m, t, 'theirs');
    expect(r.adv.title).toBe('New title');
    expect(r.adv.session.current).toBe('y');
  });
});
