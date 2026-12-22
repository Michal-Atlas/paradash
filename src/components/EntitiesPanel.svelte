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
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
  );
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
    <select bind:value={type}>
      <option value="">all types</option>
      {#each ENTITY_TYPES as t (t)}<option value={t}>{t}</option>{/each}
    </select>
    <label><input type="checkbox" bind:checked={onlyInPlay} /> in play</label>
    {#if app.editing}<button onclick={create} title="Create entity">＋</button>{/if}
  </div>
  <ul>
    {#each list as e (e.id)}
      <li>
        <button onclick={() => (app.selectedEntityId = e.id)} onmouseenter={(ev) => app.showHover(e.id, ev.currentTarget)} onmouseleave={() => app.hideHover()}>
          <EntityBadge entity={e} />
          <span class="nm">{e.name}</span>
          {#if e.pinned}<span>📌</span>{/if}
          {#if e.anchors.length}<span class="boxn" title="Boxes">{e.anchors.length}▭</span>{/if}
          <span class="chs">{e.chapters.map((c) => app.chapterById.get(c)?.title ?? c).join(', ')}</span>
        </button>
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
  .filters input[type='search'] {
    flex: 1;
    min-width: 10rem;
  }
  .filters label {
    font-size: 0.8rem;
    white-space: nowrap;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  li button {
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
    color: var(--muted);
  }
  .nm {
    font-weight: 600;
  }
  .chs {
    flex: 1;
    text-align: right;
    color: var(--muted);
    font-size: 0.75rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .hint {
    color: var(--muted);
    padding: 0.5rem 0;
  }
  .back {
    margin-bottom: 0.5rem;
  }
</style>
