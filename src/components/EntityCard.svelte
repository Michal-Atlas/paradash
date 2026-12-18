<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import type { Entity } from '../lib/model/types';
  import LinkedText from './LinkedText.svelte';
  import EntityBadge from './EntityBadge.svelte';
  import AnchorPreview from './AnchorPreview.svelte';

  let { entity: e }: { entity: Entity } = $props();
  let expanded = $state(false);
  let editingNotes = $state(false);
  const variants = $derived(app.activeVariants(e));
  const long = $derived(e.description.length > 280);
</script>

<article class="card t-{e.type}" class:sel={app.selectedEntityId === e.id}>
  <header>
    <EntityBadge entity={e} />
    <button class="name" onclick={() => (expanded = !expanded)} title="Expand">{e.name}</button>
    <button class="icon" title={e.pinned ? 'Unpin' : 'Pin (always show)'} class:on={e.pinned} onclick={() => (e.pinned = !e.pinned)}>📌</button>
    <button class="icon" title="Notes" onclick={() => (editingNotes = !editingNotes)}>🗒</button>
    {#if e.anchors[0]}<button class="icon" title="Show in source" onclick={() => app.goTo(e.anchors[0])}>⤴</button>{/if}
    <button class="icon" title="Edit" onclick={() => app.openEntity(e.id)}>✎</button>
  </header>
  {#each variants as v, i (i)}
    <p class="variant"><LinkedText text={v.text} self={e.id} /></p>
  {/each}
  {#if e.description}
    <p class="desc" class:clamp={long && !expanded}><LinkedText text={e.description} self={e.id} /></p>
    {#if long}<button class="more" onclick={() => (expanded = !expanded)}>{expanded ? 'less' : 'more'}</button>{/if}
  {/if}
  {#if editingNotes}
    <!-- svelte-ignore a11y_autofocus -->
    <textarea bind:value={e.notes} rows="3" placeholder="GM notes (shown whenever this is in play)" autofocus onblur={() => (editingNotes = false)}></textarea>
  {:else if e.notes}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <p class="notes" ondblclick={() => (editingNotes = true)}><LinkedText text={e.notes} self={e.id} /></p>
  {/if}
  {#if expanded && e.anchors.length}
    <div class="anchors">
      {#each e.anchors as a, i (i)}<AnchorPreview anchor={a} maxW={420} />{/each}
    </div>
  {/if}
</article>

<style>
  .card {
    background: var(--panel);
    border: 1px solid var(--line);
    border-left: 4px solid var(--type-color, var(--line));
    border-radius: 6px;
    padding: 0.4rem 0.6rem;
    margin: 0.4rem 0;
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
  p {
    margin: 0.35em 0;
    font-size: 0.92rem;
  }
  .clamp {
    display: -webkit-box;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .more {
    font-size: 0.75rem;
    background: none;
    border: none;
    color: var(--accent);
    padding: 0;
  }
  .variant {
    border-left: 3px solid var(--warn);
    background: var(--warn-bg);
    padding: 0.25em 0.5em;
    border-radius: 0 4px 4px 0;
  }
  .notes {
    background: var(--note-bg);
    padding: 0.25em 0.5em;
    border-radius: 4px;
  }
  textarea {
    width: 100%;
  }
  .anchors {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
</style>
