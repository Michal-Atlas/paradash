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
  }: { doc: PDFDocumentProxy; pageNo: number; scale: number; width: number; height: number; visible: boolean } =
    $props();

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
    if (textDivs.length) highlightMentions(textDivs, app.matcher);
  });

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
  {#each overlays as o, i (i)}
    {#each o.rects as r, j (j)}
      <div
        class="ov"
        class:sel={o.e.id === app.selectedEntityId}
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
  .pno {
    position: absolute;
    bottom: -1.1rem;
    right: 0;
    font-size: 0.7rem;
    color: var(--muted);
  }
</style>
