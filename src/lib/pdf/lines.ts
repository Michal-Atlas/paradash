import type { Rect } from '../model/types';

/** A word positioned as fractions of the page (like anchor rects). */
export interface Word extends Rect {
  t: string;
  /** stroke thickness relative to the line's font size (bold words score higher); OCR only */
  b?: number;
}

/** A text line; `block`/`para` are the OCR engine's grouping (paragraph changes are paragraph breaks). */
export interface Line {
  words: Word[];
  block: number;
  para: number;
  /** font size estimate (cap height for OCR, font height for embedded text) as a page-height fraction */
  size?: number;
}

/** Tokens that are graphics read as text (bullets, boxes, rules), never words. */
export const isJunkToken = (t: string) => !/[\p{L}\p{N}]/u.test(t) && !/^["'“”‘’(\[]+$/u.test(t) && t.length <= 3;

/** Text lines of one page, from OCR or from the PDF's embedded text. */
export interface PageLines {
  v: 2;
  lines: Line[];
}

export function lineBox(l: Line): Rect {
  const x0 = Math.min(...l.words.map((w) => w.x));
  const y0 = Math.min(...l.words.map((w) => w.y));
  const x1 = Math.max(...l.words.map((w) => w.x + w.w));
  const y1 = Math.max(...l.words.map((w) => w.y + w.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Merge rects that sit on the same line into one, so a selection becomes one rect per line. */
export function mergeRects(rects: Rect[]): Rect[] {
  const out: Rect[] = [];
  for (const r of rects.filter((r) => r.w > 0.002 && r.h > 0.002).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.y - r.y) < last.h * 0.5 && r.x <= last.x + last.w + 0.02) {
      const x1 = Math.max(last.x + last.w, r.x + r.w);
      const y1 = Math.max(last.y + last.h, r.y + r.h);
      last.x = Math.min(last.x, r.x);
      last.y = Math.min(last.y, r.y);
      last.w = x1 - last.x;
      last.h = y1 - last.y;
    } else out.push({ ...r });
  }
  return out;
}
