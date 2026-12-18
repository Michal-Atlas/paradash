import { describe, expect, it } from 'vitest';
import { findTerms, normKey } from '../src/lib/analysis/links';
import type { Line, PageLines } from '../src/lib/pdf/lines';
import { defaultAnalysis, emptyAdventure } from '../src/lib/model/types';
import { parseAdventure, serializeAdventure } from '../src/lib/model/xml';

const CW = 0.006;
const BODY = 0.0085; // cap height of body text

/** A line of words; `bold` = indices of bold words; `size` = font size (cap height). */
function L(text: string, x: number, y: number, o: { size?: number; bold?: number[]; para?: number; block?: number } = {}): Line {
  const size = o.size ?? BODY;
  const k = size / BODY;
  let cx = x;
  const words = text.split(' ').map((t, i) => {
    const w = { t, x: cx, y, w: t.length * CW * k, h: 0.011 * k, b: o.bold?.includes(i) ? 0.3 : 0.18 };
    cx += (t.length + 1) * CW * k;
    return w;
  });
  return { words, block: o.block ?? 0, para: o.para ?? 0, size };
}
const page = (lines: Line[]): PageLines => ({ v: 2, lines });
const S = defaultAnalysis();

const p1 = page([
  L('ll FOOD VAT 7', 0.05, 0.05, { size: 0.0115, para: 0 }),
  L('Randalf-R-ALF-1 is an elderly clone who', 0.05, 0.08, { para: 1, bold: [0] }),
  L('knows every shaft. He hates the Food', 0.05, 0.095, { para: 1 }),
  L('Vat 7 supervisor, Gus.', 0.05, 0.11, { para: 1 }),
  L('The cheese is not safe. The equipment', 0.05, 0.14, { para: 2, bold: [3] }),
  L('eye contact.', 0.05, 0.155, { para: 2, size: 0.0115 }),
  L('Synthecheese Inc. sponsors everything here.', 0.38, 0.05, { para: 3, block: 1, bold: [0, 1] }),
]);
const p2 = page([
  L('Later, Randalf-R meets Randalf-R-', 0.05, 0.05, { para: 0 }),
  L('ALF-1 again near Food Vat 7. The', 0.05, 0.065, { para: 0 }),
  L('food vat 7 smells. Nobody likes', 0.05, 0.08, { para: 0 }),
  L('synthecheese inc. or Synthecheese Inc. at all.', 0.05, 0.095, { para: 0 }),
]);

describe('automatic links', () => {
  const terms = findTerms(
    [
      { page: 1, lines: p1 },
      { page: 2, lines: p2 },
    ],
    S,
  );
  const byId = new Map(terms.map((t) => [t.id, t]));

  it('finds headings (bullet junk dropped), bold runs and names; skips sentence ends and lone common words', () => {
    expect(terms.map((t) => [t.label, t.kind])).toEqual([
      ['FOOD VAT 7', 'heading'],
      ['Randalf-R-ALF-1', 'bold'],
      ['Synthecheese Inc', 'bold'],
    ]);
    expect(byId.has('not')).toBe(false); // bold lowercase "not"
    expect(byId.has('eye contact')).toBe(false); // big but sentence-like
  });

  it('links every other occurrence, across line breaks and hyphenation, case-insensitively for phrases', () => {
    const vat = byId.get('food vat 7')!;
    expect(vat.occ.map((o) => o.page)).toEqual([1, 2, 2]);
    expect(vat.occ[0].rects.length).toBe(3); // "Food" / "Vat 7" split over two lines
    const r = byId.get('randalf-r-alf-1')!;
    // "Randalf-R" (short form, via the name rule) + "Randalf-R-" / "ALF-1" joined across the line break
    expect(r.occ.length).toBe(2);
    expect(r.occ[1].rects.length).toBe(2);
    expect(byId.get('synthecheese inc')!.occ.length).toBe(2);
  });

  it('shows the paragraph around a bold definition, and a heading with the text after it', () => {
    const r = byId.get('randalf-r-alf-1')!;
    expect(r.block.rects.length).toBe(3);
    const vat = byId.get('food vat 7')!;
    expect(vat.block.rects.length).toBe(6); // heading + its column's next two paragraphs (not the other column)
  });

  it('respects switched-off terms and the names option', () => {
    const t2 = findTerms([{ page: 1, lines: p1 }, { page: 2, lines: p2 }], { ...S, ignore: ['food vat 7'] });
    expect(t2.some((t) => t.id === 'food vat 7')).toBe(false);
    expect(normKey('  FOOD   Vat 7: ')).toBe('food vat 7');
  });

  it('round-trips link settings in XML', () => {
    const adv = emptyAdventure();
    adv.analysis = { start: 3, end: 40, headingFactor: 1.4, boldFactor: 1.2, names: false, ignore: ['food vat 7', 'a & b'] };
    expect(parseAdventure(serializeAdventure(adv)).analysis).toEqual(adv.analysis);
  });
});
