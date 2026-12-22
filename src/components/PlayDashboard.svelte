<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import { ENTITY_TYPES } from '../lib/model/types';
  import EntityCard from './EntityCard.svelte';
  import ChoicesPanel from './ChoicesPanel.svelte';
  import AnchorPreview from './AnchorPreview.svelte';
  import { layout } from '../lib/state/layout.svelte';

  const cur = $derived(app.adv.session.current ? app.chapterById.get(app.adv.session.current) : undefined);
  const pinned = $derived(app.adv.entities.filter((e) => e.pinned));
  const byType = $derived(
    ENTITY_TYPES.map((t) => ({ t, list: app.inPlayEntities.filter((e) => !e.pinned && e.type === t) })).filter(
      (g) => g.list.length,
    ),
  );
  const LABEL: Record<string, string> = {
    character: 'Characters',
    quote: 'Quotes',
    item: 'Items',
    place: 'Places',
    event: 'Events',
    other: 'Other',
  };
</script>

<div class="dash">
  <header>
    <h2>{cur ? cur.title : 'No chapter selected'}</h2>
    {#if cur && (cur.anchors.length || cur.page)}
      <button class="icon" title="Show in document" onclick={() => app.goToChapter(cur.id)}>⤴</button>
    {/if}
    <button class="icon" title="Smaller boxes" onclick={() => layout.zoomBoxes(1 / 1.2)}>A−</button>
    <button class="icon" title="Larger boxes" onclick={() => layout.zoomBoxes(1.2)}>A+</button>
  </header>
  {#if cur?.anchors.length}
    <details class="chsrc" open>
      <summary>Chapter location</summary>
      <div class="chboxes">{#each cur.anchors as a, i (i)}<AnchorPreview anchor={a} maxW={900} maxH={600} showPage={false} />{/each}</div>
    </details>
  {/if}
  <ChoicesPanel />
  {#if pinned.length}
    <section>
      <h3>📌 Pinned</h3>
      {#each pinned as e (e.id)}<EntityCard entity={e} />{/each}
    </section>
  {/if}
  {#each byType as g (g.t)}
    <section>
      <h3>{LABEL[g.t]} <span class="n">{g.list.length}</span></h3>
      {#each g.list as e (e.id)}<EntityCard entity={e} />{/each}
    </section>
  {/each}
  {#if cur && !byType.length}
    <p class="hint">Nothing assigned to this chapter yet. Assign chapters in the entity editor.</p>
  {/if}
</div>

<style>
  header {
    display: flex;
    align-items: center;
    gap: 0.3rem;
  }
  .dash h2 {
    margin: 0 0 0.3rem;
    flex: 1;
  }
  .chsrc {
    margin-bottom: 0.4rem;
  }
  .chsrc summary {
    color: var(--muted);
    font-size: 0.8rem;
    cursor: pointer;
  }
  .chboxes {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .n {
    color: var(--muted);
    font-weight: normal;
    font-size: 0.8em;
  }
  .hint {
    color: var(--muted);
  }
</style>
