<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import type { Term } from '../lib/analysis/links';

  const s = $derived(app.analysisSettings);
  const active = $derived(!!app.adv.analysis);
  let filter = $state('');
  let showUnlinked = $state(false);
  let showIgnored = $state(false);

  const linked = $derived(app.terms.filter((t) => t.occ.length));
  const unlinked = $derived(app.terms.filter((t) => !t.occ.length));
  const visible = $derived.by(() => {
    const f = filter.trim().toLowerCase();
    return (showUnlinked ? app.terms : linked).filter((t) => !f || t.label.toLowerCase().includes(f));
  });
  const linkCount = $derived(linked.reduce((n, t) => n + t.occ.length, 0));
  const autoCount = $derived(
    app.adv.entities.filter((e) => e.origin === 'auto').length + app.flatChapters.filter((f) => f.chapter.origin === 'auto').length,
  );

  function num(v: string, fallback?: number) {
    const n = parseInt(v, 10);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  }
  const flt = (v: string, fallback: number) => {
    const n = parseFloat(v);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  const preview = (t: Term | null) =>
    (app.previewAnchors = t ? [{ kind: 'pdf', page: t.block.page, rects: t.block.rects }, ...t.occ.map((o) => ({ kind: 'pdf' as const, ...o }))] : null);
  const KIND = { heading: 'H', bold: 'B', name: 'N' };
</script>

{#if !app.pdf}
  <p class="hint">Automatic links work on a PDF (scanned or not). Open the adventure's PDF first.</p>
{:else}
  <p class="hint">
    Finds words the book emphasises — <b>headings</b>, <b>bold</b> words and <code>Name-R-ABC-1</code> names — and links every
    other place where the same words appear. Hover a link to see the text around where it is emphasised.
  </p>

  <fieldset>
    <label>Pages <input type="number" min="1" max={app.pdf.numPages} value={s.start} onchange={(e) => app.setAnalysisSettings({ start: num(e.currentTarget.value, 1) })} /></label>
    <label>to <input type="number" min="1" max={app.pdf.numPages} placeholder={String(app.pdf.numPages)} value={s.end ?? ''} onchange={(e) => app.setAnalysisSettings({ end: num(e.currentTarget.value) })} /></label>
    <label title="A line whose letters are this many times taller than body text is a heading"
      >Heading ×<input type="number" step="0.05" min="1" max="4" value={s.headingFactor} onchange={(e) => app.setAnalysisSettings({ headingFactor: flt(e.currentTarget.value, 1.25) })} /></label
    >
    <label title="A word whose strokes are this many times thicker than the page's typical word is bold. Raise it if ordinary words are linked, lower it if bold names are missed."
      >Bold ×<input type="number" step="0.05" min="1" max="4" value={s.boldFactor} onchange={(e) => app.setAnalysisSettings({ boldFactor: flt(e.currentTarget.value, 1.45) })} /></label
    >
    <label><input type="checkbox" checked={s.names} onchange={(e) => app.setAnalysisSettings({ names: e.currentTarget.checked })} /> Name-R-ABC-1 names</label>
  </fieldset>

  <div class="actions">
    {#if app.linkJob}
      <span>{app.linkJob.phase}{app.linkJob.page ? ` p. ${app.linkJob.page}` : ''}</span>
      <progress max={app.linkJob.total} value={app.linkJob.done}></progress>
      <button onclick={() => app.cancelLinks()}>Stop</button>
    {:else}
      <button class="on" onclick={() => app.findLinks()}>{active ? 'Read missing pages' : 'Find links'}</button>
      {#if active}<span class="hint">{linked.length} terms · {linkCount} links</span>{/if}
    {/if}
  </div>
  {#if app.linkJob?.phase === 'OCR'}<p class="hint">OCR takes a few seconds per page; results are kept, so this is needed only once.</p>{/if}

  {#if active}
    <input class="filter" placeholder="Filter…" bind:value={filter} />
    <ul>
      {#each visible as t (t.id)}
        <!-- svelte-ignore a11y_mouse_events_have_key_events -->
        <li class:unlinked={!t.occ.length} onmouseover={() => preview(t)} onmouseleave={() => preview(null)}>
          <span class="kind" title={t.kind}>{KIND[t.kind]}</span>
          <button class="name" onclick={() => app.goToTerm(t.id)} onmouseenter={(ev) => app.showTermHover(t.id, ev.currentTarget)} onmouseleave={() => app.hideHover()}>{t.label}</button>
          <span class="n" title="Other places it appears">{t.occ.length}×</span>
          <span class="n">p.{t.def.page}</span>
          <button class="icon" title="Don't link this" onclick={() => app.ignoreTerm(t.id)}>✕</button>
        </li>
      {/each}
    </ul>
    {#if unlinked.length}
      <label class="opt"><input type="checkbox" bind:checked={showUnlinked} /> also show {unlinked.length} emphasised terms that appear only once</label>
    {/if}
    {#if s.ignore.length}
      <label class="opt"><input type="checkbox" bind:checked={showIgnored} /> {s.ignore.length} switched off</label>
      {#if showIgnored}
        <ul>
          {#each s.ignore as k (k)}
            <li><span class="name off">{k}</span><button class="icon" title="Link again" onclick={() => app.ignoreTerm(k, false)}>↺</button></li>
          {/each}
        </ul>
      {/if}
    {/if}
  {/if}

  {#if autoCount}
    <p class="hint old">
      This adventure has {autoCount} chapters/characters made by the earlier Analyze feature.
      <button onclick={() => confirm(`Remove ${autoCount} automatically created chapters and characters?`) && app.removeAutoDetected()}>Remove them</button>
    </p>
  {/if}
{/if}

<style>
  fieldset {
    border: 1px solid var(--line);
    border-radius: 6px;
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 0.8rem;
    padding: 0.5rem;
    margin: 0.5rem 0;
  }
  fieldset label {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.85rem;
  }
  input[type='number'] {
    width: 4.2rem;
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.4rem;
  }
  progress {
    flex: 1;
  }
  .filter {
    width: 100%;
    margin: 0.3rem 0;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  li {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.1rem 0.2rem;
    border-radius: 4px;
  }
  li:hover {
    background: var(--hover);
  }
  li.unlinked {
    opacity: 0.6;
  }
  .name {
    flex: 1;
    min-width: 0;
    text-align: left;
    background: none;
    border: none;
    padding: 0.15rem 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #8bbcff;
    cursor: pointer;
  }
  .name.off {
    color: var(--muted);
    cursor: default;
  }
  .kind {
    font-size: 0.65rem;
    font-weight: 700;
    border: 1px solid #1e7bff;
    color: #6aa8ff;
    border-radius: 3px;
    padding: 0 0.22rem;
  }
  .n {
    font-size: 0.75rem;
    color: var(--muted);
  }
  .opt {
    display: block;
    font-size: 0.8rem;
    color: var(--muted);
    margin-top: 0.4rem;
  }
  .old {
    margin-top: 1rem;
  }
</style>
