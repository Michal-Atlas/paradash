<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import { ENTITY_TYPES, type EntityType } from '../lib/model/types';
  import type { PendingSelection } from '../lib/selection';

  let { sel, onclose }: { sel: PendingSelection; onclose: () => void } = $props();

  let mode = $state<'menu' | 'new' | 'add' | 'chapter'>('menu');
  let name = $state('');
  let type = $state<EntityType>('character');
  let target = $state('');
  let chapterTarget = $state('');
  let chapterTitle = $state('');
  let chapterParent = $state('');

  $effect(() => {
    // reset for each new box
    void sel.anchor;
    mode = 'menu';
    rot = 0;
    name = '';
  });

  const sortedEntities = $derived([...app.adv.entities].sort((a, b) => a.name.localeCompare(b.name)));
  /** degrees to turn a PDF box's content in previews (for sideways text) */
  let rot = $state(0);
  const turn = (d: number) => (rot = ((((rot + d + 180) % 360) + 360) % 360) - 180);
  const anchor = () => {
    const a = $state.snapshot(sel.anchor);
    return rot ? { ...a, rotate: rot } : a;
  };

  function create() {
    if (!name.trim()) return;
    const e = app.addEntity({ name: name.trim(), type, anchors: [anchor()] });
    app.openEntity(e.id);
    done();
  }

  function add() {
    if (!app.entity(target)) return;
    app.addBox(target, anchor());
    done();
  }

  function chapter() {
    const page = sel.anchor.page;
    let ch = chapterTarget ? app.chapterById.get(chapterTarget) : undefined;
    if (!ch) {
      if (!chapterTitle.trim()) return;
      ch = app.addChapter(chapterTitle.trim().slice(0, 80), chapterParent || undefined, page);
    } else if (!ch.page && page) ch.page = page;
    ch.anchors.push(anchor());
    app.setCurrent(ch.id);
    done();
  }

  function startAdd() {
    mode = 'add';
    target = app.boxTargetId ?? app.selectedEntityId ?? '';
  }

  function startChapter() {
    mode = 'chapter';
    chapterTarget = app.adv.session.current && !app.chapterById.get(app.adv.session.current)?.anchors.length ? app.adv.session.current : '';
    chapterTitle = '';
  }

  function done() {
    onclose();
  }

  function onkeydown(ev: KeyboardEvent) {
    if (ev.key === 'Escape') onclose();
  }
</script>

<svelte:window {onkeydown} />

<div class="popover" style:left="{sel.x}px" style:top="{sel.y}px" role="dialog" aria-label="Box actions">
  {#if mode === 'menu'}
    <div class="menu" role="menu">
      <button role="menuitem" onclick={() => (mode = 'new')}><span class="ic">＋</span>New entity</button>
      {#if app.adv.entities.length}
        <button role="menuitem" onclick={startAdd}><span class="ic">▭</span>Add to an entity…</button>
      {/if}
      <button role="menuitem" onclick={startChapter}><span class="ic">§</span>Chapter location…</button>
    </div>
    <footer>
      <span class="muted">Text turned?</span>
      <span class="seg" role="group" aria-label="Turn the box">
        <button title="Turn the preview left 90°" onclick={() => turn(-90)}>⟲</button>
        <button title="Turn the preview right 90°" onclick={() => turn(90)}>⟳</button>
      </span>
      <span class="muted" class:on={rot}>{rot ? `${rot}°` : 'no'}</span>
      <span class="grow"></span>
      <button class="icon" title="Close (Esc)" onclick={onclose}>✕</button>
    </footer>
  {:else if mode === 'new'}
    <form onsubmit={(e) => (e.preventDefault(), create())}>
      <label for="pop-name">Name</label>
      <!-- svelte-ignore a11y_autofocus -->
      <input id="pop-name" placeholder="Entity name" bind:value={name} autofocus />
      <label for="pop-type">Type</label>
      <select id="pop-type" bind:value={type}>
        {#each ENTITY_TYPES as t (t)}<option value={t}>{t}</option>{/each}
      </select>
      <footer>
        <button type="button" onclick={() => (mode = 'menu')}>← Back</button>
        <span class="grow"></span>
        <button type="submit" class="primary" disabled={!name.trim()}>Create</button>
      </footer>
    </form>
  {:else if mode === 'add'}
    <form onsubmit={(e) => (e.preventDefault(), add())}>
      <label for="pop-target">Entity</label>
      <select id="pop-target" bind:value={target}>
        <option value="" disabled>Choose…</option>
        {#each sortedEntities as e (e.id)}<option value={e.id}>{e.name}</option>{/each}
      </select>
      <footer>
        <button type="button" onclick={() => (mode = 'menu')}>← Back</button>
        <span class="grow"></span>
        <button type="submit" class="primary" disabled={!target}>Add box</button>
      </footer>
    </form>
  {:else if mode === 'chapter'}
    <form onsubmit={(e) => (e.preventDefault(), chapter())}>
      <label for="pop-ch">Chapter</label>
      <select id="pop-ch" bind:value={chapterTarget}>
        <option value="">New chapter…</option>
        {#each app.flatChapters as f (f.chapter.id)}
          <option value={f.chapter.id}>{' '.repeat(f.depth * 2)}{f.chapter.title}{f.chapter.anchors.length ? ' ✓' : ''}</option>
        {/each}
      </select>
      {#if !chapterTarget}
        <label for="pop-title">Title</label>
        <input id="pop-title" placeholder="Chapter title" bind:value={chapterTitle} />
        <label for="pop-parent">Inside</label>
        <select id="pop-parent" bind:value={chapterParent}>
          <option value="">(top level)</option>
          {#each app.flatChapters as f (f.chapter.id)}<option value={f.chapter.id}>{' '.repeat(f.depth * 2)}{f.chapter.title}</option>{/each}
        </select>
      {/if}
      <footer>
        <button type="button" onclick={() => (mode = 'menu')}>← Back</button>
        <span class="grow"></span>
        <button type="submit" class="primary" disabled={!chapterTarget && !chapterTitle.trim()}>{chapterTarget ? 'Set location' : 'Add chapter'}</button>
      </footer>
    </form>
  {/if}
</div>

<style>
  .popover {
    position: fixed;
    z-index: 900;
    transform: translate(-50%, 8px);
    width: min(20rem, 92vw);
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
    font-size: 0.9rem;
  }
  /* actions: one full-width row each, icons in a column of their own */
  .menu {
    display: flex;
    flex-direction: column;
    padding: 0.25rem;
  }
  .menu button {
    display: grid;
    grid-template-columns: 1.6rem 1fr;
    align-items: center;
    text-align: left;
    border: 0;
    padding: 0.35rem 0.4rem;
  }
  .menu button:hover,
  .menu button:focus-visible {
    background: var(--hover);
  }
  .ic {
    color: var(--muted);
    text-align: center;
  }
  /* forms: labels in one column, fields in the other */
  form {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.35rem 0.5rem;
    align-items: center;
    padding: 0.5rem 0.5rem 0;
  }
  form label {
    color: var(--muted);
    font-size: 0.85em;
  }
  form input,
  form select {
    min-width: 0;
    width: 100%;
  }
  footer {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.35rem 0.5rem;
    border-top: 1px solid var(--line);
    margin: 0.15rem -0.5rem 0;
  }
  .menu + footer {
    margin: 0;
  }
  .grow {
    flex: 1;
  }
  .muted {
    color: var(--muted);
    font-size: 0.85em;
  }
  .muted.on {
    color: var(--warn);
  }
  .primary:not(:disabled) {
    border-color: var(--accent);
    background: var(--accent-dim);
  }
</style>
