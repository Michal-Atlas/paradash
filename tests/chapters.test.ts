import { describe, expect, it } from 'vitest';
import { flattenChapters, indentChapter, moveChapterTo, outdentChapter } from '../src/lib/model/conditions';
import type { Chapter } from '../src/lib/model/types';
import { parseAdventure, serializeAdventure } from '../src/lib/model/xml';
import { rotatedSize } from '../src/lib/pdf/pdf';

const ch = (id: string, children: Chapter[] = []): Chapter => ({ id, title: id, anchors: [], children });
const tree = () => [ch('a', [ch('a1'), ch('a2')]), ch('b'), ch('c')];
const shape = (cs: Chapter[]) => flattenChapters(cs).map((f) => '.'.repeat(f.depth) + f.chapter.id).join(' ');

describe('moving chapters', () => {
  it('drops a chapter inside another as its last subchapter', () => {
    const t = tree();
    expect(moveChapterTo(t, 'c', 'a', 'inside')).toBe(true);
    expect(shape(t)).toBe('a .a1 .a2 .c b');
  });

  it('drops before and after, across levels', () => {
    const t = tree();
    moveChapterTo(t, 'a2', 'b', 'after');
    expect(shape(t)).toBe('a .a1 b a2 c');
    moveChapterTo(t, 'c', 'a1', 'before');
    expect(shape(t)).toBe('a .c .a1 b a2');
  });

  it('refuses to move a chapter into itself or its own subchapter', () => {
    const t = tree();
    expect(moveChapterTo(t, 'a', 'a1', 'inside')).toBe(false);
    expect(moveChapterTo(t, 'a', 'a', 'after')).toBe(false);
    expect(shape(t)).toBe('a .a1 .a2 b c');
  });

  it('indents under the chapter above and outdents after the parent', () => {
    const t = tree();
    expect(indentChapter(t, 'b')).toBe(true);
    expect(shape(t)).toBe('a .a1 .a2 .b c');
    expect(indentChapter(t, 'a1')).toBe(false);
    expect(outdentChapter(t, 'a1')).toBe(true);
    expect(shape(t)).toBe('a .a2 .b a1 c');
  });
});

describe('rotated boxes', () => {
  it('round-trips rotation through XML and omits it when zero', () => {
    const xml = `<adventure version="1" title="T"><entities>
      <entity id="x" type="item" name="X"><anchor page="2" rects="0.1,0.1,0.2,0.4" rotate="90"/><anchor page="3" rects="0,0,1,1"/></entity>
    </entities></adventure>`;
    const adv = parseAdventure(xml);
    expect(adv.entities[0].anchors.map((a) => a.rotate)).toEqual([90, undefined]);
    const out = serializeAdventure(adv);
    expect(out).toContain('rotate="90"');
    expect(out.match(/rotate=/g)).toHaveLength(1);
  });

  it('computes the size of a turned crop', () => {
    expect(rotatedSize(200, 100, 90)).toEqual([100, 200]);
    expect(rotatedSize(200, 100, 180)).toEqual([200, 100]);
    const [w, h] = rotatedSize(200, 100, 10);
    expect(w).toBeGreaterThan(200);
    expect(h).toBeGreaterThan(100);
  });
});

describe('reordering entities', () => {
  const list = () => ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  const ids = (l: { id: string }[]) => l.map((x) => x.id).join('');
  it('moves an item before or after another, keeping the rest in order', async () => {
    const { moveById } = await import('../src/lib/model/conditions');
    let l = list();
    expect(moveById(l, 'd', 'b', 'before')).toBe(true);
    expect(ids(l)).toBe('adbc');
    l = list();
    moveById(l, 'a', 'c', 'after');
    expect(ids(l)).toBe('bcad');
    expect(moveById(l, 'a', 'a', 'after')).toBe(false);
    expect(moveById(l, 'x', 'a', 'after')).toBe(false);
    expect(ids(l)).toBe('bcad');
  });
});
