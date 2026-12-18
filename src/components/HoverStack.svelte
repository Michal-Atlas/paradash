<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import HoverCard from './HoverCard.svelte';

  /** Clicking or scrolling outside every card closes them all. */
  function dismiss(ev: Event) {
    if (!app.hovers.length) return;
    if ((ev.target as Element | null)?.closest?.('[data-hover-level]')) return;
    app.closeHovers();
  }
</script>

<svelte:window onpointerdown={dismiss} onwheel={dismiss} />

{#each app.hovers as h, i (i + ':' + h.item.kind + ':' + h.item.id)}
  <HoverCard {h} level={i} />
{/each}
