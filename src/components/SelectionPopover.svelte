<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import { ENTITY_TYPES, type EntityType } from '../lib/model/types';
  import type { PendingSelection } from '../lib/selection';

  let { sel, onclose }: { sel: PendingSelection; onclose: () => void } = $props();

  const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

  let mode = $state<'menu' | 'new' | 'add' | 'chapter'>('menu');
  let name = $state('');
  let type = $state<EntityType>('character');
  let target = $state('');
  let chapterTarget = $state('');
  let chapterTitle = $state('');
  let chapterParent = $state('');

  const short = $derived(clean(sel.text).length > 0 && clean(sel.text).length <= 48);

  $effect(() => {
    // reset on each new selection
    const t = sel.text;
    mode = 'menu';
    rot = 0;
    name = clean(t).length <= 48 ? clean(t) : '';
  });

  const sortedEntities = $derived([...app.adv.entities].sort((a, b) => a.name.localeCompare(b.name)));
  /** degrees to turn a PDF box's content in previews (for sideways text) */
  let rot = $state(0);
  const turn = (d: number) => (rot = ((((rot + d + 180) % 360) + 360) % 360) - 180);
  const anchor = () => {
    const a = $state.snapshot(sel.anchor);
    return a.kind === 'pdf' && rot ? { ...a, rotate: rot } : a;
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
    const page = sel.anchor.kind === 'pdf' ? sel.anchor.page : undefined;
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
    chapterTitle = short ? clean(sel.text) : '';
  }

  function done() {
    window.getSelection()?.removeAllRanges();
    onclose();
  }

  function onkeydown(ev: KeyboardEvent) {
    if (ev.key === 'Escape') onclose();
  }
</script>

<svelte:window {onkeydown} />

<div class="popover" style:left="{sel.x}px" style:top="{sel.y}px" role="dialog" aria-label="Selection actions">
  {#if mode === 'menu'}
    <div class="row">
      <button onclick={() => (mode = 'new')}>＋ New entity</button>
      {#if app.adv.entities.length}
        <button onclick={startAdd}>▭ Add to entity…</button>
      {/if}
      <button onclick={startChapter}>§ Chapter location…</button>
      <button class="ghost" onclick={onclose}>✕</button>
    </div>
    {#if sel.anchor.kind === 'pdf'}
      <div class="row rot">
        <span>Text in the box is turned?</span>
        <button class="icon" title="Turn the preview left 90°" onclick={() => turn(-90)}>⟲</button>
        <button class="icon" title="Turn the preview right 90°" onclick={() => turn(90)}>⟳</button>
        <span class:on={rot}>{rot ? `preview turned ${rot}°` : 'not turned'}</span>
      </div>
    {/if}
  {:else if mode === 'new'}
    <form onsubmit={(e) => (e.preventDefault(), create())}>
      <!-- svelte-ignore a11y_autofocus -->
      <input placeholder="Entity name" bind:value={name} autofocus />
      <select bind:value={type}>
        {#each ENTITY_TYPES as t (t)}<option value={t}>{t}</option>{/each}
      </select>
      <button type="submit" disabled={!name.trim()}>Create</button>
      <button type="button" class="ghost" onclick={() => (mode = 'menu')}>←</button>
    </form>
  {:else if mode === 'add'}
    <form onsubmit={(e) => (e.preventDefault(), add())}>
      <select bind:value={target}>
        <option value="" disabled>Choose entity…</option>
        {#each sortedEntities as e (e.id)}<option value={e.id}>{e.name}</option>{/each}
      </select>
      <button type="submit" disabled={!target}>Add {sel.anchor.kind === 'pdf' ? 'box' : 'passage'}</button>
      <button type="button" class="ghost" onclick={() => (mode = 'menu')}>←</button>
    </form>
  {:else if mode === 'chapter'}
    <form onsubmit={(e) => (e.preventDefault(), chapter())}>
      <select bind:value={chapterTarget}>
        <option value="">New chapter…</option>
        {#each app.flatChapters as f (f.chapter.id)}
          <option value={f.chapter.id}>{' '.repeat(f.depth * 2)}{f.chapter.title}{f.chapter.anchors.length ? ' ✓' : ''}</option>
        {/each}
      </select>
      {#if !chapterTarget}
        <input placeholder="Chapter title" bind:value={chapterTitle} />
        <select bind:value={chapterParent} title="Parent chapter">
          <option value="">top level</option>
          {#each app.flatChapters as f (f.chapter.id)}<option value={f.chapter.id}>in: {f.chapter.title}</option>{/each}
        </select>
      {/if}
      <button type="submit" disabled={!chapterTarget && !chapterTitle.trim()}>{chapterTarget ? 'Set location' : 'Add chapter'}</button>
      <button type="button" class="ghost" onclick={() => (mode = 'menu')}>←</button>
    </form>
  {/if}
</div>

<style>
  .popover {
    position: fixed;
    z-index: 900;
    transform: translate(-50%, 8px);
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    padding: 0.4rem;
    background: var(--panel);
    border: 1px solid var(--accent);
    border-radius: 8px;
    box-shadow: 0 6px 24px rgb(0 0 0 / 0.5);
    width: min(520px, 92vw);
  }
  .row,
  form {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    align-items: flex-start;
  }
  .rot {
    font-size: 0.8rem;
    color: var(--muted);
    align-items: center;
  }
  .rot .on {
    color: var(--warn);
  }
  input {
    flex: 1;
    min-width: 10em;
  }
</style>
