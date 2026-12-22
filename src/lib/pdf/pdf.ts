import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { Chapter, Rect } from '../model/types';

GlobalWorkerOptions.workerSrc = workerUrl;

export type { PDFDocumentProxy };

export async function openPdf(bytes: ArrayBuffer): Promise<PDFDocumentProxy> {
  // pdf.js transfers (detaches) the buffer it is given; hand it a copy.
  return getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise;
}

// ------------------------------------------------------------ region previews

const PREVIEW_SCALE = 2;
const pageCanvases = new WeakMap<PDFDocumentProxy, Map<number, Promise<HTMLCanvasElement>>>();

/** Renders a page into a new canvas (not cached). */
export async function renderPageUncached(doc: PDFDocumentProxy, pageNo: number, scale: number): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNo);
  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(vp.width);
  canvas.height = Math.ceil(vp.height);
  await page.render({ canvas, viewport: vp }).promise;
  return canvas;
}

export function renderPageCanvas(doc: PDFDocumentProxy, pageNo: number): Promise<HTMLCanvasElement> {
  let m = pageCanvases.get(doc);
  if (!m) pageCanvases.set(doc, (m = new Map()));
  let p = m.get(pageNo);
  if (!p) {
    p = renderPageUncached(doc, pageNo, PREVIEW_SCALE);
    m.set(pageNo, p);
    // keep the cache small
    if (m.size > 12) m.delete(m.keys().next().value!);
  }
  return p;
}

/** Renders just the (padded) box region of a page at `scale` (sharp at any size; nothing else is rendered). */
export async function renderRegion(doc: PDFDocumentProxy, pageNo: number, rects: Rect[], scale: number): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNo);
  const vp = page.getViewport({ scale });
  const u = rects.length ? unionRect(rects) : { x: 0, y: 0, w: 1, h: 1 };
  const x0 = Math.max(0, u.x - BOX_PAD), y0 = Math.max(0, u.y - BOX_PAD);
  const x1 = Math.min(1, u.x + u.w + BOX_PAD), y1 = Math.min(1, u.y + u.h + BOX_PAD);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round((x1 - x0) * vp.width));
  canvas.height = Math.max(1, Math.round((y1 - y0) * vp.height));
  await page.render({ canvas, viewport: vp, transform: [1, 0, 0, 1, -x0 * vp.width, -y0 * vp.height] }).promise;
  return canvas;
}

/** Size of a page at scale 1 (PDF points). */
export async function pageSize(doc: PDFDocumentProxy, pageNo: number): Promise<{ w: number; h: number }> {
  const vp = (await doc.getPage(pageNo)).getViewport({ scale: 1 });
  return { w: vp.width, h: vp.height };
}

