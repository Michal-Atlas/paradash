<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import type { Snippet } from 'svelte';

  let { id, children }: { id: string; children?: Snippet } = $props();
  const e = $derived(app.entity(id));
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<span
  class="elink t-{e?.type ?? 'other'}"
  class:pinned={e?.pinned}
  role="link"
  tabindex="0"
  data-entity={id}
  onmouseenter={(ev) => app.showHover(id, ev.currentTarget)}
  onmouseleave={() => app.hideHover()}
  onfocus={(ev) => app.showHover(id, ev.currentTarget)}
  onblur={() => app.hideHover()}
  onclick={() => app.openEntity(id)}
>{#if children}{@render children()}{:else}{e?.name ?? id}{/if}</span>
