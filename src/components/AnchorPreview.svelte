<script lang="ts">
  import { drawRegion } from '../lib/pdf/pdf';
  import { app } from '../lib/state/app.svelte';
  import type { Anchor, Rect } from '../lib/model/types';

  let {
    anchor,
    maxW = 360,
    maxH = 220,
    highlight = [],
    self,
    showPage = true,
  }: { anchor: Anchor; maxW?: number; maxH?: number; highlight?: Rect[]; self?: string; showPage?: boolean } = $props();
  let canvas = $state<HTMLCanvasElement>();
  let region = $state<Rect | null>(null);

  $effect(() => {
    if (anchor.kind === 'pdf' && app.pdf && canvas) {
      drawRegion(app.pdf, anchor.page, anchor.rects, canvas, maxW, maxH)
        .then((r) => (region = r))
        .catch(() => {});
    }
  });

  const inside = (r: Rect, g: Rect) => r.x >= g.x && r.y >= g.y && r.x + r.w <= g.x + g.w && r.y + r.h <= g.y + g.h;
  /** links (automatic terms) visible inside the crop, positioned in % of the crop */
  const pos = (r: Rect, g: Rect) => ({ l: ((r.x - g.x) / g.w) * 100, t: ((r.y - g.y) / g.h) * 100, w: (r.w / g.w) * 100, h: (r.h / g.h) * 100 });
  const links = $derived.by(() => {
    const g = region;
    if (!g || anchor.kind !== 'pdf') return [];
    return (app.termLinksByPage[anchor.page] ?? []).filter((l) => l.id !== self).flatMap((l) =>
      l.rects.filter((r) => inside(r, g)).map((r) => ({ id: l.id, def: l.def, ...pos(r, g) })),
    );
  });
  const marks = $derived(region ? highlight.filter((r) => inside(r, region!)).map((r) => pos(r, region!)) : []);

  const excerpt = $derived.by(() => {
    if (anchor.kind !== 'text') return '';
    const t = app.adv.source.text ?? '';
    return t.slice(anchor.start, Math.min(anchor.end, anchor.start + 600));
  });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="anchor" title="Show in source" onclick={() => app.goTo(anchor)}>
  {#if anchor.kind === 'pdf'}
    {#if app.pdf}
      <span class="crop">
        <canvas bind:this={canvas}></canvas>
        {#each marks as m, i (i)}
          <span class="mark" style:left="{m.l}%" style:top="{m.t}%" style:width="{m.w}%" style:height="{m.h}%"></span>
        {/each}
        {#each links as l, i (i)}
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <span
            class="tlink"
            class:def={l.def}
            role="link"
            tabindex="-1"
            style:left="{l.l}%"
            style:top="{l.t}%"
            style:width="{l.w}%"
            style:height="{l.h}%"
            onmouseenter={(ev) => app.showTermHover(l.id, ev.currentTarget)}
            onmouseleave={() => app.hideHover()}
            onclick={(ev) => {
              ev.stopPropagation();
              app.goToTerm(l.id);
            }}
          ></span>
        {/each}
      </span>
    {/if}
    {#if showPage}<span class="where">p. {anchor.page}</span>{/if}
  {:else}
    <blockquote>{excerpt}{anchor.end - anchor.start > 600 ? '…' : ''}</blockquote>
  {/if}
</div>

<style>
  .anchor {
    cursor: pointer;
    position: relative;
    display: inline-block;
    max-width: 100%;
  }
  .crop {
    position: relative;
    display: inline-block;
    max-width: 100%;
    vertical-align: top;
  }
  .mark {
    position: absolute;
    outline: 2px solid var(--warn);
    border-radius: 2px;
    pointer-events: none;
  }
  canvas {
    display: block;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: white;
    max-width: 100%;
    height: auto !important;
  }
  .where {
    font-size: 0.75em;
    color: var(--muted);
  }
  blockquote {
    margin: 0;
    padding: 0.3em 0.6em;
    border-left: 3px solid var(--accent);
    color: var(--muted);
    white-space: pre-wrap;
    max-height: 10em;
    overflow: hidden;
  }
</style>
