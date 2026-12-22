<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import type { DropPlace } from '../lib/model/conditions';

  const editing = $derived(app.editing);
  /** the row whose drag handle is held (only that row is draggable, so the inputs stay usable) */
  let armed = $state<string | null>(null);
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

  // ---- drag and drop: top quarter of a row = before, bottom quarter = after, middle = as subchapter
  let dragId = $state<string | null>(null);
  let over = $state<{ id: string; where: DropPlace } | null>(null);
  let overEnd = $state(false);

  function placeAt(ev: DragEvent): DropPlace {
    const b = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const f = (ev.clientY - b.top) / b.height;
    return f < 0.25 ? 'before' : f > 0.75 ? 'after' : 'inside';
  }
  /** a chapter can't go into itself or its own subchapters */
  function allowed(target: string) {
    const f = app.flatChapters.find((x) => x.chapter.id === target);
    return !!dragId && dragId !== target && !f?.path.includes(dragId);
  }
  function ondragstart(ev: DragEvent, id: string) {
    dragId = id;
    ev.dataTransfer?.setData('text/plain', id);
    if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
  }
  function ondragover(ev: DragEvent, id: string) {
    if (!allowed(id)) return;
    ev.preventDefault();
    over = { id, where: placeAt(ev) };
  }
  function ondrop(ev: DragEvent, id: string) {
    ev.preventDefault();
    if (dragId && allowed(id)) app.dropChapter(dragId, id, placeAt(ev));
    ondragend();
  }
  function dropAtEnd(ev: DragEvent) {
    ev.preventDefault();
    const last = app.adv.chapters.at(-1);
    if (dragId && last && last.id !== dragId) app.dropChapter(dragId, last.id, 'after');
    ondragend();
  }
  function ondragend() {
    armed = null;
    dragId = null;
    over = null;
    overEnd = false;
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
  </header>
  {#if !app.adv.chapters.length}
    <p class="hint">
      {#if editing}No chapters yet. Add one below, draw a box around a heading in the PDF and pick “Chapter location…”, or import the PDF outline.
      {:else}No chapters yet. Switch to edit mode to add some.{/if}
    </p>
  {:else if editing}
    <p class="hint small">Drag a chapter by its ⠿ handle onto another to make it a subchapter, or onto a row's top or bottom edge to move it there. Draw a box on the PDF and pick “Chapter location…” to tie a chapter to the document.</p>
  {:else}
    <p class="hint small">Click a chapter to play it; double-click to jump to it in the PDF.</p>
  {/if}
  <ul>
    {#each app.flatChapters as f (f.chapter.id)}
      {@const c = f.chapter}
      <li
        class:current={c.id === app.adv.session.current}
        class:dragging={dragId === c.id}
        class:drop-before={over?.id === c.id && over.where === 'before'}
        class:drop-after={over?.id === c.id && over.where === 'after'}
        class:drop-inside={over?.id === c.id && over.where === 'inside'}
        style:padding-left="{f.depth * 0.9 + 0.3}rem"
        draggable={editing && armed === c.id}
        ondragstart={(ev) => ondragstart(ev, c.id)}
        ondragover={(ev) => ondragover(ev, c.id)}
        ondragleave={() => over?.id === c.id && (over = null)}
        ondrop={(ev) => ondrop(ev, c.id)}
        {ondragend}
      >
        {#if editing}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <span
            class="handle"
            title="Drag to move"
            onpointerdown={() => (armed = c.id)}
            onpointerup={() => (armed = null)}>⠿</span
          >
          <input class="title" bind:value={c.title} onfocus={() => app.setCurrent(c.id)} />
          <span class="tools">
          <input class="page" type="number" min="1" placeholder="p." bind:value={c.page} title="PDF page" />
          <button class="icon" title="Move up" onclick={() => app.moveChapter(c.id, -1)}>↑</button>
          <button class="icon" title="Move down" onclick={() => app.moveChapter(c.id, 1)}>↓</button>
          <button class="icon" title="Make it a subchapter of the chapter above" onclick={() => app.indentChapter(c.id)}>→</button>
          {#if f.depth}<button class="icon" title="Move it out of its parent chapter" onclick={() => app.outdentChapter(c.id)}>←</button>{/if}
          <button class="icon" title="Add subchapter" onclick={() => add(c.id)}>＋</button>
          {#if c.anchors.length}
            <button class="icon" title="Forget this chapter's location{c.anchors.length > 1 ? 's' : ''} in the document" onclick={() => (c.anchors = [])}>⌖✕</button>
          {/if}
          <button class="icon danger" title="Delete" onclick={() => confirm(`Delete chapter “${c.title}” and its subchapters?`) && app.removeChapter(c.id)}>✕</button>
          </span>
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
    {#if dragId && app.flatChapters.find((x) => x.chapter.id === dragId)?.depth}
      <li
        class="endzone"
        class:drop-inside={overEnd}
        ondragover={(ev) => (ev.preventDefault(), (overEnd = true))}
        ondragleave={() => (overEnd = false)}
        ondrop={dropAtEnd}
      >
        Drop here to make it a top-level chapter
      </li>
    {/if}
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
    border-top: 2px solid transparent;
    border-bottom: 2px solid transparent;
  }
  .handle {
    cursor: grab;
    color: var(--muted);
    padding: 0 0.15rem;
    user-select: none;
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
  li.drop-inside {
    outline: 2px dashed var(--accent);
    outline-offset: -2px;
    border-radius: 4px;
  }
  .endzone {
    justify-content: center;
    padding: 0.4rem;
    margin-top: 0.3rem;
    font-size: 0.8em;
    color: var(--muted);
    border: 1px dashed var(--line);
    border-radius: 4px;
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
    color: var(--chapter);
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
  li:has(.tools) {
    flex-wrap: wrap;
  }
  /* a chapter's editing tools: on a second line, shown for the current chapter or while pointing at / typing in it */
  .tools {
    display: none;
    flex-basis: 100%;
    gap: 0.1rem;
    align-items: center;
    padding: 0.1rem 0 0.3rem 1.2rem;
  }
  li:hover .tools,
  li:focus-within .tools,
  li.current .tools {
    display: flex;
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
