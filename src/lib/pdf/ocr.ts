import type { Worker } from 'tesseract.js';
import { Util } from 'pdfjs-dist';
import type { Rect } from '../model/types';
import type { PDFDocumentProxy } from './pdf';
import { renderPageCanvas, renderPageUncached } from './pdf';
import { measureBoldness } from './bold';
import { isJunkToken, type Line, type PageLines, type Word } from './lines';

export type { PageLines as OcrPage, Word as OcrWord };

/** Scans are rendered at this scale (×72 dpi) for OCR; small three-column text needs the resolution. */
const OCR_SCALE = 3;

// tesseract page segmentation modes (PSM enum values; strings as setParameters expects)
const PSM_AUTO = '3' as import('tesseract.js').PSM;
const PSM_SINGLE_BLOCK = '6' as import('tesseract.js').PSM;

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
    await w.setParameters({ tessedit_pageseg_mode: PSM_SINGLE_BLOCK });
    const { data } = await w.recognize(crop(src, r));
    // keep paragraph breaks, but join lines that the scan wrapped mid-sentence
    return data.text
      .replace(/[ \t]+\n/g, '\n')
      .replace(/(?<!\n)\n(?!\n)/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  });
}

/** Font size of an OCR line: the median height of glyphs that reach cap height (capitals, digits, b d f h k l).
 *  Word boxes can't tell sizes apart: a large all-caps heading is as tall as body text with ascenders + descenders. */
function lineSize(l: import('tesseract.js').Line, H: number): number | undefined {
  const hs: number[] = [];
  for (const w of l.words)
    for (const s of w.symbols ?? []) if (/^[A-PR-Z0-9bdfhkl]$/.test(s.text)) hs.push(s.bbox.y1 - s.bbox.y0);
  // too few such glyphs (e.g. "eye contact."): size unknown
  return hs.length >= 3 ? hs.sort((a, b) => a - b)[Math.floor(hs.length / 2)] / H : undefined;
}

/** Recognises a whole page: word boxes (for the invisible text layer) grouped into lines/paragraphs/blocks. */
export function ocrPage(doc: PDFDocumentProxy, page: number): Promise<PageLines> {
  return enqueue(async () => {
    const src = await renderPageUncached(doc, page, OCR_SCALE);
    const w = await worker();
    // full page segmentation: finds columns and text blocks (tesseract.js defaults to a single block)
    await w.setParameters({ tessedit_pageseg_mode: PSM_AUTO });
    const { data } = await w.recognize(src, {}, { blocks: true, text: false });
    const lines: Line[] = [];
    let para = 0;
    (data.blocks ?? []).forEach((b, block) => {
      for (const p of b.paragraphs) {
        for (const l of p.lines) {
          const words = l.words
            .filter((wd) => wd.text.trim() && wd.confidence > 15 && !isJunkToken(wd.text.trim()))
            .map((wd) => ({
              t: wd.text,
              x: wd.bbox.x0 / src.width,
              y: wd.bbox.y0 / src.height,
              w: (wd.bbox.x1 - wd.bbox.x0) / src.width,
              h: (wd.bbox.y1 - wd.bbox.y0) / src.height,
            }));
          if (words.length) lines.push({ words, block, para, size: lineSize(l, src.height) });
        }
        para++;
      }
    });
    measureBoldness(src, lines);
    src.width = src.height = 0;
    return { v: 2, lines: lines.filter((l) => l.words.length) };
  });
}

/** Adds boldness to OCR results made before it was measured (no new OCR needed). */
export function addBoldness(doc: PDFDocumentProxy, page: number, pl: PageLines): Promise<PageLines> {
  return enqueue(async () => {
    const src = await renderPageUncached(doc, page, OCR_SCALE);
    const lines = pl.lines.map((l) => ({ ...l, words: l.words.map((w) => ({ ...w })) }));
    measureBoldness(src, lines);
    src.width = src.height = 0;
    return { v: 2, lines };
  });
}

/** Lines from a PDF page's embedded text (no OCR needed). Paragraphs are unknown (para = -1). */
export async function nativePageLines(doc: PDFDocumentProxy, pageNo: number): Promise<PageLines> {
  const page = await doc.getPage(pageNo);
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent();
  type Run = { x: number; y: number; w: number; h: number; str: string };
  const runs: Run[] = [];
  for (const it of tc.items) {
    if (!('str' in it) || !it.str.trim()) continue;
    const t = Util.transform(vp.transform, it.transform);
    const h = Math.hypot(t[2], t[3]);
    runs.push({ x: t[4] / vp.width, y: (t[5] - h) / vp.height, w: it.width / vp.width, h: h / vp.height, str: it.str });
  }
  // group runs into lines: same baseline, no big horizontal gap (gaps separate columns)
  runs.sort((a, b) => a.y + a.h - (b.y + b.h) || a.x - b.x);
  const lines: Line[] = [];
  let cur: Run[] = [];
  const flush = () => {
    if (!cur.length) return;
    const words: Word[] = [];
    for (const r of cur.sort((a, b) => a.x - b.x)) {
      // split runs into words, spreading the run width by character count
      const parts = r.str.split(/(\s+)/);
      const total = r.str.length || 1;
      let off = 0;
      for (const p of parts) {
        if (p.trim()) words.push({ t: p, x: r.x + (off / total) * r.w, y: r.y, w: (p.length / total) * r.w, h: r.h });
        off += p.length;
      }
    }
    lines.push({ words, block: 0, para: -1, size: Math.max(...cur.map((r) => r.h)) });
    cur = [];
  };
  for (const r of runs) {
    const last = cur[cur.length - 1];
    const sameLine = last && Math.abs(last.y + last.h - (r.y + r.h)) < Math.min(last.h, r.h) * 0.5;
    const gap = last ? r.x - (last.x + last.w) : 0;
    if (!sameLine || gap > Math.max(last.h, r.h) * (vp.height / vp.width) * 1.5) flush();
    cur.push(r);
  }
  flush();
  return { v: 2, lines: lines.filter((l) => l.words.length) };
}

/** Text of the OCR words whose centres fall inside the box, in reading order. */
export function ocrTextIn(page: PageLines, r: Rect): string {
  const inside = (w: Word) => {
    const cx = w.x + w.w / 2;
    const cy = w.y + w.h / 2;
    return cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h;
  };
  return page.lines
    .map((l) => l.words.filter(inside).map((w) => w.t).join(' '))
    .filter(Boolean)
    .join(' ');
}
