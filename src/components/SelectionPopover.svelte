<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import { ENTITY_TYPES, type EntityType } from '../lib/model/types';
  import type { PendingSelection } from '../lib/selection';

  let { sel, onclose }: { sel: PendingSelection; onclose: () => void } = $props();

  const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
  const short = $derived(clean(sel.text).length <= 48);
  let mode = $state<'menu' | 'new' | 'describe' | 'alias' | 'chapter'>('menu');
  let name = $state('');
  let type = $state<EntityType>('character');
  let target = $state('');
  let chapterParent = $state('');

  $effect(() => {
    // reset on new selection
    sel;
    mode = 'menu';
    name = short ? clean(sel.text) : '';
  });

  const sortedEntities = $derived([...app.adv.entities].sort((a, b) => a.name.localeCompare(b.name)));

  function create(asDescription: boolean) {
    if (!name.trim()) return;
    const e = app.addEntity({
      name: name.trim(),
      type,
      description: asDescription ? sel.text.trim() : '',
      anchors: [$state.snapshot(sel.anchor)],
    });
    app.openEntity(e.id);
    done();
  }

  function describe() {
    const e = app.entity(target);
    if (!e) return;
    e.description = e.description ? `${e.description}\n\n${sel.text.trim()}` : sel.text.trim();
    e.anchors.push($state.snapshot(sel.anchor));
    app.openEntity(e.id);
    done();
  }

  function alias() {
    const e = app.entity(target);
    if (!e) return;
    const a = clean(sel.text);
    if (a && !e.aliases.includes(a) && a !== e.name) e.aliases.push(a);
    done();
  }

  function chapter() {
    const page = sel.anchor.kind === 'pdf' ? sel.anchor.page : undefined;
    const ch = app.addChapter(clean(sel.text).slice(0, 80), chapterParent || undefined, page);
    app.adv.session.current = ch.id;
    done();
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
    <button onclick={() => (mode = 'new')}>＋ New entity</button>
    {#if app.adv.entities.length}
      <button onclick={() => ((mode = 'describe'), (target = app.selectedEntityId ?? ''))}>¶ Add to description of…</button>
      {#if short}<button onclick={() => ((mode = 'alias'), (target = app.selectedEntityId ?? ''))}>≈ Alias of…</button>{/if}
    {/if}
    {#if short}<button onclick={() => (mode = 'chapter')}>§ New chapter here</button>{/if}
    <button class="ghost" onclick={onclose}>✕</button>
  {:else if mode === 'new'}
    <form onsubmit={(e) => (e.preventDefault(), create(!short || clean(sel.text) !== name.trim()))}>
      <!-- svelte-ignore a11y_autofocus -->
      <input placeholder="Entity name" bind:value={name} autofocus />
      <select bind:value={type}>
        {#each ENTITY_TYPES as t (t)}<option value={t}>{t}</option>{/each}
      </select>
      <button type="submit" disabled={!name.trim()}>
        {!short || clean(sel.text) !== name.trim() ? 'Create with this description' : 'Create'}
      </button>
      <button type="button" class="ghost" onclick={() => (mode = 'menu')}>←</button>
    </form>
  {:else if mode === 'describe' || mode === 'alias'}
    <form onsubmit={(e) => (e.preventDefault(), mode === 'alias' ? alias() : describe())}>
      <select bind:value={target}>
        <option value="" disabled>Choose entity…</option>
        {#each sortedEntities as e (e.id)}<option value={e.id}>{e.name}</option>{/each}
      </select>
      <button type="submit" disabled={!target}>{mode === 'alias' ? 'Add alias' : 'Append'}</button>
      <button type="button" class="ghost" onclick={() => (mode = 'menu')}>←</button>
    </form>
  {:else if mode === 'chapter'}
    <form onsubmit={(e) => (e.preventDefault(), chapter())}>
      <select bind:value={chapterParent}>
        <option value="">Top-level chapter</option>
        {#each app.flatChapters as f (f.chapter.id)}
          <option value={f.chapter.id}>Sub of: {'  '.repeat(f.depth)}{f.chapter.title}</option>
        {/each}
      </select>
      <button type="submit">Add chapter</button>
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
    flex-wrap: wrap;
    gap: 0.3rem;
    padding: 0.4rem;
    background: var(--panel);
    border: 1px solid var(--accent);
    border-radius: 8px;
    box-shadow: 0 6px 24px rgb(0 0 0 / 0.5);
    max-width: 480px;
  }
  form {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  input {
    min-width: 14em;
  }
</style>
