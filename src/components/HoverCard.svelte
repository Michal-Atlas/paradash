<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import EntityBadge from './EntityBadge.svelte';
  import EntityBoxes from './EntityBoxes.svelte';
  import type { HoverState } from '../lib/state/app.svelte';

  let { h, level }: { h: HoverState; level: number } = $props();
  const e = $derived(app.entity(h.item.id));
  let card = $state<HTMLDivElement>();
  let pos = $state({ left: -9999, top: 0 });

  $effect(() => {
    if (!card) return;
    const W = window.innerWidth, H = window.innerHeight;
    const cw = card.offsetWidth, ch = card.offsetHeight;
    let top = h.rect.bottom + 6;
    if (top + ch > H - 8) top = Math.max(8, h.rect.top - ch - 6);
    const left = Math.min(Math.max(8, h.rect.left), W - cw - 8);
    pos = { left, top };
  });
</script>

{#if e}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="hovercard"
    data-hover-level={level}
    style:z-index={1000 + level}
    bind:this={card}
    style:left="{pos.left}px"
    style:top="{pos.top}px"
    onmouseenter={() => app.keepHover()}
    onmouseleave={() => app.hideHover()}
  >
    <header>
      <EntityBadge entity={e} />
      <strong>{e.name}</strong>
      <span class="spacer"></span>
      {#if app.editing}
        <button class="icon" title={e.pinned ? 'Unpin' : 'Pin'} onclick={() => (e.pinned = !e.pinned)}>{e.pinned ? '📌' : '📍'}</button>
        <button class="icon" title="Edit" onclick={() => app.openEntity(e.id)}>✎</button>
      {:else}
        {#if e.pinned}<span title="Pinned">📌</span>{/if}
        <button class="icon" title="Open" onclick={() => app.openEntity(e.id)}>↗</button>
      {/if}
    </header>
    <EntityBoxes anchors={e.anchors} />
    {#if !e.anchors.length}<p class="muted">No boxes yet.</p>{/if}
    {#if e.chapters.length}
      <footer>{e.chapters.map((c) => app.chapterById.get(c)?.title ?? c).join(' · ')}</footer>
    {/if}
  </div>
{/if}

<style>
  .hovercard {
    position: fixed;
    width: min(480px, 90vw);
    max-height: 80vh;
    overflow: auto;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
    box-shadow: 0 8px 30px rgb(0 0 0 / 0.45);
    padding: 0.5rem 0.6rem;
    font-size: 0.9rem;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
  header {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .spacer {
    flex: 1;
  }
  footer,
  .muted {
    color: var(--muted);
    font-size: 0.8em;
    margin: 0;
  }
</style>
