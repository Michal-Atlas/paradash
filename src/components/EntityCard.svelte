<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import type { Entity } from '../lib/model/types';
  import EntityBadge from './EntityBadge.svelte';
  import EntityBoxes from './EntityBoxes.svelte';

  let { entity: e }: { entity: Entity } = $props();
  let open = $state(true);
</script>

<article class="card t-{e.type}" class:sel={app.selectedEntityId === e.id}>
  <header>
    <button class="icon fold" title={open ? 'Collapse' : 'Expand'} onclick={() => (open = !open)}>{open ? '▾' : '▸'}</button>
    <EntityBadge entity={e} />
    <button class="name" onclick={() => (open = !open)}>{e.name}</button>
    {#if e.anchors.length > 1}<span class="n" title="Boxes">{e.anchors.length}▭</span>{/if}
    {#if app.editing}
      <button class="icon" title={e.pinned ? 'Unpin' : 'Pin (always show)'} class:on={e.pinned} onclick={() => (e.pinned = !e.pinned)}>📌</button>
    {:else if e.pinned}
      <span title="Pinned: always shown">📌</span>
    {/if}
    {#if e.anchors[0]}<button class="icon" title="Show in the PDF" onclick={() => app.goTo(e.anchors[0])}>⤴</button>{/if}
    {#if app.editing}<button class="icon" title="Edit" onclick={() => app.openEntity(e.id)}>✎</button>{/if}
  </header>
  {#if open}<EntityBoxes anchors={e.anchors} />{/if}
</article>

<style>
  .card {
    background: var(--panel);
    border: 1px solid var(--line);
    border-left: 4px solid var(--type-color, var(--line));
    border-radius: 6px;
    padding: 0.3rem 0.4rem;
    margin: 0.4rem 0;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }
  .card.sel {
    outline: 1px solid var(--accent);
  }
  header {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
  .name {
    flex: 1;
    text-align: left;
    font-weight: 600;
    background: none;
    border: none;
    padding: 0;
    color: var(--fg);
  }
  .n {
    font-size: 0.75rem;
    color: var(--muted);
  }
</style>
