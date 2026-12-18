import type { Line } from './lines';

/**
 * Measures how thick each word's strokes are, from the page pixels, and stores it on the word as `b`
 * (mean horizontal ink-run length ÷ the line's font size). Bold words have thicker stems, so they score
 * higher than the other words on the page whatever the font size. The OCR engine can't report bold itself.
 */
export function measureBoldness(canvas: HTMLCanvasElement, lines: Line[]) {
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  // lines without a measured font size (few tall glyphs) use the page's typical size
  const sizes = lines.filter((l) => l.size != null).map((l) => l.size!).sort((a, b) => a - b);
  const typical = sizes.length ? sizes[Math.floor(sizes.length / 2)] : undefined;
  for (const l of lines) {
    for (const w of l.words) {
      const x0 = Math.max(0, Math.floor(w.x * W));
      const y0 = Math.max(0, Math.floor(w.y * H));
      const pw = Math.min(W - x0, Math.ceil(w.w * W));
      const ph = Math.min(H - y0, Math.ceil(w.h * H));
      if (pw < 3 || ph < 3) continue;
      const d = ctx.getImageData(x0, y0, pw, ph).data;
      // threshold halfway between the darkest and the median brightness inside the box
      const lum = new Uint8Array(pw * ph);
      for (let i = 0; i < lum.length; i++) lum[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8;
      const sorted = Uint8Array.from(lum).sort();
      const thr = (sorted[0] + sorted[Math.floor(sorted.length / 2)]) / 2;
      const runs: number[] = [];
      for (let y = 0; y < ph; y++) {
        let run = 0;
        for (let x = 0; x <= pw; x++) {
          if (x < pw && lum[y * pw + x] < thr) run++;
          else if (run) {
            runs.push(run);
            run = 0;
          }
        }
      }
      if (runs.length < 4) continue;
      // inter-quartile mean: ignores serifs/horizontal bars (long runs) and specks (short ones)
      runs.sort((a, b) => a - b);
      const q = runs.slice(Math.floor(runs.length / 4), Math.ceil((runs.length * 3) / 4));
      const stem = q.reduce((a, b) => a + b, 0) / q.length;
      const size = (l.size ?? typical ?? w.h * 0.75) * H;
      if (size > 0) w.b = Math.round((stem / size) * 1000) / 1000;
    }
  }
}
