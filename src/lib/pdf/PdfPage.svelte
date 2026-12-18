<script lang="ts">
  import { TextLayer, type PDFDocumentProxy } from 'pdfjs-dist';
  import { app } from '../state/app.svelte';
  import { highlightMentions } from './textLayer';
  import { unionRect } from './pdf';
  import type { Rect } from '../model/types';

  let {
    doc,
    pageNo,
    scale,
    width,
    height,
    visible,
    draft = null,
  }: {
    doc: PDFDocumentProxy;
    pageNo: number;
    scale: number;
    width: number;
    height: number;
    visible: boolean;
    draft?: Rect | null;
  } = $props();

  let ocrDiv = $state<HTMLDivElement>();
  const typeOf = (id: string) => app.entityById.get(id)?.type;
  const preview = $derived(
    (app.previewAnchors ?? []).flatMap((a) => (a.kind === 'pdf' && a.page === pageNo ? a.rects : [])),
  );
  const layout = $derived(app.showLayout ? app.layouts[pageNo] : undefined);
  const ocr = $derived(app.ocr[pageNo]);
  const scanned = $derived(app.scannedPages.has(pageNo));

  /** Stretch an OCR word span horizontally so its (invisible) text covers the word in the scan. */
  function fit(el: HTMLElement, w: { w: number; h: number; width: number; height: number }) {
    const apply = (w: { w: number; h: number; width: number; height: number }) => {
      el.style.fontSize = `${w.h * w.height * 0.9}px`;
      el.style.transform = '';
      const natural = el.offsetWidth;
      if (natural > 0) el.style.transform = `scaleX(${(w.w * w.width) / natural})`;
    };
    apply(w);
    return { update: apply };
  }

  $effect(() => {
    // re-highlight mentions in the OCR layer whenever words or names change
    ocr;
    width;
    const m = app.matcher;
    if (ocrDiv) highlightMentions(Array.from(ocrDiv.querySelectorAll<HTMLElement>('span.ow')), m, typeOf);
  });

  let canvas = $state<HTMLCanvasElement>();
  let textDiv = $state<HTMLDivElement>();
  let textDivs = $state.raw<HTMLElement[]>([]);
  let renderedScale = 0;

  $effect(() => {
    if (!visible || !canvas || !textDiv) return;
    if (renderedScale === scale) return;
    let cancelled = false;
    const c = canvas;
    const t = textDiv;
    (async () => {
      const page = await doc.getPage(pageNo);
      const vp = page.getViewport({ scale });
      const dpr = window.devicePixelRatio || 1;
      c.width = Math.floor(vp.width * dpr);
      c.height = Math.floor(vp.height * dpr);
      const task = page.render({ canvas: c, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      await task.promise;
      if (cancelled) return;
      t.replaceChildren();
      const tl = new TextLayer({ textContentSource: page.streamTextContent(), container: t, viewport: vp });
      await tl.render();
      if (cancelled) return;
      renderedScale = scale;
      textDivs = tl.textDivs;
      app.markScanned(pageNo, !tl.textDivs.some((d) => d.textContent?.trim()));
    })().catch((e) => {
      if (!String(e).includes('Rendering cancelled')) console.warn('page render failed', pageNo, e);
    });
    return () => {
      cancelled = true;
    };
  });

  // free canvas memory when scrolled far away
  $effect(() => {
    if (!visible && canvas && renderedScale) {
      canvas.width = canvas.height = 0;
      renderedScale = 0;
    }
  });

  $effect(() => {
    if (textDivs.length) highlightMentions(textDivs, app.matcher, typeOf);
  });

  const chapterOverlays = $derived(
    app.flatChapters.flatMap(({ chapter: c }) =>
      c.anchors
        .filter((a): a is { kind: 'pdf'; page: number; rects: Rect[] } => a.kind === 'pdf' && a.page === pageNo && a.rects.length > 0)
        .map((a) => ({ c, rects: a.rects, box: unionRect(a.rects) })),
    ),
  );

  const overlays = $derived(
    app.adv.entities.flatMap((e) =>
      e.anchors
        .filter((a): a is { kind: 'pdf'; page: number; rects: Rect[] } => a.kind === 'pdf' && a.page === pageNo && a.rects.length > 0)
        .map((a) => ({ e, rects: a.rects, box: unionRect(a.rects) })),
    ),
  );
</script>

<div
  class="page"
  data-page={pageNo}
  style:width="{width}px"
  style:height="{height}px"
  style:--scale-factor={scale}
  style:--total-scale-factor={scale}
>
  <canvas bind:this={canvas} style:width="{width}px" style:height="{height}px"></canvas>
  <div class="textLayer" bind:this={textDiv}></div>
  {#if ocr && scanned}
    <div class="textLayer ocrLayer" bind:this={ocrDiv}>
      {#each ocr.lines as line, li (li)}{#each line.words as w, wi (wi)}<span
            class="ow"
            style:left="{w.x * 100}%"
            style:top="{w.y * 100}%"
            use:fit={{ w: w.w, h: w.h, width, height }}>{w.t}</span
          >{' '}{/each}<br />{/each}
    </div>
  {/if}
  {#each chapterOverlays as o, i (i)}
    {#each o.rects as r, j (j)}
      <div
        class="cov"
        class:cur={o.c.id === app.adv.session.current}
        style:left="{r.x * 100}%"
        style:top="{r.y * 100}%"
        style:width="{r.w * 100}%"
        style:height="{r.h * 100}%"
      ></div>
    {/each}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="covtag" style:top="{o.box.y * 100}%" title="Chapter (click to make current)" onclick={() => app.setCurrent(o.c.id)}>
      § {o.c.title}
    </div>
  {/each}
  {#if draft}
    <div class="draft" style:left="{draft.x * 100}%" style:top="{draft.y * 100}%" style:width="{draft.w * 100}%" style:height="{draft.h * 100}%"></div>
  {/if}
  {#each overlays as o, i (i)}
    {#each o.rects as r, j (j)}
      <div
        class="ov"
        class:sel={o.e.id === app.selectedEntityId}
        class:hov={o.e.id === app.hover?.entityId}
        style:left="{r.x * 100}%"
        style:top="{r.y * 100}%"
        style:width="{r.w * 100}%"
        style:height="{r.h * 100}%"
      ></div>
    {/each}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="ovtag"
      style:top="{o.box.y * 100}%"
      onmouseenter={(ev) => app.showHover(o.e.id, ev.currentTarget)}
      onmouseleave={() => app.hideHover()}
      onclick={() => app.openEntity(o.e.id)}
    >
      {o.e.name}
    </div>
  {/each}
  {#each preview as r, j (j)}
    <div class="prev" style:left="{r.x * 100}%" style:top="{r.y * 100}%" style:width="{r.w * 100}%" style:height="{r.h * 100}%"></div>
  {/each}
  {#if layout}
    <div class="lay">
      {#each layout.columns as [a, b], i (i)}
        <div class="lcol" style:left="{a * 100}%" style:width="{(b - a) * 100}%"><span>col {i + 1}</span></div>
      {/each}
      {#each layout.lines as l, i (i)}
        <div
          class="lline"
          class:span={l.spanning}
          class:head={l.heading}
          style:left="{l.box.x * 100}%"
          style:top="{l.box.y * 100}%"
          style:width="{l.box.w * 100}%"
          style:height="{l.box.h * 100}%"
          title={`#${i + 1}${l.heading ? ' heading' : ''}${l.spanning ? ' spanning' : ''} · col ${l.col + 1} · zone ${l.zone}`}
        >
          <span class="lno">{i + 1}</span>
        </div>
      {/each}
    </div>
  {/if}
  <div class="pno">{pageNo}</div>
</div>

<style>
  .page {
    position: relative;
    margin: 0 auto 12px;
    background: white;
    box-shadow: 0 2px 10px rgb(0 0 0 / 0.4);
  }
  canvas {
    position: absolute;
    inset: 0;
  }
  .ov {
    position: absolute;
    background: var(--anchor-bg-pdf);
    pointer-events: none;
    mix-blend-mode: multiply;
    z-index: 2;
  }
  .ov.sel {
    background: var(--anchor-sel-bg-pdf);
  }
  .ov.hov {
    background: var(--anchor-hov-bg-pdf);
    outline: 2px solid var(--accent);
    mix-blend-mode: normal;
  }
  .cov {
    position: absolute;
    border: 2px dashed rgb(90 150 255 / 0.7);
    pointer-events: none;
    z-index: 2;
  }
  .cov.cur {
    border-color: rgb(90 150 255);
    background: rgb(90 150 255 / 0.06);
  }
  .covtag {
    position: absolute;
    left: 100%;
    margin-left: 4px;
    max-width: 9rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 0.72rem;
    padding: 1px 5px;
    border-radius: 0 3px 3px 0;
    background: rgb(90 150 255);
    color: #000;
    cursor: pointer;
    z-index: 3;
  }
  .draft {
    position: absolute;
    border: 2px solid var(--accent);
    background: rgb(255 74 61 / 0.12);
    pointer-events: none;
    z-index: 5;
  }
  .ocrLayer {
    z-index: 1;
  }
  .ovtag {
    position: absolute;
    right: 100%;
    margin-right: 4px;
    max-width: 9rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 0.72rem;
    padding: 1px 5px;
    border-radius: 3px 0 0 3px;
    background: var(--accent);
    color: #000;
    cursor: pointer;
    z-index: 3;
  }
  .prev {
    position: absolute;
    outline: 3px solid #1e9bff;
    background: rgb(30 155 255 / 0.15);
    pointer-events: none;
    z-index: 6;
  }
  .lay {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 4;
  }
  .lcol {
    position: absolute;
    top: 0;
    bottom: 0;
    background: rgb(0 200 120 / 0.06);
    border-left: 1px dashed rgb(0 160 100 / 0.8);
    border-right: 1px dashed rgb(0 160 100 / 0.8);
  }
  .lcol span {
    position: absolute;
    top: 2px;
    left: 2px;
    font-size: 0.65rem;
    color: rgb(0 120 80);
  }
  .lline {
    position: absolute;
    outline: 1px solid rgb(0 120 255 / 0.45);
    pointer-events: auto;
  }
  .lline.span {
    outline-color: rgb(200 0 200 / 0.8);
  }
  .lline.head {
    outline: 2px solid rgb(255 140 0);
    background: rgb(255 140 0 / 0.12);
  }
  .lno {
    position: absolute;
    right: 100%;
    top: 0;
    font-size: 0.55rem;
    line-height: 1;
    color: rgb(0 90 200);
    padding-right: 1px;
  }
  .pno {
    position: absolute;
    bottom: -1.1rem;
    right: 0;
    font-size: 0.7rem;
    color: var(--muted);
  }
</style>
