<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import { chapterScope, findChapter, flattenChapters } from '../lib/model/conditions';
  import type { Choice } from '../lib/model/types';

  const scope = $derived.by(() => {
    const cur = app.adv.session.current;
    const s = chapterScope(app.adv.chapters, cur);
    const ch = cur ? findChapter(app.adv.chapters, cur) : undefined;
    if (ch) for (const f of flattenChapters(ch.children)) s.add(f.chapter.id);
    return s;
  });
  const here = $derived(app.adv.choices.filter((c) => scope.has(c.chapter)));
  const elsewhere = $derived(app.adv.choices.filter((c) => c.chapter && !scope.has(c.chapter)));
  const unassigned = $derived(app.adv.choices.filter((c) => !c.chapter));

  /** entities whose text changes depending on this choice */
  const affects = (c: Choice) => app.adv.entities.filter((e) => e.variants.some((v) => v.choice === c.id));
</script>

{#snippet choiceRow(c: Choice)}
  {@const rec = app.adv.session.records[c.id]}
  <div class="choice" class:done={rec !== undefined}>
    <div class="label">{c.label}</div>
    <div class="opts">
      {#each c.options as o (o.id)}
        <button class:on={rec === o.id} onclick={() => app.record(c.id, rec === o.id ? undefined : o.id)}>{o.label}</button>
      {/each}
    </div>
    {#if affects(c).length}
      <div class="affects">affects: {affects(c).map((e) => e.name).join(', ')}</div>
    {/if}
  </div>
{/snippet}

<section>
  <h3>Player choices</h3>
  {#if !app.adv.session.current}
    <p class="hint">Pick a chapter to see its choices.</p>
  {:else if !here.length}
    <p class="hint">No choices in this chapter.</p>
  {/if}
  {#each here as c (c.id)}{@render choiceRow(c)}{/each}
  {#each unassigned as c (c.id)}{@render choiceRow(c)}{/each}
  {#if elsewhere.length}
    <details>
      <summary>Other chapters' choices ({elsewhere.filter((c) => app.adv.session.records[c.id] !== undefined).length}/{elsewhere.length} recorded)</summary>
      {#each elsewhere as c (c.id)}{@render choiceRow(c)}{/each}
    </details>
  {/if}
</section>

<style>
  .choice {
    border: 1px dashed var(--warn);
    border-radius: 6px;
    padding: 0.4rem 0.5rem;
    margin: 0.35rem 0;
  }
  .choice.done {
    border-style: solid;
    border-color: var(--line);
  }
  .opts {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    margin-top: 0.3rem;
  }
  .affects,
  .hint {
    color: var(--muted);
    font-size: 0.8em;
  }
  .affects {
    margin-top: 0.25rem;
  }
</style>
