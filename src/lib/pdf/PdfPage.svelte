<script lang="ts">
  import type { PDFDocumentProxy } from 'pdfjs-dist';
  import { app } from '../state/app.svelte';
  import { stackLabels, unionRect } from './pdf';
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

  let canvas = $state<HTMLCanvasElement>();
  let renderedScale = 0;

  $effect(() => {
    if (!visible || !canvas) return;
    if (renderedScale === scale) return;
    let cancelled = false;
    const c = canvas;
    (async () => {
      const page = await doc.getPage(pageNo);
      const vp = page.getViewport({ scale });
      const dpr = window.devicePixelRatio || 1;
      c.width = Math.floor(vp.width * dpr);
      c.height = Math.floor(vp.height * dpr);
      const task = page.render({ canvas: c, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      await task.promise;
      if (!cancelled) renderedScale = scale;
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

  const chapterOverlays = $derived(
    app.flatChapters.flatMap(({ chapter: c }) =>
      c.anchors
        .filter((a) => a.page === pageNo && a.rects.length > 0)
        .map((a) => ({ c, rects: a.rects, box: unionRect(a.rects) })),
    ),
  );

  const overlays = $derived(
    app.adv.entities.flatMap((e) =>
      e.anchors
        .filter((a) => a.page === pageNo && a.rects.length > 0)
        .map((a) => ({ e, rects: a.rects, box: unionRect(a.rects), n: e.anchors.indexOf(a) + 1, of: e.anchors.length })),
    ),
  );
  /** height of one label beside the page, in px (fixed in the CSS below), plus a small gap */
  const LABEL_STEP = 18;
  const tagTops = $derived(stackLabels(overlays.map((o) => o.box.y), LABEL_STEP / height));
  const chapterTagTops = $derived(stackLabels(chapterOverlays.map((o) => o.box.y), LABEL_STEP / height));
</script>

<div
  class="page"
  data-page={pageNo}
  style:width="{width}px"
  style:height="{height}px"
>
  <canvas bind:this={canvas} style:width="{width}px" style:height="{height}px"></canvas>
  {#each chapterOverlays as o, i (i)}
    {#each o.rects as r, j (j)}
      <!-- on a phone the tags are hidden and the boxes themselves are tapped -->
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="cov"
        onclick={() => app.setCurrent(o.c.id)}
        class:cur={o.c.id === app.adv.session.current}
        style:left="{r.x * 100}%"
        style:top="{r.y * 100}%"
        style:width="{r.w * 100}%"
        style:height="{r.h * 100}%"
      ></div>
    {/each}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="covtag" style:top="{chapterTagTops[i] * 100}%" title="Chapter (click to make current)" onclick={() => app.setCurrent(o.c.id)}>
      § {o.c.title}
    </div>
  {/each}
  {#if draft}
    <div class="draft" style:left="{draft.x * 100}%" style:top="{draft.y * 100}%" style:width="{draft.w * 100}%" style:height="{draft.h * 100}%"></div>
  {/if}
  {#each overlays as o, i (i)}
    {#each o.rects as r, j (j)}
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="ov"
        onclick={() => app.openEntity(o.e.id)}
        class:sel={o.e.id === app.selectedEntityId}
        class:hov={o.e.id === app.hoverEntityId}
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
      style:top="{tagTops[i] * 100}%"
      onmouseenter={(ev) => app.showHover(o.e.id, ev.currentTarget)}
      onmouseleave={() => app.hideHover()}
      onclick={() => app.openEntity(o.e.id)}
    >
      {o.e.name}{#if o.of > 1}<span class="nth">{' '}{o.n}/{o.of}</span>{/if}
    </div>
  {/each}
  <div class="pno">{pageNo}</div>
</div>

<style>
  .page {
    position: relative;
    margin: 0 auto 12px;
    background: white;
    box-shadow: var(--shadow);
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
  /* multiplied like the other overlays, so the PDF's text under it stays black instead of washing out */
  .ov.hov {
    background: var(--anchor-hov-bg-pdf);
    outline: 2px solid var(--accent);
  }
  .cov {
    position: absolute;
    border: 1px dashed var(--chapter);
    pointer-events: none;
    z-index: 2;
  }
  .cov.cur {
    border-style: solid;
    background: color-mix(in srgb, var(--chapter) 6%, transparent);
  }
  .covtag,
  .ovtag {
    height: 16px;
    line-height: 14px;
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
    background: var(--chapter);
    color: var(--bg);
    cursor: pointer;
    z-index: 3;
  }
  .draft {
    position: absolute;
    border: 2px solid var(--accent);
    background: var(--accent-dim);
    pointer-events: none;
    z-index: 5;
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
    color: var(--on-accent);
    cursor: pointer;
    z-index: 3;
  }
  .nth {
    font-size: 0.9em;
  }
  /* in the margin beside the page's bottom corner, not in the narrow gap to the next page */
  .pno {
    position: absolute;
    bottom: 0;
    left: 100%;
    margin-left: 6px;
    font-family: var(--mono);
    font-size: 0.75rem;
  }
</style>
