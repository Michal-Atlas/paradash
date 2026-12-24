<script lang="ts">
  import { Toolbar } from 'bits-ui';
  import { app } from '../state/app.svelte';
  import { layout } from '../state/layout.svelte';
  import type { PendingSelection } from '../selection';
  import type { Rect } from '../model/types';
  import PdfPage from './PdfPage.svelte';
  import { tick } from 'svelte';

  let { onselect }: { onselect: (s: PendingSelection | null) => void } = $props();

  const doc = $derived(app.pdf!);
  let sizes = $state<{ w: number; h: number }[]>([]);
  let scroller = $state<HTMLDivElement>();
  /** width of the scroller; kept while the PDF pane is hidden (it measures 0 then) */
  let measuredW = $state(0);
  let containerW = $state(800);
  $effect(() => {
    if (measuredW > 0) containerW = measuredW;
  });
  let zoom = $state(1); // multiplier on fit-width
  let visible = $state<Set<number>>(new Set());
  let drag = $state<{ page: number; el: HTMLElement; x0: number; y0: number; x1: number; y1: number } | null>(null);
  const draftRect = (d: NonNullable<typeof drag>): Rect => ({
    x: Math.min(d.x0, d.x1),
    y: Math.min(d.y0, d.y1),
    w: Math.abs(d.x1 - d.x0),
    h: Math.abs(d.y1 - d.y0),
  });
  const target = $derived(app.entity(app.boxTargetId));
  /** brief confirmation after a Shift+drawn box was added */
  let added = $state('');
  let addedTimer: ReturnType<typeof setTimeout> | undefined;

  const locating = $derived(app.locateChapterId ? app.chapterById.get(app.locateChapterId) : undefined);
  function flash(msg: string) {
    added = msg;
    clearTimeout(addedTimer);
    addedTimer = setTimeout(() => (added = ''), 2500);
  }

  function pagePoint(el: HTMLElement, ev: PointerEvent) {
    const b = el.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (ev.clientX - b.left) / b.width)),
      y: Math.min(1, Math.max(0, (ev.clientY - b.top) / b.height)),
    };
  }

  function onpointerdown(ev: PointerEvent) {
    if (ev.button !== 0 || !app.editing) return;
    const el = (ev.target as HTMLElement).closest<HTMLElement>('.page');
    if (!el || (ev.target as HTMLElement).closest('.ovtag, .covtag')) return;
    ev.preventDefault();
    window.getSelection()?.removeAllRanges();
    const p = pagePoint(el, ev);
    drag = { page: Number(el.dataset.page), el, x0: p.x, y0: p.y, x1: p.x, y1: p.y };
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
  }

  function onpointermove(ev: PointerEvent) {
    if (!drag) return;
    const p = pagePoint(drag.el, ev);
    drag.x1 = p.x;
    drag.y1 = p.y;
  }

  function onpointerup(ev: PointerEvent) {
    if (!drag) return;
    const d = drag;
    drag = null;
    const r = draftRect(d);
    if (r.w < 0.01 || r.h < 0.005) return;
    const anchor = { page: d.page, rects: [r] };
    ev.stopPropagation();
    // a chapter waiting for its location box (⌖ in the chapter list)
    const ch = locating;
    if (ch) {
      ch.anchors.push(anchor);
      if (!ch.page) ch.page = d.page;
      app.locateChapterId = null;
      app.setCurrent(ch.id);
      flash(`Location set for ${ch.title}`);
      return;
    }
    // Shift: add straight to the entity boxes were last added to
    if (ev.shiftKey && target) {
      app.addBox(target.id, anchor);
      flash(`Added box ${target.anchors.length} to ${target.name}`);
      return;
    }
    const b = d.el.getBoundingClientRect();
    onselect({
      anchor,
      x: b.left + (r.x + r.w / 2) * b.width,
      y: Math.min(b.top + (r.y + r.h) * b.height, window.innerHeight - 160),
    });
  }

  $effect(() => {
    const d = doc;
    let stop = false;
    (async () => {
      const out: { w: number; h: number }[] = [];
      for (let i = 1; i <= d.numPages; i++) {
        const vp = (await d.getPage(i)).getViewport({ scale: 1 });
        out.push({ w: vp.width, h: vp.height });
      }
      if (!stop) sizes = out;
    })();
    return () => (stop = true);
  });

  const baseW = $derived(sizes.length ? Math.max(...sizes.map((s) => s.w)) : 612);
  /** room beside the pages for the entity and chapter tags (a phone shows no tags) */
  const gutter = $derived(layout.narrow ? 16 : 260);
  const scale = $derived(Math.max(0.3, ((containerW - gutter) / baseW) * zoom));

  $effect(() => {
    if (!scroller || !sizes.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        const next = new Set(visible);
        for (const e of entries) {
          const p = Number((e.target as HTMLElement).dataset.page);
          if (e.isIntersecting) next.add(p);
          else next.delete(p);
        }
        visible = next;
      },
      { root: scroller, rootMargin: '600px 0px' },
    );
    for (const el of scroller.querySelectorAll('.page')) io.observe(el);
    return () => io.disconnect();
  });

  // ------------------------------------------------------------ jumping
  $effect(() => {
    const j = app.jump;
    if (!j || !scroller) return;
    const { page, rects } = j.anchor;
    const el = scroller.querySelector<HTMLElement>(`.page[data-page="${page}"]`);
    if (!el) return;
    const y = rects.length ? Math.min(...rects.map((r) => r.y)) : 0;
    scroller.scrollTo({ top: el.offsetTop + y * el.offsetHeight - 80, behavior: 'smooth' });
  });

  export function currentPage(): number {
    if (!scroller) return 1;
    const mid = scroller.scrollTop + scroller.clientHeight / 3;
    for (const el of scroller.querySelectorAll<HTMLElement>('.page'))
      if (el.offsetTop + el.offsetHeight > mid) return Number(el.dataset.page);
    return 1;
  }

  // ------------------------------------------------------------ page number & keeping the place

  /** page shown in the toolbar (the one a third of the way down the view) */
  let page = $state(1);
  /** where the reader is: the page at the top of the view and how far into it (0..1) */
  function readPos(): { page: number; frac: number } | null {
    if (!scroller || !scroller.clientHeight) return null;
    const top = scroller.scrollTop;
    for (const el of scroller.querySelectorAll<HTMLElement>('.page'))
      if (el.offsetTop + el.offsetHeight > top)
        return { page: Number(el.dataset.page), frac: Math.max(0, (top - el.offsetTop) / el.offsetHeight) };
    return null;
  }
  function restorePos(pos: { page: number; frac: number }) {
    const el = scroller?.querySelector<HTMLElement>(`.page[data-page="${pos.page}"]`);
    if (el && scroller) scroller.scrollTop = el.offsetTop + pos.frac * el.offsetHeight;
  }
  /** last known place, kept while the pane is hidden or being resized */
  let place: { page: number; frac: number } | null = null;
  let restoring = false;
  function onscroll() {
    if (restoring) return;
    place = readPos() ?? place;
    page = currentPage();
    remember();
  }

  // ------------------------------------------------------------ remembering the place across reloads
  // Each PDF's place is kept by its fingerprint, for the most recently used few, so switching
  // between adventures with different PDFs returns to where each one was.
  const PLACE_KEY = 'paradash:pdf-place';
  const KEEP_PLACES = 20;
  type Saved = { pdf: string; page: number; frac: number; zoom: number };
  const fingerprint = $derived(doc.fingerprints[0] ?? '');
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  /** whether this PDF's saved place was applied yet; nothing is saved before, so it isn't overwritten */
  let restoredFor = '';
  function remember() {
    if (restoredFor !== fingerprint) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!place || restoredFor !== fingerprint) return;
      const s: Saved = { pdf: fingerprint, ...place, zoom };
      try {
        const rest = readPlaces().filter((p) => p.pdf !== fingerprint);
        localStorage.setItem(PLACE_KEY, JSON.stringify([s, ...rest].slice(0, KEEP_PLACES)));
      } catch {
        // storage full or disabled: the place just isn't remembered
      }
    }, 300);
  }
  /** saved places, most recently used first (older versions stored a single object) */
  function readPlaces(): Saved[] {
    try {
      const v = JSON.parse(localStorage.getItem(PLACE_KEY) ?? '[]');
      const list: unknown[] = Array.isArray(v) ? v : [v];
      return list.filter((s): s is Saved => !!s && typeof (s as Saved).pdf === 'string' && typeof (s as Saved).page === 'number');
    } catch {
      return [];
    }
  }
  function savedPlace(): Saved | null {
    return readPlaces().find((s) => s.pdf === fingerprint) ?? null;
  }
  $effect(() => {
    void zoom;
    remember();
  });
  $effect(() => {
    const fp = fingerprint;
    if (!scroller || !sizes.length || restoredFor === fp) return;
    const s = savedPlace();
    if (!s) {
      restoredFor = fp;
      return;
    }
    restoring = true;
    zoom = Math.min(4, Math.max(0.3, s.zoom || 1));
    // wait for the pages to take their size at that zoom, then scroll there
    tick().then(() =>
      requestAnimationFrame(() => {
        restorePos(s);
        place = { page: s.page, frac: s.frac };
        page = currentPage();
        restoredFor = fp;
        requestAnimationFrame(() => (restoring = false));
      }),
    );
  });
  // Resizing the pane or zooming changes every page's height; keep the same spot in view.
  $effect.pre(() => {
    void scale;
    const pos = readPos() ?? place;
    if (!pos) return;
    restoring = true;
    tick().then(() => {
      restorePos(pos);
      requestAnimationFrame(() => (restoring = false));
    });
  });

  function goToPage(n: number) {
    const p = Math.min(doc.numPages, Math.max(1, Math.round(n) || 1));
    const el = scroller?.querySelector<HTMLElement>(`.page[data-page="${p}"]`);
    if (el && scroller) scroller.scrollTop = el.offsetTop - 8;
    page = p;
  }

