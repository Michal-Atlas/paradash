<script lang="ts">
  import { app } from '../lib/state/app.svelte';

  let label = $state('');
  let chapter = $state('');
  let options = $state('Yes, No');

  function add(ev: SubmitEvent) {
    ev.preventDefault();
    const opts = options.split(',').map((s) => s.trim()).filter(Boolean);
    if (!label.trim() || opts.length < 2) return;
    app.addChoice(label.trim(), chapter || (app.adv.session.current ?? ''), opts);
    label = '';
  }
  const usedBy = (id: string) => app.adv.entities.filter((e) => e.variants.some((v) => v.choice === id));
</script>

<p class="hint">
  Choices are questions about what the players did (e.g. “Did the party help Randalf?”). Record them in Play; entities can show
  different text depending on the answer.
</p>

<form onsubmit={add}>
  <input placeholder="Question, e.g. Did they help Randalf?" bind:value={label} />
  <select bind:value={chapter}>
    <option value="">(current chapter)</option>
    {#each app.flatChapters as f (f.chapter.id)}<option value={f.chapter.id}>{'  '.repeat(f.depth)}{f.chapter.title}</option>{/each}
  </select>
  <input placeholder="Options, comma separated" bind:value={options} />
  <button type="submit" disabled={!label.trim()}>Add choice</button>
</form>

{#each app.adv.choices as c (c.id)}
  <div class="choice">
    <div class="row">
      <input class="lbl" bind:value={c.label} />
      <select bind:value={c.chapter}>
        <option value="">(any chapter)</option>
        {#each app.flatChapters as f (f.chapter.id)}<option value={f.chapter.id}>{f.chapter.title}</option>{/each}
      </select>
      <button class="icon danger" title="Delete choice" onclick={() => confirm(`Delete choice “${c.label}”?`) && app.removeChoice(c.id)}>✕</button>
    </div>
    <div class="row">
      {#each c.options as o, i (i)}
        <input class="opt" bind:value={o.label} />
      {/each}
      <button class="icon" title="Add option" onclick={() => c.options.push({ id: `opt${c.options.length + 1}`, label: `Option ${c.options.length + 1}` })}>＋</button>
      <span class="hint">recorded: {c.options.find((o) => o.id === app.adv.session.records[c.id])?.label ?? '—'}</span>
    </div>
    {#if usedBy(c.id).length}
      <div class="hint">changes: {usedBy(c.id).map((e) => e.name).join(', ')}</div>
    {/if}
  </div>
{/each}

<style>
  form,
  .row {
    display: flex;
    gap: 0.3rem;
    flex-wrap: wrap;
    align-items: center;
  }
  form {
    margin-bottom: 0.8rem;
  }
  form input:first-child,
  .lbl {
    flex: 1;
    min-width: 12rem;
  }
  .opt {
    width: 7rem;
  }
  .choice {
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 0.4rem;
    margin-bottom: 0.4rem;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }
  .hint {
    color: var(--muted);
    font-size: 0.8rem;
  }
</style>
