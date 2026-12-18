import { describe, expect, it } from 'vitest';
import { analyseDocument, analysePage, rangeToAnchors } from '../src/lib/analysis/layout';
import { applyAnalysis, detect, findCharacterHits, removeAutoDetected } from '../src/lib/analysis/detect';
import type { Line, PageLines } from '../src/lib/pdf/lines';
import { defaultAnalysis, emptyAdventure, type Adventure } from '../src/lib/model/types';
import { parseAdventure, serializeAdventure } from '../src/lib/model/xml';

const CW = 0.006; // char width (page fraction)

/** One OCR-like line: words laid out from x with widths from character counts. */
function L(text: string, x: number, y: number, o: { h?: number; para?: number } = {}): Line {
  const h = o.h ?? 0.012;
  const words = [];
  let cx = x;
  for (const t of text.split(' ')) {
    words.push({ t, x: cx, y, w: t.length * CW * (h / 0.012), h });
    cx += (t.length + 1) * CW * (h / 0.012);
  }
  return { words, block: 0, para: o.para ?? 0 };
}

/** Lays out paragraphs into a column starting at (x, y); returns lines. Paragraph = array of line strings. */
function column(x: number, y: number, items: (string[] | { heading: string })[]): Line[] {
  const out: Line[] = [];
  let cy = y;
  let para = 0;
  for (const it of items) {
    if (Array.isArray(it)) {
      for (const t of it) {
        out.push(L(t, x, cy, { para }));
        cy += 0.016;
      }
      cy += 0.012;
    } else {
      out.push(L(it.heading, x, cy, { h: 0.02, para }));
      cy += 0.03;
    }
    para++;
  }
  return out;
}

const page = (lines: Line[]): PageLines => ({ v: 2, lines });
const S = { columns: 'auto' as const, headingFactor: 1.3 };

describe('layout', () => {
  it('splits three columns, reads them in order, and handles a spanning title', () => {
    const lines = [
      L('THE ADVENTURE OF THE MISSING SOMETHING VERY LONG TITLE THAT SPANS EVERYTHING HERE', 0.08, 0.05, { h: 0.02 }),
      ...column(0.08, 0.1, [['alpha one two three four', 'alpha five six seven'], ['alpha eight nine ten']]),
      ...column(0.38, 0.1, [['beta one two three four', 'beta five six seven eight']]),
      ...column(0.68, 0.1, [['gamma one two three four', 'gamma five six seven']]),
    ];
    const pl = analysePage(1, page(lines), S);
    expect(pl.columns.length).toBe(3);
    const order = pl.lines.map((l) => l.words[0].t);
    expect(order).toEqual(['THE', 'alpha', 'alpha', 'alpha', 'beta', 'beta', 'gamma', 'gamma']);
    expect(pl.lines[0].spanning).toBe(true);
  });

  it('splits a line the OCR merged across the gutter', () => {
    const merged: Line = {
      block: 0,
      para: 0,
      words: [...L('left side text', 0.08, 0.1).words, ...L('middle text', 0.38, 0.1).words, ...L('right text', 0.68, 0.1).words],
    };
    const lines = [
      merged,
      ...column(0.08, 0.13, [['alpha one two three four', 'alpha five six seven']]),
      ...column(0.38, 0.13, [['beta one two three four', 'beta five six seven eight']]),
      ...column(0.68, 0.13, [['gamma one two three four', 'gamma five six seven']]),
    ];
    const pl = analysePage(1, page(lines), S);
    expect(pl.columns.length).toBe(3);
    expect(pl.lines.map((l) => l.words[0].t)).toEqual(['left', 'alpha', 'alpha', 'middle', 'beta', 'beta', 'right', 'gamma', 'gamma']);
  });

  it('joins lines, hyphenation and names split at line ends; maps ranges to anchors', () => {
    const lines = column(0.08, 0.1, [
      ['You meet Randalf-R-', 'ALF-1 in the main-', 'tenance shaft.'],
      ['Next paragraph here.'],
    ]);
    const doc = analyseDocument([{ page: 3, lines: page(lines) }], { ...S, columns: 1 });
    expect(doc.text).toBe('You meet Randalf-R-ALF-1 in the maintenance shaft.\n\nNext paragraph here.');
    expect(doc.blocks.length).toBe(2);
    const i = doc.text.indexOf('Randalf');
    const a = rangeToAnchors(doc, i, i + 'Randalf-R-ALF-1'.length);
    expect(a.length).toBe(1);
    expect(a[0]).toMatchObject({ kind: 'pdf', page: 3 });
    expect((a[0] as { rects: unknown[] }).rects.length).toBe(1);
  });

  it('uses measured font size for headings and ignores sentence-like lines', () => {
    const big = (t: string, y: number, size?: number): Line => ({ ...L(t, 0.08, y), size });
    const lines = [
      big('ll EQUIPMENT DEPOT', 0.05, 0.0115), // caps heading: same box height as body text, bigger font
      big('Petra-Y-PET-2 runs the depot with', 0.08, 0.0085),
      big('an iron fist. She is a bored clone', 0.1, 0.0085),
      big('eye contact.', 0.12, 0.0115), // few cap-height glyphs measured wrongly: sentence end, not a heading
      big('in correctly', 0.14), // no size at all: never a heading on an OCR page
      big('who loves paperwork more than', 0.16, 0.0085),
      big('anything in Alpha Complex today.', 0.18, 0.0085),
    ];
    const pl = analysePage(1, page(lines), { ...S, columns: 1 });
    expect(pl.lines.filter((l) => l.heading).map((l) => l.words.map((w) => w.t).join(' '))).toEqual(['EQUIPMENT DEPOT']);
  });

  it('continues a sentence across columns and pages', () => {
    const p1 = column(0.08, 0.1, [['This sentence goes on and']]);
    const p2 = column(0.08, 0.1, [['ends on the next page.']]);
    const doc = analyseDocument(
      [
        { page: 1, lines: page(p1) },
        { page: 2, lines: page(p2) },
      ],
      { ...S, columns: 1 },
    );
    expect(doc.text).toBe('This sentence goes on and ends on the next page.');
    const a = rangeToAnchors(doc, 0, doc.text.length);
    expect(a.map((x) => (x as { page: number }).page)).toEqual([1, 2]);
  });
});

