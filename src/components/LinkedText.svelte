<script lang="ts">
  import { linkify } from '../lib/linker/linkify';
  import { app } from '../lib/state/app.svelte';
  import EntityLink from './EntityLink.svelte';

  let { text, self }: { text: string; self?: string } = $props();
  const segs = $derived(linkify(text, app.matcher, self));
</script>

<span class="linked">{#each segs as s, i (i)}{#if s.entityId}<EntityLink id={s.entityId}>{s.text}</EntityLink>{:else}{s.text}{/if}{/each}</span>

<style>
  .linked {
    white-space: pre-wrap;
  }
</style>
