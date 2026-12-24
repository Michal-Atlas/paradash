import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FORMAT_VERSION, parseAdventure, serializeAdventure } from '../src/lib/model/xml';

/** The XML examples in docs/xml-format.md must stay valid. */
const doc = readFileSync('docs/xml-format.md', 'utf8');
const examples = [...doc.matchAll(/```xml\n([\s\S]*?)```/g)].map((m) => m[1]);

describe('docs/xml-format.md', () => {
  it('documents the current version', () => {
    expect(doc).toContain(`Current version: **${FORMAT_VERSION}**`);
    expect(examples.length).toBeGreaterThan(0);
  });

  it('has examples that load as described', () => {
    const a = parseAdventure(examples[0]);
    expect(a.title).toBe('The Glowing Cheese Incident');
    expect(a.id).toBe('0b5c3f1e-7d2a-4e8b-a6c4-93f1d2e85a70');
    expect(a.source).toEqual({ name: 'adventure.pdf', sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(a.chapters.map((c) => c.id)).toEqual(['act1', 'act2']);
    expect(a.chapters[0].children[0].id).toBe('act1-room');
    expect(a.entities.map((e) => e.id)).toEqual(['gloria', 'note', 'computer']);
    expect(a.entities[0]).toMatchObject({ clearance: 'R', pinned: true, chapters: ['act1', 'act2'] });
    expect(a.entities[0].anchors.map((b) => b.rects[0].x)).toEqual([0.07, 0.52]);
    expect(a.entities[1].anchors[0].rotate).toBe(-90);
    expect(a.session.current).toBe('act1');
  });

  it('round-trips the example and writes the current version', () => {
    const a = parseAdventure(examples[0]);
    const out = serializeAdventure(a);
    expect(out).toContain(`<adventure version="${FORMAT_VERSION}"`);
    expect(parseAdventure(out)).toEqual(a);
  });
});

describe('compatibility', () => {
  it('reads version 1 files, ignoring what no longer exists', () => {
    const v1 = `<adventure title="Old">
      <source kind="pdf" name="a.pdf" sha256="abc"/>
      <chapters><chapter id="c1" title="One"><anchor start="0" end="4"/></chapter></chapters>
      <choices><choice id="q" chapter="c1" label="?"><option id="y" label="Y"/></choice></choices>
      <entities>
        <entity id="e" type="character" name="E" aliases="Eee" chapters="c1">
          <description>text</description><when choice="q" is="y">more</when>
          <anchor page="2" rects="0.1,0.2,0.3,0.4"/><anchor start="5" end="9"/>
          <notes>n</notes>
        </entity>
      </entities>
      <session current="c1"><record choice="q" value="y"/></session>
    </adventure>`;
    const a = parseAdventure(v1);
    expect(a.source).toEqual({ name: 'a.pdf', sha256: 'abc' });
    expect(a.chapters[0].anchors).toEqual([]);
    expect(a.entities[0]).toEqual({
      id: 'e',
      type: 'character',
      name: 'E',
      chapters: ['c1'],
      pinned: false,
      anchors: [{ page: 2, rects: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.4 }] }],
    });
    expect(a.session).toEqual({ current: 'c1' });
  });

  it('drops a version 1 pasted-text source', () => {
    expect(parseAdventure('<adventure version="1"><source kind="text">hello</source></adventure>').source).toEqual({});
  });

  it('ignores unknown elements and attributes', () => {
    const a = parseAdventure(
      `<adventure version="2" future="x"><later/><entities><entity id="e" name="E" colour="red"><anchor page="1" rects="0,0,1,1" glow="yes"/><sticker/></entity></entities></adventure>`,
    );
    expect(a.entities[0].anchors).toEqual([{ page: 1, rects: [{ x: 0, y: 0, w: 1, h: 1 }] }]);
  });

  it('refuses files from a newer version', () => {
    expect(() => parseAdventure(`<adventure version="${FORMAT_VERSION + 1}"/>`)).toThrow(/newer Paradash/);
  });

  it('loads the bundled sample', () => {
    const a = parseAdventure(readFileSync('public/sample.paradash.xml', 'utf8'));
    expect(a.source.name).toBe('sample.pdf');
    expect(a.entities.length).toBeGreaterThan(5);
    expect(parseAdventure(serializeAdventure(a))).toEqual(a);
  });
});