describe('character names', () => {
  it('reads noisy OCR forms', () => {
    const hits = findCharacterHits('Then Randa1f-R-ALF-l and Bob - Y - B0B - 2 and Sue-UV-SUE-O met. Not-a-name.');
    expect(hits.map((h) => `${h.name}-${h.rank}-${h.letters}-${h.number}`)).toEqual([
      'Randalf-R-ALF-1',
      'Bob-Y-BOB-2',
      'Sue-U-SUE-0',
    ]);
  });
});

function sampleDoc() {
  const p2 = [
    ...column(0.08, 0.08, [
      { heading: 'FOOD VAT 7' },
      ['Randalf-R-ALF-1 is a nervous', 'clone in charge of the vats.', 'He hates Troubleshooters.'],
      ['He keeps a secret laser.'],
      ['Gus-O-GUS-3 the supervisor', 'shouts a lot.'],
      ['The vat bubbles. Randalf-R', 'stares at it.'],
    ]),
    ...column(0.38, 0.08, [
      ['Some more text about', 'nothing in particular at all.'],
      { heading: 'll Briefing Room' },
      ['Gus-O is here, and so is the', 'Computer of course.'],
    ]),
    ...column(0.68, 0.08, [['Third column filler text here', 'and more filler text too.']]),
  ];
  return analyseDocument([{ page: 2, lines: page(p2) }], S);
}

function adventure(): Adventure {
  const adv = emptyAdventure();
  adv.chapters = [
    { id: 'intro', title: 'Introduction', page: 1, anchors: [], children: [] },
    { id: 'mission', title: 'The Mission', page: 2, anchors: [], children: [] },
    { id: 'later', title: 'Later', page: 9, anchors: [], children: [] },
  ];
  adv.entities = [
    { id: 'computer', type: 'other', name: 'Computer', aliases: [], chapters: [], pinned: false, description: '', variants: [], anchors: [], notes: '' },
  ];
  return adv;
}

