<script lang="ts">
  import { app } from '../lib/state/app.svelte';

  let draft = $state(app.exportXml());
  let err = $state('');
  let dirty = $state(false);

  $effect(() => {
    const x = app.exportXml();
    if (!dirty) draft = x;
  });

  async function apply() {
    try {
      const pdf = app.pdf;
      await app.loadXml(draft);
      if (!app.pdf && pdf && app.adv.source.kind === 'pdf') app.pdf = pdf;
      err = '';
      dirty = false;
    } catch (e) {
      err = String(e);
    }
  }
</script>

<p class="hint">The adventure file. Edit directly and apply, or use Export in the toolbar to download it.</p>
<textarea bind:value={draft} oninput={() => (dirty = true)} spellcheck="false"></textarea>
{#if err}<p class="err">{err}</p>{/if}
<div class="row">
  <button disabled={!dirty} onclick={apply}>Apply changes</button>
  <button disabled={!dirty} onclick={() => ((dirty = false), (draft = app.exportXml()))}>Revert</button>
</div>

<style>
  textarea {
    width: 100%;
    height: calc(100vh - 14rem);
    font-family: var(--mono);
    font-size: 0.8rem;
  }
  .row {
    display: flex;
    gap: 0.4rem;
  }
  .hint {
    color: var(--muted);
    font-size: 0.85rem;
  }
  .err {
    color: var(--danger);
  }
</style>
