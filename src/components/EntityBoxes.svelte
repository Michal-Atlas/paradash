<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import type { Entity } from '../lib/model/types';
  import AnchorPreview from './AnchorPreview.svelte';
  import { BOX_PAD, unionRect } from '../lib/pdf/pdf';
  import { layout } from '../lib/state/layout.svelte';

  /** An entity's source boxes laid out one after another, in their saved order. */
  let { entity: e, edit = false, maxW = 1200 }: { entity: Entity; edit?: boolean; maxW?: number } = $props();

  let width = $state(0);
  /** One scale for all boxes, so text is the same size in each: the widest box fills the width,
   *  up to the chosen text size (wide panes then lay the boxes side by side). */
  const pageW = $derived.by(() => {
    const widest = Math.max(
      0.05,
      ...e.anchors.map((a) => (a.kind === 'pdf' && a.rects.length ? Math.min(1, unionRect(a.rects).w + 2 * BOX_PAD) : 0)),
    );
    return Math.min(Math.min(Math.max(width, 120), maxW) / widest, layout.boxPageW);
  });

  function move(i: number, d: number) {
    const j = i + d;
    if (j < 0 || j >= e.anchors.length) return;
    const [a] = e.anchors.splice(i, 1);
    e.anchors.splice(j, 0, a);
  }
</script>

{#if e.anchors.length}
  <div class="boxes" bind:clientWidth={width}>
    {#each e.anchors as a, i (a)}
      <div class="box">
        {#if width}<AnchorPreview anchor={a} {pageW} showPage={false} />{/if}
        {#if edit}
          <div class="tools">
            <span class="where">{i + 1}{#if a.kind === 'pdf'} · p. {a.page}{/if}</span>
            <button class="icon" title="Move up" disabled={i === 0} onclick={() => move(i, -1)}>↑</button>
            <button class="icon" title="Move down" disabled={i === e.anchors.length - 1} onclick={() => move(i, 1)}>↓</button>
            <button class="icon danger" title="Remove this box" onclick={() => e.anchors.splice(i, 1)}>✕</button>
          </div>
        {/if}
      </div>
    {/each}
  </div>
{:else if edit}
  <p class="hint">
    No boxes yet. Draw a box on the PDF and choose <b>Add to entity…</b>, or hold <b>Shift</b> while drawing to add it straight to
    <b>{app.entity(app.boxTargetId)?.name ?? 'the last entity you added a box to'}</b>.
  </p>
{/if}

<style>
  .boxes {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 2px;
  }
  .box {
    position: relative;
    max-width: 100%;
  }
  .box :global(.anchor) {
    display: block;
  }
  .box :global(canvas) {
    border-radius: 0;
  }
  .tools {
    position: absolute;
    top: 2px;
    right: 2px;
    display: flex;
    gap: 2px;
    align-items: center;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 0 2px;
    opacity: 0;
    transition: opacity 0.15s;
  }
  .box:hover .tools,
  .tools:focus-within {
    opacity: 0.9;
  }
  .where {
    font-size: 0.72rem;
    color: var(--muted);
    padding: 0 0.2rem;
  }
  .hint {
    color: var(--muted);
    font-size: 0.85rem;
  }
</style>
