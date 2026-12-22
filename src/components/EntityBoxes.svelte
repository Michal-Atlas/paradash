<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import type { Anchor } from '../lib/model/types';
  import AnchorPreview from './AnchorPreview.svelte';
  import { BOX_PAD, rotatedSize, unionRect } from '../lib/pdf/pdf';
  import { layout } from '../lib/state/layout.svelte';

  /** Source boxes (of an entity or a chapter) laid out one after another, in their saved order. */
  let {
    anchors,
    edit = false,
    overlay = false,
    maxW = 1200,
    hint = true,
  }: {
    anchors: Anchor[];
    edit?: boolean;
    /** show the edit tools only while hovering a box, over its corner (instead of a row above it) */
    overlay?: boolean;
    maxW?: number;
    hint?: boolean;
  } = $props();

  /** rough page height / width, to size boxes turned sideways before the page is measured */
  const ASPECT = 1.3;

  let width = $state(0);
  /** One scale for all boxes, so text is the same size in each: the widest box fills the width,
   *  up to the chosen text size (wide panes then lay the boxes side by side). */
  const pageW = $derived.by(() => {
    const widest = Math.max(
      0.05,
      ...anchors.map((a) => {
        if (a.kind !== 'pdf' || !a.rects.length) return 0;
        const u = unionRect(a.rects);
        return Math.min(1, rotatedSize(u.w + 2 * BOX_PAD, (u.h + 2 * BOX_PAD) * ASPECT, a.rotate ?? 0)[0]);
      }),
    );
    return Math.min(Math.min(Math.max(width, 120), maxW) / widest, layout.boxPageW);
  });

  function move(i: number, d: number) {
    const j = i + d;
    if (j < 0 || j >= anchors.length) return;
    const [a] = anchors.splice(i, 1);
    anchors.splice(j, 0, a);
  }

  /** turn a box by `d` degrees (kept within -180..180) */
  function turn(a: Anchor, d: number) {
    if (a.kind !== 'pdf') return;
    setRotation(a, (a.rotate ?? 0) + d);
  }
  function setRotation(a: Anchor, deg: number) {
    if (a.kind !== 'pdf' || !Number.isFinite(deg)) return;
    let r = Math.round(deg * 10) / 10;
    r = ((((r + 180) % 360) + 360) % 360) - 180;
    if (r) a.rotate = r;
    else delete a.rotate;
  }
</script>

{#if anchors.length}
  <div class="boxes" bind:clientWidth={width}>
    {#each anchors as a, i (a)}
      <div class="box" class:bar={edit && !overlay}>
        {#if edit}
          <div class="tools" class:overlay>
            <span class="where">{i + 1}{#if a.kind === 'pdf'} · p. {a.page}{/if}</span>
            <button class="icon" title="Move up" disabled={i === 0} onclick={() => move(i, -1)}>↑</button>
            <button class="icon" title="Move down" disabled={i === anchors.length - 1} onclick={() => move(i, 1)}>↓</button>
            {#if a.kind === 'pdf'}
              <span class="sep"></span>
              <button class="icon" title="Turn left 90°" onclick={() => turn(a, -90)}>⟲</button>
              <button class="icon" title="Turn right 90°" onclick={() => turn(a, 90)}>⟳</button>
              <span class="degw"><input
                class="deg"
                type="number"
                step="0.5"
                title="Rotation in degrees (clockwise); small values straighten tilted text"
                value={a.rotate ?? 0}
                onchange={(ev) => setRotation(a, ev.currentTarget.valueAsNumber)}
              />°</span>
              <span class="sep"></span>
            {/if}
            <button class="icon danger" title="Remove this box" onclick={() => anchors.splice(i, 1)}>✕</button>
          </div>
        {/if}
        {#if width}<AnchorPreview anchor={a} {pageW} showPage={false} group={anchors} />{/if}
      </div>
    {/each}
  </div>
{:else if edit && hint}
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
  .box.bar {
    flex-basis: 100%;
  }
  .tools {
    display: flex;
    flex-wrap: wrap;
    width: fit-content;
    margin-top: 0.3rem;
    gap: 2px;
    align-items: center;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 0 2px;
  }
  .tools.overlay {
    position: absolute;
    top: 2px;
    right: 2px;
    margin: 0;
    z-index: 1;
    opacity: 0;
    transition: opacity 0.15s;
  }
  .box:hover .tools.overlay,
  .tools.overlay:focus-within {
    opacity: 0.9;
  }
  .sep {
    width: 1px;
    align-self: stretch;
    background: var(--line);
    margin: 2px;
  }
  .degw {
    white-space: nowrap;
    font-size: 0.75rem;
  }
  .deg {
    width: 3.6em;
    font-size: 0.75rem;
    padding: 0 0.2rem;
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
