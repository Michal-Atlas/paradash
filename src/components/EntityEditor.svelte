<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import { CLEARANCES, ENTITY_TYPES, type Entity } from '../lib/model/types';
  import EntityBoxes from './EntityBoxes.svelte';
  import { layout } from '../lib/state/layout.svelte';

  let { entity: e }: { entity: Entity } = $props();

  const toggle = (list: string[], id: string) => {
    const i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1);
    else list.push(id);
  };

</script>

<div class="editor">
  <div class="row">
    <input class="name" bind:value={e.name} placeholder="Name" />
    <select bind:value={e.type}>
      {#each ENTITY_TYPES as t (t)}<option value={t}>{t}</option>{/each}
    </select>
    <select bind:value={e.clearance} title="Clearance">
      <option value={undefined}>—</option>
      {#each CLEARANCES as c (c)}<option value={c}>{c}</option>{/each}
    </select>
    <label class="pin"><input type="checkbox" bind:checked={e.pinned} /> pinned</label>
  </div>

  <fieldset>
    <legend>In play during</legend>
    {#if !app.flatChapters.length}<span class="hint">No chapters defined.</span>{/if}
    <div class="chapters">
      {#each app.flatChapters as f (f.chapter.id)}
        {@const via = f.path.find((p) => e.chapters.includes(p))}
        <label
          style:padding-left="{f.depth}rem"
          class:inherited={via}
          title={via ? `Included with “${app.chapterById.get(via)?.title ?? via}”` : undefined}
        >
          <input
            type="checkbox"
            checked={!!via || e.chapters.includes(f.chapter.id)}
            disabled={!!via}
            onchange={() => toggle(e.chapters, f.chapter.id)}
          />
          {f.chapter.title}
        </label>
      {/each}
    </div>
  </fieldset>

  <fieldset>
    <legend>
      Boxes <span class="hint">(shown one after another)</span>
      {#if app.boxTargetId !== e.id}
        <button class="small" onclick={() => (app.boxTargetId = e.id)} title="Shift+drag on the PDF adds boxes to this entity">Shift+drag adds here</button>
      {:else}
        <span class="hint">· Shift+drag on the PDF adds here</span>
      {/if}
      <span class="seg" role="group" aria-label="Box size"><button title="Smaller boxes" onclick={() => layout.zoomBoxes(1 / 1.2)}>A−</button>
      <button title="Larger boxes" onclick={() => layout.zoomBoxes(1.2)}>A+</button></span>
    </legend>
    <EntityBoxes anchors={e.anchors} edit />
  </fieldset>

  <div class="row end">
    <span class="hint">id: {e.id}</span>
    <button class="danger" onclick={() => confirm(`Delete “${e.name}”?`) && app.deleteEntity(e.id)}>Delete entity</button>
  </div>
</div>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }
  .row {
    display: flex;
    gap: 0.35rem;
    align-items: center;
    flex-wrap: wrap;
  }
  .row.end {
    justify-content: space-between;
  }
  .name {
    flex: 1;
    font-size: 1.1rem;
    font-weight: 600;
    min-width: 10rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: 0.85rem;
  }
  label.pin,
  .chapters label {
    flex-direction: row;
    align-items: center;
    gap: 0.3rem;
  }
  fieldset {
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 0.4rem 0.6rem;
  }
  legend {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.4rem;
    padding: 0 0.3rem;
    font-size: 0.85rem;
  }
  label.inherited {
    font-style: italic;
  }
  .chapters {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }
  .small {
    font-size: 0.8rem;
    padding: 0.1rem 0.45rem;
  }
  .hint {
    font-size: 0.8rem;
  }
</style>
