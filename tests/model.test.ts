import { describe, expect, it } from 'vitest';
import { parseAdventure, serializeAdventure } from '../src/lib/model/xml';
import { inPlay } from '../src/lib/model/conditions';
import { emptyAdventure, newEntity, type Adventure } from '../src/lib/model/types';

function sample(): Adventure {
  const a = emptyAdventure();
  a.title = 'Test & "quotes"';
  a.source = { name: 'adventure.pdf', sha256: 'abc123' };
  a.chapters = [
    {
      id: 'c2',
      title: 'Act 2',
      page: 3,
      anchors: [{ page: 3, rects: [{ x: 0.05, y: 0.1, w: 0.9, h: 0.4 }] }],
      children: [{ id: 'c2a', title: 'Briefing', anchors: [], children: [] }],
    },
    { id: 'c6', title: 'Act 6', anchors: [], children: [] },
  ];
  a.entities = [
    newEntity({
      id: 'randalf',
      name: 'Randalf',
      clearance: 'R',
      chapters: ['c2', 'c6'],
      anchors: [
        { page: 4, rects: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.05 }] },
        { page: 5, rects: [{ x: 0.5, y: 0.1, w: 0.1, h: 0.6 }], rotate: 90 },
      ],
    }),
    newEntity({ id: 'gun', name: 'Laser', type: 'item', chapters: ['c2a'], pinned: true }),
  ];
  a.session = { current: 'c2' };
  return a;
}

describe('xml', () => {
  it('round-trips losslessly', () => {
    const a = sample();
    const xml = serializeAdventure(a);
    expect(parseAdventure(xml)).toEqual(a);
    expect(serializeAdventure(parseAdventure(xml))).toBe(xml);
  });
  it('reports bad xml', () => {
    expect(() => parseAdventure('<adventure>')).toThrow();
    expect(() => parseAdventure('<foo/>')).toThrow(/adventure/);
  });
});

describe('conditions', () => {
  it('in play by chapter, ancestors, descendants and pin', () => {
    const a = sample();
    const [r, gun] = a.entities;
    a.session.current = 'c2a';
    expect(inPlay(r, a)).toBe(true); // assigned to parent
    a.session.current = 'c2';
    expect(inPlay(gun, a)).toBe(true); // assigned to subchapter
    a.session.current = 'c6';
    gun.pinned = false;
    expect(inPlay(gun, a)).toBe(false);
  });
});