/** Draws `src` into `target` turned by `deg` degrees clockwise, at CSS size cssW×cssH of the turned result. */
export function drawTurned(src: HTMLCanvasElement, target: HTMLCanvasElement, deg: number, cssW: number, cssH: number) {
  const dpr = window.devicePixelRatio || 1;
  target.width = Math.round(cssW * dpr);
  target.height = Math.round(cssH * dpr);
  target.style.width = `${Math.round(cssW)}px`;
  target.style.height = `${Math.round(cssH)}px`;
  const ctx = target.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, target.width, target.height);
  const [bw] = rotatedSize(src.width, src.height, deg);
  const k = target.width / bw;
  ctx.translate(target.width / 2, target.height / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.drawImage(src, (-src.width * k) / 2, (-src.height * k) / 2, src.width * k, src.height * k);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

export function unionRect(rects: Rect[]): Rect {
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.w));
  const y1 = Math.max(...rects.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Draws the anchored region (padded) of a PDF page into `target`, at most maxW CSS px wide.
 *  Returns the drawn region as page fractions (to position overlays on the crop). */
/** Size of the bounding box of a w×h rectangle turned by `deg` degrees. */
export function rotatedSize(w: number, h: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  // snap exact quarter turns (cos(90°) is not exactly 0 in floating point)
  const r = (n: number) => (Math.abs(n) < 1e-9 ? 0 : n);
  return [r(w * c) + r(h * s), r(w * s) + r(h * c)];
}

/** margin added around a drawn box when it is cropped for a preview (page fraction) */
export const BOX_PAD = 0.004;

export async function drawRegion(
  doc: PDFDocumentProxy,
  pageNo: number,
  rects: Rect[],
  target: HTMLCanvasElement,
  maxW = 360,
  maxH = 260,
  /** draw at this CSS width of the whole page (so several crops share one scale) instead of fitting maxW/maxH */
  pageW?: number,
  /** degrees clockwise to turn the crop (for boxes around sideways or tilted text) */
  rotate = 0,
): Promise<Rect> {
  const src = await renderPageCanvas(doc, pageNo);
  const pad = BOX_PAD;
  const u = rects.length ? unionRect(rects) : { x: 0, y: 0, w: 1, h: 1 };
  const x = Math.max(0, u.x - pad) * src.width;
  const y = Math.max(0, u.y - pad) * src.height;
  const w = Math.min(1, u.w + 2 * pad) * src.width;
  const h = Math.min(1 - Math.max(0, u.y - pad), u.h + 2 * pad) * src.height;
  const [bw, bh] = rotatedSize(w, h, rotate);
  const k = pageW ? pageW / src.width : Math.min(maxW / bw, maxH / bh, 1.25);
  const dpr = window.devicePixelRatio || 1;
  target.width = Math.round(bw * k * dpr);
  target.height = Math.round(bh * k * dpr);
  target.style.width = `${Math.round(bw * k)}px`;
  target.style.height = `${Math.round(bh * k)}px`;
  const ctx = target.getContext('2d')!;
  if (!(rotate % 360)) ctx.drawImage(src, x, y, w, h, 0, 0, target.width, target.height);
  else {
    // turn around the crop's centre; corners uncovered by a tilt are filled with the paper colour
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.translate(target.width / 2, target.height / 2);
    ctx.rotate((rotate * Math.PI) / 180);
    const s = k * dpr;
    ctx.drawImage(src, x, y, w, h, (-w * s) / 2, (-h * s) / 2, w * s, h * s);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  return { x: x / src.width, y: y / src.height, w: w / src.width, h: h / src.height };
}

// ------------------------------------------------------------ outline -> chapters

export function slugify(s: string): string {
  return (
    s
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'x'
  );
}

export async function outlineToChapters(doc: PDFDocumentProxy, taken: Set<string>): Promise<Chapter[]> {
  const outline = await doc.getOutline();
  if (!outline) return [];
  const uniq = (base: string) => {
    let id = base;
    for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
    taken.add(id);
    return id;
  };
  type Item = (typeof outline)[number];
  const pageOf = async (item: Item): Promise<number | undefined> => {
    try {
      const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
      if (!dest || !dest[0]) return undefined;
      const ref = dest[0];
      return typeof ref === 'number' ? ref + 1 : (await doc.getPageIndex(ref)) + 1;
    } catch {
      return undefined;
    }
  };
  const conv = async (items: Item[]): Promise<Chapter[]> =>
    Promise.all(
      items.map(async (it) => {
        const page = await pageOf(it);
        return {
          id: uniq(slugify(it.title)),
          title: it.title,
          ...(page ? { page } : {}),
          anchors: [],
          children: await conv(it.items ?? []),
        };
      }),
    );
  return conv(outline);
}

/**
 * Positions for labels beside a page so they don't overlap: each label wants to sit at `ys[i]`
 * (0..1 of the page height) and needs `step` of height. Labels are pushed down just enough,
 * and pulled back up if they would run past the bottom. Returns positions in the input order.
 */
export function stackLabels(ys: number[], step: number): number[] {
  const order = ys.map((y, i) => i).sort((a, b) => ys[a] - ys[b] || a - b);
  const pos = order.map((i) => ys[i]);
  for (let k = 1; k < pos.length; k++) pos[k] = Math.max(pos[k], pos[k - 1] + step);
  const last = 1 - step;
  for (let k = pos.length - 1; k >= 0; k--) {
    const limit = k === pos.length - 1 ? last : pos[k + 1] - step;
    if (pos[k] > limit) pos[k] = limit;
  }
  const out = new Array<number>(ys.length);
  order.forEach((i, k) => (out[i] = Math.max(0, pos[k])));
  return out;
}
