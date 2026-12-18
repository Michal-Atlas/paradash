<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import { variantStatus } from '../lib/model/conditions';
  import LinkedText from './LinkedText.svelte';
  import AnchorPreview from './AnchorPreview.svelte';
  import EntityBadge from './EntityBadge.svelte';
  import type { HoverState } from '../lib/state/app.svelte';

  let { h, level }: { h: HoverState; level: number } = $props();
  const e = $derived(h.item.kind === 'entity' ? app.entity(h.item.id) : undefined);
  const t = $derived(h.item.kind === 'term' ? app.termById.get(h.item.id) : undefined);
  const pdfAnchor = $derived(e?.anchors.find((a) => a.kind === 'pdf'));
  let card = $state<HTMLDivElement>();
  let pos = $state({ left: -9999, top: 0 });
  /** pages where the term appears (besides its definition) */
  const pages = $derived(t ? [...new Set(t.occ.map((o) => o.page))].sort((a, b) => a - b) : []);
  const KIND = { heading: 'heading', bold: 'bold', name: 'name' } as const;

  $effect(() => {
    if (!card) return;
    const W = window.innerWidth, H = window.innerHeight;
    const cw = card.offsetWidth, ch = card.offsetHeight;
    let top = h.rect.bottom + 6;
    if (top + ch > H - 8) top = Math.max(8, h.rect.top - ch - 6);
    const left = Math.min(Math.max(8, h.rect.left), W - cw - 8);
    pos = { left, top };
  });
</script>

{#if e || t}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="hovercard"
    data-hover-level={level}
    style:z-index={1000 + level}
    bind:this={card}
    style:left="{pos.left}px"
    style:top="{pos.top}px"
    onmouseenter={() => app.keepHover()}
    onmouseleave={() => app.hideHover()}
  >
    {#if t}
      <header>
        <span class="kind" title="Found as a {KIND[t.kind]}">{t.kind === 'heading' ? 'H' : t.kind === 'bold' ? 'B' : 'N'}</span>
        <strong>{t.label}</strong>
        <span class="spacer"></span>
        <button class="icon" title="Go to it (p. {t.def.page})" onclick={() => app.goToTerm(t.id)}>⤴</button>
      </header>
      <AnchorPreview anchor={{ kind: 'pdf', page: t.def.page, rects: t.block.rects }} highlight={t.def.rects} self={t.id} showPage={false} maxW={380} maxH={340} />
      <footer>
        p. {t.def.page}{#if pages.length} · also on
          {#each pages as p, i (p)}{i ? ', ' : ' '}<button
              class="link"
              onclick={() => app.goTo({ kind: 'pdf', page: p, rects: t.occ.filter((o) => o.page === p).flatMap((o) => o.rects) })}>{p}</button
            >{/each}{/if}
      </footer>
    {:else if e}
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
    {/if}
  </div>
{/if}

<style>
  .kind {
    font-size: 0.7rem;
    font-weight: 700;
    border: 1px solid #1e7bff;
    color: #6aa8ff;
    border-radius: 3px;
    padding: 0 0.25rem;
  }
  button.link {
    background: none;
    border: none;
    padding: 0;
    color: #6aa8ff;
    text-decoration: underline;
    cursor: pointer;
    font: inherit;
  }
  .hovercard {
    position: fixed;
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
