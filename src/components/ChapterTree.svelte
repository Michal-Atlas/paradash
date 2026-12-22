<script lang="ts">
  import { app } from '../lib/state/app.svelte';

  let editing = $state(false);
  let newTitle = $state('');

  const counts = $derived(
    new Map(
      app.flatChapters.map((f) => [
        f.chapter.id,
        app.adv.entities.filter((e) => e.chapters.includes(f.chapter.id)).length,
      ]),
    ),
  );

  function add(parent?: string) {
    const t = parent ? prompt('Subchapter title?') : newTitle.trim();
    if (!t) return;
    app.addChapter(t, parent);
    newTitle = '';
  }

  const currentIdx = $derived(app.flatChapters.findIndex((f) => f.chapter.id === app.adv.session.current));
  function step(d: -1 | 1) {
    const f = app.flatChapters[currentIdx + d];
    if (f) app.setCurrent(f.chapter.id);
  }
</script>

<section class="chapters">
  <header>
    <h3>Chapters</h3>
    <button class="icon" title="Previous chapter" disabled={currentIdx <= 0} onclick={() => step(-1)}>▲</button>
    <button class="icon" title="Next chapter" disabled={currentIdx >= app.flatChapters.length - 1} onclick={() => step(1)}>▼</button>
    <button class="icon" class:on={editing} title="Edit chapters" onclick={() => (editing = !editing)}>✎</button>
  </header>
  {#if !app.adv.chapters.length}
    <p class="hint">No chapters yet. Add one below, draw a box around a heading in the PDF (or select pasted text) and pick “Chapter location…”, or import the PDF outline.</p>
  {:else}
    <p class="hint small">Double-click a chapter to jump to it. Draw a box (or select pasted text) and pick “Chapter location…” to tie a chapter to the document.</p>
  {/if}
  <ul>
    {#each app.flatChapters as f (f.chapter.id)}
      {@const c = f.chapter}
      <li class:current={c.id === app.adv.session.current} style:padding-left="{f.depth * 0.9 + 0.3}rem">
        {#if editing}
          <input class="title" bind:value={c.title} />
          <input class="page" type="number" min="1" placeholder="p." bind:value={c.page} title="PDF page" />
          <button class="icon" title="Move up" onclick={() => app.moveChapter(c.id, -1)}>↑</button>
          <button class="icon" title="Move down" onclick={() => app.moveChapter(c.id, 1)}>↓</button>
          <button class="icon" title="Add subchapter" onclick={() => add(c.id)}>＋</button>
          {#if c.anchors.length}
            <button class="icon" title="Forget this chapter's location{c.anchors.length > 1 ? 's' : ''} in the document" onclick={() => (c.anchors = [])}>⌖✕</button>
          {/if}
          <button class="icon danger" title="Delete" onclick={() => confirm(`Delete chapter “${c.title}” and its subchapters?`) && app.removeChapter(c.id)}>✕</button>
        {:else}
          <button
            class="ch"
            title="Click: make current · Double-click: show in document"
            onclick={() => app.setCurrent(c.id)}
            ondblclick={() => (app.setCurrent(c.id), app.goToChapter(c.id))}
          >
            <span class="t">{c.title}</span>
            {#if c.anchors.length}<span class="loc" title="Has a location in the document">⌖</span>{/if}
            {#if counts.get(c.id)}<span class="n">{counts.get(c.id)}</span>{/if}
            {#if c.page}<span class="p">p{c.page}</span>{/if}
          </button>
        {/if}
      </li>
    {/each}
  </ul>
  {#if editing}
    <form onsubmit={(e) => (e.preventDefault(), add())}>
      <input placeholder="New chapter title" bind:value={newTitle} />
      <button type="submit" disabled={!newTitle.trim()}>Add</button>
    </form>
    {#if app.pdf}<button onclick={() => app.importOutline()}>Import PDF outline</button>{/if}
  {/if}
</section>

<style>
  .chapters {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }
  header {
    display: flex;
    align-items: center;
    gap: 0.2rem;
  }
  header h3 {
    flex: 1;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: flex;
    gap: 0.15rem;
    align-items: center;
  }
  .ch {
    flex: 1;
    display: flex;
    gap: 0.4rem;
    text-align: left;
    background: none;
    border: 1px solid transparent;
    padding: 0.25rem 0.4rem;
    border-radius: 4px;
  }
  .ch:hover {
    background: var(--hover);
  }
  li.current .ch {
    background: var(--accent-dim);
    border-color: var(--accent);
    font-weight: 600;
  }
  .t {
    flex: 1;
  }
  .loc {
    color: rgb(90 150 255);
    font-size: 0.8em;
  }
  .n,
  .p {
    font-size: 0.75em;
    color: var(--muted);
  }
  .title {
    flex: 1;
    min-width: 0;
  }
  .page {
    width: 3.5em;
  }
  .hint {
    color: var(--muted);
    font-size: 0.85em;
  }
  .hint.small {
    font-size: 0.72em;
    margin: 0 0 0.3rem;
  }
  form {
    display: flex;
    gap: 0.3rem;
  }
  form input {
    flex: 1;
    min-width: 0;
  }
</style>