</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && app.locateChapterId && (app.locateChapterId = null)} />

<Toolbar.Root class="bar toolbar" aria-label="PDF">
  <div class="seg" role="group" aria-label="Zoom">
    <Toolbar.Button onclick={() => (zoom = Math.max(0.3, zoom - 0.15))} title="Zoom out">−</Toolbar.Button>
    <span class="zoom">{Math.round(zoom * 100)}%</span>
    <Toolbar.Button onclick={() => (zoom = Math.min(4, zoom + 0.15))} title="Zoom in">+</Toolbar.Button>
    <Toolbar.Button onclick={() => (zoom = 1)} title="Fit width">Fit</Toolbar.Button>
  </div>
  <label class="seg pageno" title="Current page — type a number to go there">
    <span>🗎</span>
    <input
      type="number"
      min="1"
      max={doc.numPages}
      value={page}
      onchange={(e) => goToPage(e.currentTarget.valueAsNumber)}
      onkeydown={(e) => e.key === 'Enter' && goToPage(e.currentTarget.valueAsNumber)}
    />
    <span>/ {doc.numPages}</span>
  </label>
  {#if app.editing && locating}
    <span class="locating">Draw the location of <b>{locating.title}</b> <button class="icon" title="Stop (Esc)" onclick={() => (app.locateChapterId = null)}>✕</button></span>
  {:else if app.editing}
    <span class="note">
      drag to draw a box{#if target}{' · '}<b>Shift</b>+drag adds a box to <b>{target.name}</b>{/if}
    </span>
  {/if}
  {#if added}<span class="added">✓ {added}</span>{/if}
</Toolbar.Root>
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="scroller"
  class:drawing={app.editing}
  class:narrow={layout.narrow}
  bind:this={scroller}
  bind:clientWidth={measuredW}
  {onscroll}
  {onpointerdown}
  {onpointermove}
  {onpointerup}
>
  {#each sizes as s, i (i)}
    <PdfPage
      {doc}
      pageNo={i + 1}
      {scale}
      width={Math.floor(s.w * scale)}
      height={Math.floor(s.h * scale)}
      visible={visible.has(i + 1)}
      draft={drag && drag.page === i + 1 ? draftRect(drag) : null}
    />
  {/each}
</div>

<style>
  :global(.toolbar) {
    padding: 0.3rem 0.6rem;
    border-bottom: 1px solid var(--line);
    font-size: 0.85rem;
  }
  .zoom {
    min-width: 3.4em;
    justify-content: center;
    font-family: var(--mono);
    font-size: 0.9em;
  }
  .locating {
    color: var(--chapter);
  }
  .added {
    color: var(--warn);
  }
  .scroller :global(.page) {
    user-select: none;
  }
  .scroller.drawing :global(.page) {
    cursor: crosshair;
  }
  .pageno input {
    width: 3.5em;
  }
  .pageno > span:first-child {
    padding-right: 0;
  }
  /* "/ 12" in the same face and size as the page number in front of it */
  .pageno > input + span {
    border-left: 0 !important;
    padding-left: 0.2rem;
    font-family: var(--mono);
    font-size: 0.85em;
  }
  .scroller {
    position: relative;
    flex: 1;
    overflow: auto;
    padding: 16px 125px 40vh;
    background: var(--pdf-bg);
  }
  /* a phone: pages fill the width; no tags, the highlighted boxes are tapped instead
     (an entity's box above the chapter box around it) */
  .scroller.narrow {
    padding: 8px 8px 40vh;
  }
  .scroller.narrow :global(:is(.ovtag, .covtag)) {
    display: none;
  }
  .scroller.narrow :global(:is(.ov, .cov)) {
    pointer-events: auto;
    cursor: pointer;
  }
  .scroller.narrow :global(.ov) {
    z-index: 3;
  }
  .scroller.narrow :global(.pno) {
    left: auto;
    right: 4px;
    margin: 0;
    color: var(--clr-dark);
  }
</style>
