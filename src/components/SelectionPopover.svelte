<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import { ENTITY_TYPES, type EntityType } from '../lib/model/types';
  import type { PendingSelection } from '../lib/selection';

  let { sel, onclose }: { sel: PendingSelection; onclose: () => void } = $props();

  const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
  const isBox = $derived(!!sel.box);

  /** Text of the selection; for boxes it comes from OCR and can be edited. */
  let text = $state('');
  let reading = $state(false);
  let mode = $state<'menu' | 'new' | 'describe' | 'alias' | 'chapter'>('menu');
  let name = $state('');
  let type = $state<EntityType>('character');
  let target = $state('');
  let chapterTarget = $state('');
  let chapterTitle = $state('');
  let chapterParent = $state('');

  const short = $derived(clean(text).length > 0 && clean(text).length <= 48);

  $effect(() => {
    // reset on each new selection
    const t = sel.text;
    text = t;
    mode = 'menu';
    name = clean(t).length <= 48 ? clean(t) : '';
  });

  const sortedEntities = $derived([...app.adv.entities].sort((a, b) => a.name.localeCompare(b.name)));

  async function readBox() {
    if (sel.anchor.kind !== 'pdf') return;
    reading = true;
    try {
      text = await app.readBox(sel.anchor.page, sel.anchor.rects[0]);
      if (!name.trim() && clean(text).length <= 48) name = clean(text);
    } catch (e) {
      app.error = `OCR failed: ${e}`;
    } finally {
      reading = false;
    }
  }

  const anchor = () => $state.snapshot(sel.anchor);
  const description = () => (clean(text) === name.trim() ? '' : text.trim());

  function create() {
    if (!name.trim()) return;
    const e = app.addEntity({ name: name.trim(), type, description: description(), anchors: [anchor()] });
    app.openEntity(e.id);
    done();
  }

  function describe() {
    const e = app.entity(target);
    if (!e) return;
    const t = text.trim();
    if (t) e.description = e.description ? `${e.description}\n\n${t}` : t;
    e.anchors.push(anchor());
    app.openEntity(e.id);
    done();
  }

  function alias() {
    const e = app.entity(target);
    if (!e) return;
    const a = clean(text);
    if (a && !e.aliases.includes(a) && a !== e.name) e.aliases.push(a);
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

  function startChapter() {
    mode = 'chapter';
    chapterTarget = app.adv.session.current && !app.chapterById.get(app.adv.session.current)?.anchors.length ? app.adv.session.current : '';
    chapterTitle = short ? clean(text) : '';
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
  {#if sel.anchor.kind === 'pdf'}
    <div class="textrow">
      {#if text || isBox}
        <textarea bind:value={text} rows={Math.min(5, Math.max(1, text.split('\n').length))} placeholder="(no text — type it, or read it with OCR)"></textarea>
      {/if}
      {#if isBox}
        <button onclick={readBox} disabled={reading} title="Recognise the text inside the box">{reading ? 'Reading…' : '👁 OCR'}</button>
      {/if}
    </div>
  {/if}
  {#if mode === 'menu'}
    <div class="row">
      <button onclick={() => (mode = 'new')}>＋ New entity</button>
      {#if app.adv.entities.length}
        <button onclick={() => ((mode = 'describe'), (target = app.selectedEntityId ?? ''))}>¶ Add to entity…</button>
        {#if short}<button onclick={() => ((mode = 'alias'), (target = app.selectedEntityId ?? ''))}>≈ Alias of…</button>{/if}
      {/if}
      <button onclick={startChapter}>§ Chapter location…</button>
      <button class="ghost" onclick={onclose}>✕</button>
    </div>
  {:else if mode === 'new'}
    <form onsubmit={(e) => (e.preventDefault(), create())}>
      <!-- svelte-ignore a11y_autofocus -->
      <input placeholder="Entity name" bind:value={name} autofocus />
      <select bind:value={type}>
        {#each ENTITY_TYPES as t (t)}<option value={t}>{t}</option>{/each}
      </select>
      <button type="submit" disabled={!name.trim()}>{description() ? 'Create with this description' : 'Create'}</button>
      <button type="button" class="ghost" onclick={() => (mode = 'menu')}>←</button>
    </form>
  {:else if mode === 'describe' || mode === 'alias'}
    <form onsubmit={(e) => (e.preventDefault(), mode === 'alias' ? alias() : describe())}>
      <select bind:value={target}>
        <option value="" disabled>Choose entity…</option>
        {#each sortedEntities as e (e.id)}<option value={e.id}>{e.name}</option>{/each}
      </select>
      <button type="submit" disabled={!target}>{mode === 'alias' ? 'Add alias' : text.trim() ? 'Append text & link' : 'Link this passage'}</button>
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
  form,
  .textrow {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    align-items: flex-start;
  }
  textarea {
    flex: 1;
    font-size: 0.85rem;
    min-width: 0;
  }
  input {
    flex: 1;
    min-width: 10em;
  }
</style>
