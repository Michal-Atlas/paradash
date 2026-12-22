<script lang="ts">
  import { drawRegion } from '../lib/pdf/pdf';
  import { app } from '../lib/state/app.svelte';
  import type { Anchor } from '../lib/model/types';

  let {
    anchor,
    maxW = 360,
    maxH = 220,
    pageW,
    showPage = true,
  }: { anchor: Anchor; maxW?: number; maxH?: number; pageW?: number; showPage?: boolean } = $props();
  let canvas = $state<HTMLCanvasElement>();

  $effect(() => {
    if (anchor.kind === 'pdf' && app.pdf && canvas) drawRegion(app.pdf, anchor.page, anchor.rects, canvas, maxW, maxH, pageW, anchor.rotate ?? 0).catch(() => {});
  });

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
    {#if app.pdf}<canvas bind:this={canvas}></canvas>{/if}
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
