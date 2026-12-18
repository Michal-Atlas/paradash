<script lang="ts">
  import type { Entity } from '../lib/model/types';
  let { entity }: { entity: Entity } = $props();
  const ICON: Record<string, string> = {
    character: '👤',
    quote: '❝',
    item: '⚙',
    place: '⌂',
    event: '⚡',
    other: '•',
  };
</script>

<span class="badge" title={entity.type + (entity.clearance ? ` · clearance ${entity.clearance}` : '')}>
  <span class="ic">{ICON[entity.type]}</span>
  {#if entity.clearance}<span class="clr c-{entity.clearance}">{entity.clearance}</span>{/if}
</span>

<style>
  .badge {
    display: inline-flex;
    gap: 0.2em;
    align-items: center;
  }
  .clr {
    font-size: 0.7em;
    font-weight: 700;
    padding: 0 0.35em;
    border-radius: 3px;
    color: #000;
  }
</style>
