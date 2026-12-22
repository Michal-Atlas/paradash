import { describe, expect, it } from 'vitest';
import { parseAdventure, serializeAdventure } from '../src/lib/model/xml';

const XML = `<adventure version="1" title="T">
  <source kind="pdf" name="a.pdf" sha256="abc"/>
  <chapters><chapter id="c1" title="One"/></chapters>
  <entities>
    <entity id="gus" type="character" name="Gus-O-GUS-3" chapters="c1">
      <anchor page="4" rects="0.6,0.1,0.3,0.2"/>
      <anchor page="2" rects="0.1,0.5,0.3,0.1"/>
      <anchor page="4" rects="0.05,0.8,0.3,0.1"/>
    </entity>
  </entities>
  <analysis start="3" heading-factor="1.25"><ignore>x</ignore></analysis>
</adventure>`;

describe('entity boxes', () => {
  it('keeps several boxes in their saved order', () => {
    const adv = parseAdventure(XML);
    const e = adv.entities[0];
    expect(e.anchors.map((a) => (a.kind === 'pdf' ? a.page : 0))).toEqual([4, 2, 4]);
    const again = parseAdventure(serializeAdventure(adv));
    expect(again.entities[0].anchors).toEqual(e.anchors);
  });

  it('drops the settings of the removed automatic links', () => {
    const out = serializeAdventure(parseAdventure(XML));
    expect(out).not.toContain('<analysis');
    expect(out).toContain('rects="0.05,0.8,0.3,0.1"');
  });
});
