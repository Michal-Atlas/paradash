<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import { variantStatus } from '../lib/model/conditions';
  import LinkedText from './LinkedText.svelte';
  import AnchorPreview from './AnchorPreview.svelte';
  import EntityBadge from './EntityBadge.svelte';

  const h = $derived(app.hover);
  const e = $derived(app.entity(h?.entityId));
  const pdfAnchor = $derived(e?.anchors.find((a) => a.kind === 'pdf'));
  let card = $state<HTMLDivElement>();

  function dismiss(ev: Event) {
    if (app.hover && !card?.contains(ev.target as Node)) app.hover = null;
  }
  let pos = $state({ left: 0, top: 0 });

  $effect(() => {
    if (!h || !card) return;
    const W = window.innerWidth, H = window.innerHeight;
    const cw = card.offsetWidth, ch = card.offsetHeight;
    let top = h.rect.bottom + 6;
    if (top + ch > H - 8) top = Math.max(8, h.rect.top - ch - 6);
    const left = Math.min(Math.max(8, h.rect.left), W - cw - 8);
    pos = { left, top };
  });
</script>

<svelte:window onpointerdown={dismiss} onwheel={dismiss} />

{#if h && e}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="hovercard"
    bind:this={card}
    style:left="{pos.left}px"
    style:top="{pos.top}px"
    onmouseenter={() => app.keepHover()}
    onmouseleave={() => app.hideHover()}
  >
    <header>
      <EntityBadge entity={e} />
      <strong>{e.name}</strong>
      <span class="spacer"></span>
      <button class="icon" title={e.pinned ? 'Unpin' : 'Pin'} onclick={() => (e.pinned = !e.pinned)}>{e.pinned ? '📌' : '📍'}</button>
      <button class="icon" title="Edit" onclick={() => app.openEntity(e.id)}>✎</button>
    </header>
    {#if e.aliases.length}<div class="aliases">aka {e.aliases.join(', ')}</div>{/if}
    {#if e.description}<p class="desc"><LinkedText text={e.description} self={e.id} /></p>{/if}
    {#each e.variants as v, i (i)}
      {@const st = variantStatus(v, app.adv)}
      {#if st === 'active'}
        <p class="variant active"><LinkedText text={v.text} self={e.id} /></p>
      {/if}
    {/each}
    {#if e.notes}<p class="notes"><LinkedText text={e.notes} self={e.id} /></p>{/if}
    {#if pdfAnchor}<AnchorPreview anchor={pdfAnchor} />{/if}
    {#if e.chapters.length}
      <footer>{e.chapters.map((c) => app.chapterById.get(c)?.title ?? c).join(' · ')}</footer>
    {/if}
  </div>
{/if}

<style>
  .hovercard {
    position: fixed;
    z-index: 1000;
    width: min(400px, 90vw);
    max-height: 70vh;
    overflow: auto;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
    box-shadow: 0 8px 30px rgb(0 0 0 / 0.45);
    padding: 0.6rem 0.75rem;
    font-size: 0.9rem;
  }
  header {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .spacer {
    flex: 1;
  }
  .aliases,
  footer {
    color: var(--muted);
    font-size: 0.8em;
  }
  p {
    margin: 0.4em 0;
  }
  .variant.active {
    border-left: 3px solid var(--warn);
    padding-left: 0.5em;
  }
  .notes {
    background: var(--note-bg);
    padding: 0.3em 0.5em;
    border-radius: 4px;
  }
</style>
