import type { Anchor, Rect } from '../model/types';
import { lineBox, type Line, type PageLines, type Word } from '../pdf/lines';

export interface LayoutSettings {
  columns: 'auto' | 1 | 2 | 3;
  headingFactor: number;
}

export interface PlacedLine {
  page: number;
  words: Word[];
  box: Rect;
  para: number;
  col: number;
  zone: number;
  spanning: boolean;
  heading: boolean;
  /** font size estimate (page-height fraction) */
  size: number;
}

export interface PageLayout {
  page: number;
  /** column bands [x0, x1] as page-width fractions */
  columns: [number, number][];
  /** median height of body text lines (page-height fraction) */
  bodyHeight: number;
  /** lines in reading order */
  lines: PlacedLine[];
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

const boxOf = (words: Word[]) => lineBox({ words, block: 0, para: 0 });

/** Headings start with a capital/digit and don't end like a sentence ("eye contact." is a paragraph's last line). */
function looksLikeHeading(words: Word[]): boolean {
  const text = words.map((w) => w.t).join(' ');
  if (!/^[^\p{L}\p{N}]*[\p{Lu}\p{N}]/u.test(text)) return false;
  if (/[,;]$/.test(text)) return false;
  return !(/\.$/.test(text) && /\p{Ll}/u.test(text));
}

/** "ll EQUIPMENT DEPOT", "B R&D LAB": a 1–2 letter token that isn't a word, before a capitalised word. */
const isHeadingJunk = (t: string, next: string) =>
  /^\p{Lu}/u.test(next) && (/^[^\p{L}\p{N}]+$/u.test(t) || (t.length <= 2 && t !== 'A' && /^[lIi1|BEHmn]{1,2}$/.test(t)));

/** Finds column gutters from where words are (and aren't) on the page. */
function findColumns(lines: { words: Word[]; box: Rect }[], setting: LayoutSettings['columns']): [number, number][] {
  if (!lines.length) return [[0, 1]];
  const minX = Math.min(...lines.map((l) => l.box.x));
  const maxX = Math.max(...lines.map((l) => l.box.x + l.box.w));
  const extent = maxX - minX;
  if (setting === 1 || extent <= 0) return [[minX, maxX]];

  const N = 400;
  const cov = new Float64Array(N);
  const bin = (x: number) => Math.min(N - 1, Math.max(0, Math.floor(((x - minX) / extent) * N)));
  // lines wider than most of the text block are titles etc.; don't let them hide the gutters
  for (const l of lines) {
    if (l.box.w > extent * 0.7) continue;
    for (const w of l.words) for (let b = bin(w.x); b <= bin(w.x + w.w); b++) cov[b]++;
  }
  const max = Math.max(...cov);
  // a gutter may be crossed by a few lines (titles, a stray merged line) but by far fewer than a column
  const low = max * 0.15;
  type Run = { a: number; b: number };
  const runs: Run[] = [];
  for (let i = 0; i < N; ) {
    if (cov[i] <= low) {
      let j = i;
      while (j + 1 < N && cov[j + 1] <= low) j++;
      if (i > 0 && j < N - 1) runs.push({ a: i, b: j });
      i = j + 1;
    } else i++;
  }
  const toX = (b: number) => minX + (b / N) * extent;
  let gutters = runs
    .filter((r) => toX(r.b + 1) - toX(r.a) >= 0.008)
    .sort((r1, r2) => r2.b - r2.a - (r1.b - r1.a));
  const want = setting === 'auto' ? 3 : setting - 1;
  gutters = gutters.slice(0, want).sort((r1, r2) => r1.a - r2.a);
  // forced column count without enough visible gutters: split evenly
  if (setting !== 'auto' && gutters.length < want) {
    return Array.from({ length: setting }, (_, i) => [minX + (extent * i) / setting, minX + (extent * (i + 1)) / setting]);
  }
  const cols: [number, number][] = [];
  let x = minX;
  for (const g of gutters) {
    cols.push([x, toX(g.a)]);
    x = toX(g.b + 1);
  }
  cols.push([x, maxX]);
  // drop slivers (a stray word can make a fake column)
  const ok = cols.filter(([a, b]) => b - a >= extent * 0.12);
  return ok.length ? ok : [[minX, maxX]];
}

export function analysePage(page: number, pl: PageLines, s: LayoutSettings): PageLayout {
  const raw = pl.lines.filter((l) => l.words.length).map((l) => ({ ...l, box: lineBox(l) }));
  // body text size: median over words (body text has far more words than headings)
  // OCR pages give sizes for most lines; there, lines without one are never headings
  const sized = raw.some((l) => l.size != null);
  const sizeOf = (l: { size?: number; box: Rect }) => l.size ?? l.box.h;
  const bodyHeight = median(raw.filter((l) => !sized || l.size != null).flatMap((l) => l.words.map(() => sizeOf(l))));
  const columns = findColumns(raw, s.columns);
  const gutters = columns.slice(1).map((c, i) => [columns[i][1], c[0]] as [number, number]);

  // split lines that the OCR merged across a gutter; lines crossing a gutter without a gap there span columns
  type Pre = { words: Word[]; para: number; size?: number; spanning: boolean };
  const pre: Pre[] = [];
  for (const l of raw) {
    let parts: Word[][] = [l.words];
    let spanning = false;
    for (const [g0, g1] of gutters) {
      const next: Word[][] = [];
      for (const ws of parts) {
        const b = boxOf(ws);
        if (b.x < g0 && b.x + b.w > g1) {
          // split before the first word whose centre is past the middle of the gutter
          const mid = (g0 + g1) / 2;
          const tol = (g1 - g0) * 0.5;
          const i = ws.findIndex((w) => w.x + w.w / 2 > mid);
          const before = ws.slice(0, i);
          const gap = i > 0 ? ws[i].x - (ws[i - 1].x + ws[i - 1].w) : 0;
          const gapOk = i > 0 && gap >= (g1 - g0) * 0.6 && before.every((w) => w.x + w.w <= g1 + tol) && ws.slice(i).every((w) => w.x >= g0 - tol);
          if (gapOk) next.push(before, ws.slice(i));
          else {
            spanning = true;
            next.push(ws);
          }
        } else next.push(ws);
      }
      parts = next;
    }
    for (const ws of parts) pre.push({ words: ws, para: l.para, size: l.size, spanning: spanning && parts.length === 1 });
  }

  const colOf = (b: Rect) => {
    let best = 0;
    let bestOv = -1;
    columns.forEach(([a, c], i) => {
      const ov = Math.min(c, b.x + b.w) - Math.max(a, b.x);
      if (ov > bestOv) {
        bestOv = ov;
        best = i;
      }
    });
    return best;
  };

  const placed = pre.map((p) => {
    let box = boxOf(p.words);
    const size = p.size ?? box.h;
    const big = bodyHeight > 0 && (p.size != null || !sized) && size >= bodyHeight * s.headingFactor;
    // a bullet/box before a heading is often read as a short junk token ("ll", "B", "|"): not text
    const words = big && p.words.length > 1 && isHeadingJunk(p.words[0].t, p.words[1].t) ? p.words.slice(1) : p.words;
    const heading = big && looksLikeHeading(words);
    if (heading && words !== p.words) {
      p.words = words;
      box = boxOf(words);
    }
    return {
      page,
      words: p.words,
      box,
      para: p.para,
      col: p.spanning ? -1 : colOf(box),
      zone: 0,
      spanning: p.spanning,
      heading,
      size,
    };
  });

  const spans = placed.filter((l) => l.spanning).sort((a, b) => a.box.y - b.box.y);
  const cy = (l: PlacedLine) => l.box.y + l.box.h / 2;
  for (const l of placed) l.zone = l.spanning ? spans.indexOf(l) + 0.5 : spans.filter((sp) => cy(sp) < cy(l)).length;

  // reading order: zone by zone; within a zone column by column, top to bottom
  placed.sort((a, b) => a.zone - b.zone || a.col - b.col || a.box.y - b.box.y || a.box.x - b.box.x);
  return { page, columns, bodyHeight, lines: placed };
}

// ------------------------------------------------------------------ document text

export interface Seg {
  start: number;
  end: number;
  page: number;
  rect: Rect;
  col: number;
  zone: number;
}

export interface Block {
  kind: 'heading' | 'para';
  start: number;
  end: number;
  page: number;
  /** heading lines only: how much taller than body text */
  scale: number;
  /** first line spans the columns (a page/chapter title) */
  spanning: boolean;
}

export interface DocText {
  text: string;
  segs: Seg[];
  blocks: Block[];
  pages: PageLayout[];
}

const endsSentence = (t: string) => /[.!?:"”')\]]$/.test(t);

/** Flattens analysed pages into one text stream (reading order) with a map back to word boxes. */
export function buildDoc(pages: PageLayout[]): DocText {
  let text = '';
  const segs: Seg[] = [];
  const blocks: Block[] = [];
  let cur: Block | null = null;
  let prev: PlacedLine | null = null;
  let prevBody = 0;

  const startBlock = (l: PlacedLine, body: number) => {
    if (cur) {
      cur.end = text.length;
      blocks.push(cur);
      text += '\n\n';
    }
    cur = {
      kind: l.heading ? 'heading' : 'para',
      start: text.length,
      end: text.length,
      page: l.page,
      scale: body > 0 ? l.size / body : 1,
      spanning: l.spanning,
    };
  };

  for (const pg of pages) {
    for (const l of pg.lines) {
      const body = pg.bodyHeight;
      let brk = true;
      if (cur && prev) {
        const c = cur as Block;
        const lastWord = prev.words[prev.words.length - 1].t;
        if (l.heading || prev.heading) {
          // consecutive heading lines (a wrapped heading) stay together
          brk = !(l.heading && prev.heading && l.page === prev.page && l.col === prev.col && l.box.y - (prev.box.y + prev.box.h) < body);
        } else if (l.page === prev.page && l.col === prev.col && l.zone === prev.zone) {
          const gap = l.box.y - (prev.box.y + prev.box.h);
          brk = (l.para >= 0 && prev.para >= 0 && l.para !== prev.para) || gap > Math.max(body, prevBody) * 0.9;
        } else {
          // moved to the next column/page: a sentence that hasn't ended continues there
          brk = endsSentence(lastWord);
        }
        if (c.kind === 'heading' && !l.heading) brk = true;
      }
      if (brk) startBlock(l, body);
      else if (prev) {
        const lastWord = prev.words[prev.words.length - 1].t;
        // hyphen at line end: keep it before an uppercase letter/digit (Name-R-\nALF-1);
        // before a lowercase letter it is word hyphenation ("main-\ntenance") and is dropped
        if (lastWord.endsWith('-') && /^[A-Z0-9]/.test(l.words[0].t)) {
          /* join directly */
        } else if (lastWord.endsWith('-') && /^[a-z]/.test(l.words[0].t)) {
          text = text.slice(0, -1);
          segs[segs.length - 1].end = text.length;
        } else text += ' ';
      }
      l.words.forEach((w, i) => {
        if (i > 0) text += ' ';
        const start = text.length;
        text += w.t;
        segs.push({ start, end: text.length, page: l.page, rect: { x: w.x, y: w.y, w: w.w, h: w.h }, col: l.col, zone: l.zone });
      });
      prev = l;
      prevBody = body;
    }
  }
  if (cur) {
    (cur as Block).end = text.length;
    blocks.push(cur);
  }
  return { text, segs, blocks, pages };
}

/** Text ranges -> PDF anchors: one per page, one rect per contiguous column chunk. */
export function rangeToAnchors(doc: DocText, start: number, end: number): Anchor[] {
  const groups = new Map<string, { page: number; rects: Rect[]; order: number }>();
  let order = 0;
  for (const s of doc.segs) {
    if (s.end <= start || s.start >= end) continue;
    const key = `${s.page}:${s.zone}:${s.col}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { page: s.page, rects: [], order: order++ }));
    g.rects.push(s.rect);
  }
  const byPage = new Map<number, Rect[]>();
  for (const g of [...groups.values()].sort((a, b) => a.order - b.order)) {
    const x0 = Math.min(...g.rects.map((r) => r.x));
    const y0 = Math.min(...g.rects.map((r) => r.y));
    const x1 = Math.max(...g.rects.map((r) => r.x + r.w));
    const y1 = Math.max(...g.rects.map((r) => r.y + r.h));
    const pad = 0.004;
    const list = byPage.get(g.page) ?? [];
    list.push({ x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad });
    byPage.set(g.page, list);
  }
  return [...byPage].map(([page, rects]) => ({ kind: 'pdf', page, rects }));
}

export function analyseDocument(pages: { page: number; lines: PageLines }[], s: LayoutSettings): DocText {
  return buildDoc(pages.map((p) => analysePage(p.page, p.lines, s)));
}

export type { Line };