describe('detect', () => {
  it('finds location headings, characters, descriptions and in-play chapters', () => {
    const doc = sampleDoc();
    const res = detect(doc, adventure(), defaultAnalysis());
    expect(res.locations.map((l) => l.title)).toEqual(['Food Vat 7', 'Briefing Room']);
    expect(res.locations.every((l) => l.parentId === 'mission')).toBe(true);

    const r = res.characters.find((c) => c.first === 'Randalf')!;
    expect(r.name).toBe('Randalf-R-ALF-1');
    expect(r.clearance).toBe('R');
    expect(r.aliases).toContain('Randalf-R');
    expect(r.mentions).toBe(2);
    // intro paragraph plus the following one, stopping before Gus's paragraph
    expect(r.description).toBe(
      'Randalf-R-ALF-1 is a nervous clone in charge of the vats. He hates Troubleshooters.\n\nHe keeps a secret laser.',
    );
    expect(r.locations).toEqual(['food vat 7']);

    const g = res.characters.find((c) => c.first === 'Gus')!;
    expect(g.description).toBe('Gus-O-GUS-3 the supervisor shouts a lot.');
    expect(g.locations.sort()).toEqual(['briefing room', 'food vat 7']);
    expect(res.existingMentions.computer).toEqual(['briefing room']);
  });

  it('uses large headings and drops bullet junk read as text', () => {
    const lines = column(0.08, 0.08, [{ heading: 'B BIG ROOM' }, ['Text text text text text.'], { heading: '■ Other Room' }, ['More text text text text.']]);
    const doc = analyseDocument([{ page: 1, lines: page(lines) }], { ...S, columns: 1 });
    const res = detect(doc, emptyAdventure(), defaultAnalysis());
    expect(res.locations.map((l) => l.title)).toEqual(['Big Room', 'Other Room']);
  });

  it('applies idempotently and can be undone', () => {
    const doc = sampleDoc();
    const adv = adventure();
    const ids = (base: string, taken: Iterable<string>) => {
      const s = new Set(taken);
      let id = base;
      for (let i = 2; s.has(id); i++) id = `${base}-${i}`;
      return id;
    };
    const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const run = () => {
      const res = detect(doc, adv, defaultAnalysis());
      return applyAnalysis(
        adv,
        res,
        {
          locations: new Map(res.locations.map((l) => [l.key, { title: l.title, parentId: l.parentId }])),
          characters: new Map(res.characters.map((c) => [c.key, { name: c.name }])),
          assignExisting: true,
        },
        ids,
        slug,
      );
    };
    expect(run()).toEqual({ chaptersCreated: 2, chaptersUpdated: 0, entitiesCreated: 2, entitiesUpdated: 1 });
    const mission = adv.chapters.find((c) => c.id === 'mission')!;
    expect(mission.children.map((c) => c.title)).toEqual(['Food Vat 7', 'Briefing Room']);
    const gus = adv.entities.find((e) => e.name === 'Gus-O-GUS-3')!;
    expect(gus.chapters).toEqual(['food-vat-7', 'briefing-room']);
    expect(gus.anchors.length).toBe(1);
    expect(adv.entities.find((e) => e.id === 'computer')!.chapters).toEqual(['briefing-room']);

    const again = run();
    expect(again.chaptersCreated).toBe(0);
    expect(again.entitiesCreated).toBe(0);
    expect(adv.entities.length).toBe(3);
    expect(mission.children.length).toBe(2);

    // XML round trip keeps origin + settings
    adv.analysis = { ...defaultAnalysis(), start: 2, columns: 3, bareNames: true };
    const back = parseAdventure(serializeAdventure(adv));
    expect(back.analysis).toEqual(adv.analysis);
    expect(back.chapters[1].children[0].origin).toBe('auto');
    expect(back.entities.find((e) => e.name === 'Gus-O-GUS-3')!.origin).toBe('auto');

    expect(removeAutoDetected(adv)).toEqual({ chapters: 2, entities: 2 });
    expect(adv.chapters.find((c) => c.id === 'mission')!.children).toEqual([]);
    expect(adv.entities.map((e) => e.id)).toEqual(['computer']);
    expect(adv.entities[0].chapters).toEqual([]);
  });
});
