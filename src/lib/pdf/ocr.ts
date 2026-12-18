import type { Worker } from 'tesseract.js';
import type { Rect } from '../model/types';
import type { PDFDocumentProxy } from './pdf';
import { renderPageCanvas } from './pdf';

/** A recognised word, positioned as fractions of the page (like anchor rects). */
export interface OcrWord extends Rect {
  t: string;
}
/** Words grouped into lines, in reading order. */
export interface OcrPage {
  lines: OcrWord[][];
}

let workerP: Promise<Worker> | null = null;
let queue: Promise<unknown> = Promise.resolve();

function worker(): Promise<Worker> {
  if (!workerP) {
    const dir = new URL(import.meta.env.BASE_URL + 'ocr/', location.href).href;
    workerP = import('tesseract.js').then(({ createWorker, OEM }) =>
      createWorker('eng', OEM.LSTM_ONLY, {
        workerPath: dir + 'worker.min.js',
        corePath: dir,
        langPath: dir.replace(/\/$/, ''),
        workerBlobURL: false,
      }),
    );
    workerP.catch(() => (workerP = null));
  }
  return workerP;
}

/** Tesseract processes one image at a time; serialise jobs so callers can fire and forget. */
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const p = queue.then(job, job);
  queue = p.catch(() => {});
  return p;
}

function crop(src: HTMLCanvasElement, r: Rect): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(r.w * src.width));
  c.height = Math.max(1, Math.round(r.h * src.height));
  c.getContext('2d')!.drawImage(src, r.x * src.width, r.y * src.height, c.width, c.height, 0, 0, c.width, c.height);
  return c;
}

/** Reads the text inside a box on a page. */
export function ocrRegion(doc: PDFDocumentProxy, page: number, r: Rect): Promise<string> {
  return enqueue(async () => {
    const src = await renderPageCanvas(doc, page);
    const w = await worker();
    const { data } = await w.recognize(crop(src, r));
    // keep paragraph breaks, but join lines that the scan wrapped mid-sentence
    return data.text
      .replace(/[ \t]+\n/g, '\n')
      .replace(/(?<!\n)\n(?!\n)/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  });
}

/** Recognises a whole page, returning word boxes for an invisible, selectable text layer. */
export function ocrPage(doc: PDFDocumentProxy, page: number): Promise<OcrPage> {
  return enqueue(async () => {
    const src = await renderPageCanvas(doc, page);
    const w = await worker();
    const { data } = await w.recognize(src, {}, { blocks: true, text: false });
    const lines: OcrWord[][] = [];
    for (const b of data.blocks ?? [])
      for (const p of b.paragraphs)
        for (const l of p.lines) {
          const words = l.words
            .filter((wd) => wd.text.trim() && wd.confidence > 20)
            .map((wd) => ({
              t: wd.text,
              x: wd.bbox.x0 / src.width,
              y: wd.bbox.y0 / src.height,
              w: (wd.bbox.x1 - wd.bbox.x0) / src.width,
              h: (wd.bbox.y1 - wd.bbox.y0) / src.height,
            }));
          if (words.length) lines.push(words);
        }
    return { lines };
  });
}

/** Text of the OCR words whose centres fall inside the box, in reading order. */
export function ocrTextIn(page: OcrPage, r: Rect): string {
  const inside = (w: OcrWord) => {
    const cx = w.x + w.w / 2;
    const cy = w.y + w.h / 2;
    return cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h;
  };
  return page.lines
    .map((l) => l.filter(inside).map((w) => w.t).join(' '))
    .filter(Boolean)
    .join(' ');
}
