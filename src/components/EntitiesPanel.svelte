<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import { ENTITY_TYPES } from '../lib/model/types';
  import { inPlay } from '../lib/model/conditions';
  import EntityEditor from './EntityEditor.svelte';
  import EntityCard from './EntityCard.svelte';
  import EntityBadge from './EntityBadge.svelte';

  let q = $state('');
  let type = $state<string>('');
  let onlyInPlay = $state(false);

  const list = $derived(
    app.adv.entities
      .filter((e) => !type || e.type === type)
      .filter((e) => !onlyInPlay || inPlay(e, app.adv))
      .filter((e) => {
        const s = q.trim().toLowerCase();
        return !s || e.name.toLowerCase().includes(s);
      }),
  );

  // ---- reordering (edit mode): drag a row by its handle above or below another
  let armed = $state<string | null>(null);
  let dragId = $state<string | null>(null);
  let over = $state<{ id: string; where: 'before' | 'after' } | null>(null);
  const placeAt = (ev: DragEvent) => {
    const b = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    return ev.clientY - b.top < b.height / 2 ? 'before' : 'after';
  };
  function ondragstart(ev: DragEvent, id: string) {
    dragId = id;
    ev.dataTransfer?.setData('text/plain', id);
    if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
  }
  function ondragover(ev: DragEvent, id: string) {
    if (!dragId || dragId === id) return;
    ev.preventDefault();
    over = { id, where: placeAt(ev) };
  }
  function ondrop(ev: DragEvent, id: string) {
    ev.preventDefault();
    if (dragId && dragId !== id) app.moveEntity(dragId, id, placeAt(ev));
    ondragend();
  }
  function ondragend() {
    armed = dragId = null;
    over = null;
  }
  const selected = $derived(app.entity(app.selectedEntityId));

  function create() {
    const name = q.trim() || 'New entity';
    const e = app.addEntity({ name, type: (type || 'character') as never });
    app.selectedEntityId = e.id;
    q = '';
  }
</script>

{#if selected}
  <div class="back">
    <button onclick={() => (app.selectedEntityId = null)}>← All entities</button>
  </div>
  {#if app.editing}
    {#key selected.id}<EntityEditor entity={selected} />{/key}
  {:else}
    <EntityCard entity={selected} />
  {/if}
{:else}
  <div class="filters">
    <input
      type="search"
      placeholder={app.editing ? 'Search or name a new entity…' : 'Search…'}
      bind:value={q}
      onkeydown={(e) => app.editing && e.key === 'Enter' && !list.length && create()}
    />
    <div class="opts">
      <select bind:value={type}>
        <option value="">all types</option>
        {#each ENTITY_TYPES as t (t)}<option value={t}>{t}</option>{/each}
      </select>
      <label><input type="checkbox" bind:checked={onlyInPlay} /> in play</label>
      {#if app.editing}
        <button onclick={create} title="Create entity">＋</button>
        <button
          onclick={() => confirm('Sort all entities by name? (This replaces the order you arranged.)') && app.sortEntitiesByName()}
          title="Sort all entities by name">A–Z</button
        >
      {/if}
    </div>
  </div>
  <ul>
    {#each list as e (e.id)}
      <li
        class:dragging={dragId === e.id}
        class:drop-before={over?.id === e.id && over.where === 'before'}
        class:drop-after={over?.id === e.id && over.where === 'after'}
        draggable={app.editing && armed === e.id}
        ondragstart={(ev) => ondragstart(ev, e.id)}
        ondragover={(ev) => ondragover(ev, e.id)}
        ondragleave={() => over?.id === e.id && (over = null)}
        ondrop={(ev) => ondrop(ev, e.id)}
        {ondragend}
      >
        {#if app.editing}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <span class="handle" title="Drag to reorder" onpointerdown={() => (armed = e.id)} onpointerup={() => (armed = null)}>⠿</span>
        {/if}
        <button onclick={() => (app.closeHovers(), (app.selectedEntityId = e.id))}>
          <EntityBadge entity={e} />
          <span class="nm">{e.name}</span>
          {#if e.pinned}<span>📌</span>{/if}
          {#if e.anchors.length}<span class="boxn" title="Boxes">{e.anchors.length}▭</span>{/if}
          <span class="chs">{e.chapters.map((c) => app.chapterById.get(c)?.title ?? c).join(', ')}</span>
        </button>
        <!-- only this icon opens the hover card, so moving down the list doesn't open cards on the way -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <span
          class="peek"
          title="Point here to preview"
          onmouseenter={(ev) => app.showHover(e.id, ev.currentTarget)}
          onmouseleave={() => app.hideHover()}>👁</span
        >
      </li>
    {:else}
      <li class="hint">
        {#if app.editing}No entities. Draw a box on the PDF to create one, or type a name above and press ＋.
        {:else}No entities{q || type || onlyInPlay ? ' match' : ''}.{/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  .filters {
    display: flex;
    gap: 0.3rem;
    align-items: center;
    margin-bottom: 0.4rem;
    flex-wrap: wrap;
  }
  /* wide enough for the whole placeholder; the other controls wrap below it when the pane is narrow */
  .filters input[type='search'] {
    flex: 1;
    min-width: 15rem;
  }
  /* the controls after the search field wrap as one group */
  .opts {
    display: flex;
    gap: 0.3rem;
    align-items: center;
    flex: none;
  }
  .filters label {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.85rem;
    white-space: nowrap;
  }
  .filters label input {
    margin: 0;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  li {
    display: flex;
    align-items: center;
    border-top: 2px solid transparent;
    border-bottom: 2px solid transparent;
  }
  li.dragging {
    opacity: 0.4;
  }
  li.drop-before {
    border-top-color: var(--accent);
  }
  li.drop-after {
    border-bottom-color: var(--accent);
  }
  .peek {
    flex: none;
    padding: 0.2rem 0.45rem;
    cursor: help;
    font-size: 0.85em;
  }
  .handle {
    cursor: grab;
    padding: 0 0.3rem;
    user-select: none;
  }
  li button {
    flex: 1;
    min-width: 0;
    width: 100%;
    display: flex;
    gap: 0.4rem;
    align-items: center;
    text-align: left;
    background: none;
    border: none;
    border-bottom: 1px solid var(--line);
    border-radius: 0;
    padding: 0.35rem 0.2rem;
  }
  li button:hover {
    background: var(--hover);
  }
  .boxn {
    font-size: 0.75rem;
  }
  .nm {
    font-weight: 600;
  }
  .chs {
    flex: 1;
    text-align: right;
    font-size: 0.75rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .hint {
    padding: 0.5rem 0;
  }
  .back {
    margin-bottom: 0.5rem;
  }
</style>
