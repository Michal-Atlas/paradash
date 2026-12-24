<script lang="ts">
  import { DropdownMenu } from 'bits-ui';
  import { app } from '../lib/state/app.svelte';
  import { lastEdited } from '../lib/time';

  let { onopen }: { onopen: () => void } = $props();

  let open = $state(false);
  /** the time the menu was opened; the “edited … ago” texts are relative to it */
  let now = $state(Date.now());
  $effect(() => {
    if (open) now = Date.now();
  });

  function run(fn: () => Promise<unknown>) {
    fn().catch((e) => (app.error = String(e)));
  }

  function remove(id: string, title: string) {
    if (!confirm(`Delete “${title}” from this browser? (Export it first if you want to keep it.)`)) return;
    run(() => app.deleteAdventure(id));
  }
</script>

<DropdownMenu.Root bind:open>
  <DropdownMenu.Trigger class="switch" title="Switch adventure ({app.library.length} saved)" aria-label="Switch adventure">▾</DropdownMenu.Trigger>
  <DropdownMenu.Content class="dropdown adventures" align="start" sideOffset={4}>
    <DropdownMenu.Group>
      <DropdownMenu.GroupHeading class="heading">Adventures</DropdownMenu.GroupHeading>
      {#each app.library as e (e.id)}
        {@const active = e.id === app.activeId}
        <div class="row">
          <DropdownMenu.Item class="item adv {active ? 'active' : ''}" onSelect={() => run(() => app.switchTo(e.id))} aria-current={active}>
            <span class="t" class:cur={active}>{e.title || 'Untitled adventure'}</span>
            <span class="meta" title={new Date(e.updated).toLocaleString()}>
              {lastEdited(e.updated, now)}{e.pdf ? ` · ${e.pdf}` : ''}
            </span>
          </DropdownMenu.Item>
          <button class="icon danger" tabindex="-1" title="Delete “{e.title}”" aria-label="Delete “{e.title}”" onclick={() => remove(e.id, e.title)}>✕</button>
        </div>
      {/each}
    </DropdownMenu.Group>
    <DropdownMenu.Separator class="sep" />
    <DropdownMenu.Item class="item" onSelect={onopen}>Open file…</DropdownMenu.Item>
    <DropdownMenu.Item class="item" onSelect={() => run(() => app.newAdventure())}>New empty adventure</DropdownMenu.Item>
    <DropdownMenu.Item class="item" onSelect={() => run(() => app.loadSample())}>Load sample adventure</DropdownMenu.Item>
  </DropdownMenu.Content>
</DropdownMenu.Root>

<style>
  :global(.adventures) {
    max-width: min(28rem, 95vw);
    max-height: 70vh;
    overflow: auto;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 0.2rem;
  }
  .row :global(.adv) {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .row :global(.adv.active) {
    box-shadow: inset 2px 0 var(--accent);
  }
  .cur {
    font-weight: 600;
  }
  .t,
  .meta {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .meta {
    font-size: 0.8em;
    font-style: italic;
  }
</style>
