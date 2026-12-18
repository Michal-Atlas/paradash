import { describe, expect, it } from 'vitest';
import { parseAdventure, serializeAdventure } from '../src/lib/model/xml';
import { activeVariants, inPlay } from '../src/lib/model/conditions';
import { buildMatcher } from '../src/lib/linker/matcher';
import { linkify } from '../src/lib/linker/linkify';
import { emptyAdventure, newEntity, type Adventure } from '../src/lib/model/types';

function sample(): Adventure {
  const a = emptyAdventure();
  a.title = 'Test & "quotes"';
  a.source = { kind: 'text', name: 'x', text: 'Line one\n  <b>indented</b> & more' };
  a.chapters = [
    {
      id: 'c2',
      title: 'Act 2',
      page: 3,
      anchors: [{ kind: 'pdf', page: 3, rects: [{ x: 0.05, y: 0.1, w: 0.9, h: 0.4 }] }],
      children: [{ id: 'c2a', title: 'Briefing', anchors: [], children: [] }],
    },
    { id: 'c6', title: 'Act 6', anchors: [{ kind: 'text', start: 0, end: 4 }], children: [] },
  ];
  a.choices = [
    { id: 'helped', chapter: 'c2', label: 'Did they help?', options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }] },
  ];
  a.entities = [
    newEntity({
      id: 'randalf',
      name: 'Randalf',
      aliases: ['Randalf-R-ALF', 'the old man'],
      clearance: 'R',
      chapters: ['c2', 'c6'],
      description: 'An old\n  multi-line description <with> tags & stuff',
      variants: [
        { choice: 'helped', is: 'no', chapters: ['c6'], text: 'Randalf is evil.' },
        { choice: 'helped', is: 'yes', chapters: ['c6'], text: 'Randalf saves the day.' },
      ],
      anchors: [{ kind: 'pdf', page: 4, rects: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.05 }] }, { kind: 'text', start: 3, end: 9 }],
      notes: 'Speaks in riddles',
    }),
    newEntity({ id: 'gun', name: 'Laser', type: 'item', chapters: ['c2a'], pinned: true }),
  ];
  a.session = { current: 'c2', records: { helped: 'no' } };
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
  it('shows variants only once recorded and in the right chapter', () => {
    const a = sample();
    const r = a.entities[0];
    expect(activeVariants(r, a)).toEqual([]); // current c2, variants for c6
    a.session.current = 'c6';
    expect(activeVariants(r, a).map((v) => v.text)).toEqual(['Randalf is evil.']);
    a.session.records = {};
    expect(activeVariants(r, a)).toEqual([]);
  });
});

describe('matcher', () => {
  const m = buildMatcher(sample().entities);
  it('prefers longer aliases, whole words, case-insensitive, across line breaks', () => {
    const t = 'Randalf-R-ALF met randalf. Randalfo no. The old\nman left with a laser.';
    const segs = linkify(t, m);
    expect(segs.filter((s) => s.entityId).map((s) => [s.text, s.entityId])).toEqual([
      ['Randalf-R-ALF', 'randalf'],
      ['randalf', 'randalf'],
      ['The old\nman', 'randalf'],
      ['laser', 'gun'],
    ]);
    expect(segs.map((s) => s.text).join('')).toBe(t);
  });
  it('skips self links', () => {
    expect(linkify('Randalf', m, 'randalf')).toEqual([{ text: 'Randalf' }]);
  });
});

describe('sample adventure', () => {
  it('parses and round-trips', async () => {
    const { readFileSync } = await import('node:fs');
    const xml = readFileSync('public/sample.paradash.xml', 'utf8');
    const a = parseAdventure(xml);
    expect(a.entities.length).toBeGreaterThan(5);
    const r = a.entities.find((e) => e.id === 'randalf')!;
    const anchor = r.anchors[0];
    expect(anchor.kind === 'text' && a.source.text!.slice(anchor.start, anchor.end)).toMatch(/^Randalf-R-ALF-1: A wheezing/);
    expect(parseAdventure(serializeAdventure(a))).toEqual(a);
  });
});
