<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import AnchorPreview from './AnchorPreview.svelte';
  import type { AnalysisResult } from '../lib/analysis/detect';

  const s = $derived(app.analysisSettings);
  let assignExisting = $state(true);
  let message = $state('');

  type LocRow = { on: boolean; title: string; parentId: string };
  type CharRow = { on: boolean; name: string };
  let locRows = $state<Record<string, LocRow>>({});
  let charRows = $state<Record<string, CharRow>>({});
  let open = $state<string | null>(null);

  // (re)build the review rows when a new analysis arrives; keep edits for keys seen before
  let seen: AnalysisResult | null = null;
  $effect(() => {
    const res = app.analysis;
    if (!res || res === seen) return;
    seen = res;
    const lr: Record<string, LocRow> = {};
    for (const l of res.locations) lr[l.key] = locRows[l.key] ?? { on: !l.spanning, title: l.title, parentId: l.parentId ?? '' };
    const cr: Record<string, CharRow> = {};
    for (const c of res.characters) cr[c.key] = charRows[c.key] ?? { on: true, name: c.name };
    locRows = lr;
    charRows = cr;
  });

  const res = $derived(app.analysis);
  const nLoc = $derived(Object.values(locRows).filter((r) => r.on).length);
  const nChar = $derived(Object.values(charRows).filter((r) => r.on).length);
  const autoCount = $derived(
    app.adv.entities.filter((e) => e.origin === 'auto').length + app.flatChapters.filter((f) => f.chapter.origin === 'auto').length,
  );
  const userChapters = $derived(app.flatChapters.filter((f) => f.chapter.origin !== 'auto'));
  const locTitle = (key: string) => locRows[key]?.title ?? key;
  const existingMentionCount = $derived(res ? Object.keys(res.existingMentions).length : 0);

  function num(v: string, fallback?: number) {
    const n = parseInt(v, 10);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  }

  function accept() {
    if (!res) return;
    const sum = app.acceptAnalysis({
      locations: new Map(
        Object.entries(locRows)
          .filter(([, r]) => r.on && r.title.trim())
          .map(([k, r]) => [k, { title: r.title.trim(), parentId: r.parentId || undefined }]),
      ),
      characters: new Map(
        Object.entries(charRows)
          .filter(([, r]) => r.on && r.name.trim())
          .map(([k, r]) => [k, { name: r.name.trim() }]),
      ),
      assignExisting,
    });
    if (sum)
      message = `Added ${sum.chaptersCreated} locations and ${sum.entitiesCreated} characters; updated ${sum.chaptersUpdated} locations and ${sum.entitiesUpdated} entities.`;
  }

  function removeAuto() {
    if (!confirm(`Remove all ${autoCount} automatically detected locations and characters (including your notes on them)?`)) return;
    const r = app.removeAutoDetected();
    message = `Removed ${r.chapters} locations and ${r.entities} characters.`;
  }

  function setAll(rows: Record<string, { on: boolean }>, on: boolean) {
    for (const r of Object.values(rows)) r.on = on;
  }

  const preview = {
    enter: (anchors: import('../lib/model/types').Anchor[]) => (app.previewAnchors = anchors),
    leave: () => (app.previewAnchors = null),
  };
</script>

{#if !app.pdf}
  <p class="hint">Analysis works on a PDF source (scanned or not). Open the adventure's PDF first.</p>
{:else}
  <p class="hint">
    Reads the pages (OCR for scans), works out the columns, and suggests <b>locations</b> (the large headings; untick the ones
    that aren't places) as subchapters and <b>characters</b> named like <code>Name-R-ABC-1</code> with their descriptions.
    Nothing changes until you accept.
  </p>

  <fieldset>
    <label>From page <input type="number" min="1" max={app.pdf.numPages} value={s.start} onchange={(e) => app.setAnalysisSettings({ start: num(e.currentTarget.value, 1) })} /></label>
    <label>to <input type="number" min="1" max={app.pdf.numPages} placeholder={String(app.pdf.numPages)} value={s.end ?? ''} onchange={(e) => app.setAnalysisSettings({ end: num(e.currentTarget.value) })} /></label>
    <label
      >Columns
      <select value={String(s.columns)} onchange={(e) => app.setAnalysisSettings({ columns: e.currentTarget.value === 'auto' ? 'auto' : (Number(e.currentTarget.value) as 1 | 2 | 3) })}>
        <option value="auto">auto</option>
        <option value="1">1</option>
        <option value="2">2</option>
        <option value="3">3</option>
      </select>
    </label>
    <label title="A line this many times taller than body text counts as a heading"
      >Heading size ×
      <input type="number" step="0.05" min="1" max="4" value={s.headingFactor} onchange={(e) => app.setAnalysisSettings({ headingFactor: parseFloat(e.currentTarget.value) || 1.25 })} />
    </label>
    <label title="Also link “Randalf” on its own (can link the wrong thing if names are common words)">
      <input type="checkbox" checked={s.bareNames} onchange={(e) => app.setAnalysisSettings({ bareNames: e.currentTarget.checked })} /> link bare first names
    </label>
  </fieldset>

  <div class="actions">
    {#if app.analysisJob}
      <span>{app.analysisJob.phase}{app.analysisJob.page ? ` page ${app.analysisJob.page}` : ''}</span>
      <progress max={app.analysisJob.total} value={app.analysisJob.done}></progress>
      <button onclick={() => app.cancelAnalysis()}>Stop</button>
    {:else}
      <button class="on" onclick={() => ((message = ''), app.analyze())}>{res ? 'Analyze again' : 'Analyze'}</button>
      {#if res}<button onclick={() => app.redetect()} title="Re-run detection with the current settings without re-reading pages">Re-detect</button>{/if}
      {#if Object.keys(app.layouts).length}
        <label><input type="checkbox" bind:checked={app.showLayout} /> show layout on pages</label>
      {/if}
    {/if}
  </div>
  {#if app.analysisJob?.phase.includes('OCR')}<p class="hint">OCR takes a few seconds per page; results are saved, so the next run is fast.</p>{/if}

  {#if message}<p class="msg">{message}</p>{/if}

  {#if res}
    <h3>
      Locations <span class="n">{res.locations.length}</span>
      <span class="sp"></span>
      <button class="icon" onclick={() => setAll(locRows, true)}>all</button><button class="icon" onclick={() => setAll(locRows, false)}>none</button>
    </h3>
    {#if !res.locations.length}<p class="hint">No location headings found. Try a lower heading size, or check the layout overlay.</p>{/if}
    {#each res.locations as l (l.key)}
      {@const row = locRows[l.key]}
      {#if row}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="row" class:off={!row.on} onmouseenter={() => preview.enter(l.anchors)} onmouseleave={preview.leave}>
          <input type="checkbox" bind:checked={row.on} />
          <input class="name" bind:value={row.title} />
          <select bind:value={row.parentId} title="Parent chapter" disabled={!!l.existingId}>
            <option value="">(top level)</option>
            {#each userChapters as f (f.chapter.id)}<option value={f.chapter.id}>{'  '.repeat(f.depth)}{f.chapter.title}</option>{/each}
          </select>
          <button class="icon" title="Show on page" onclick={() => app.goTo(l.headingAnchors[0] ?? l.anchors[0])}>p.{l.page}</button>
          {#if l.existingId}<span class="badge" title="A chapter with this title exists and will be updated">update</span>{/if}
          {#if l.spanning}<span class="badge" title="Spans the full page width — probably a chapter title rather than a location">title?</span>{/if}
        </div>
      {/if}
    {/each}

    <h3>
      Characters <span class="n">{res.characters.length}</span>
      <span class="sp"></span>
      <button class="icon" onclick={() => setAll(charRows, true)}>all</button><button class="icon" onclick={() => setAll(charRows, false)}>none</button>
    </h3>
    {#if !res.characters.length}<p class="hint">No <code>Name-R-ABC-1</code> names found in the text.</p>{/if}
    {#each res.characters as c (c.key)}
      {@const row = charRows[c.key]}
      {#if row}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="char" class:off={!row.on} onmouseenter={() => preview.enter(c.anchors)} onmouseleave={preview.leave}>
          <div class="row">
            <input type="checkbox" bind:checked={row.on} />
            <input class="name" bind:value={row.name} />
            <span class="cl" title="Clearance">{c.clearance}</span>
            <span class="hint" title="Mentions (full and short form)">{c.mentions}×</span>
            {#if c.existingId}<span class="badge" title="Matches an existing entity, which will be updated">update</span>{/if}
            <button class="icon" title="Description" onclick={() => (open = open === c.key ? null : c.key)}>{open === c.key ? '▾' : '▸'}</button>
          </div>
          <div class="sub">
            {#if c.locations.length}in {c.locations.map(locTitle).join(', ')}{:else}<i>not in any detected location</i>{/if}
            · aliases: {c.aliases.join(', ')}
          </div>
          {#if open === c.key}
            <p class="desc">{c.description}</p>
            {#each c.anchors as a, i (i)}<AnchorPreview anchor={a} maxW={330} maxH={260} />{/each}
          {:else}
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
            <p class="desc short" onclick={() => (open = c.key)}>{c.description}</p>
          {/if}
        </div>
      {/if}
    {/each}

    <div class="footer">
      {#if existingMentionCount}
        <label title="Put your own (non-detected) entities into the detected locations where their names appear">
          <input type="checkbox" bind:checked={assignExisting} /> also put {existingMentionCount} existing entities into locations that mention them
        </label>
      {/if}
      <button class="on" disabled={!nLoc && !nChar && !assignExisting} onclick={accept}>Accept {nLoc} locations, {nChar} characters</button>
    </div>
  {/if}

  {#if autoCount}
    <div class="footer">
      <button class="danger" onclick={removeAuto}>Remove auto-detected items ({autoCount})</button>
    </div>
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
    flex-wrap: wrap;
    margin-bottom: 0.4rem;
  }
  .actions label {
    font-size: 0.85rem;
  }
  progress {
    flex: 1;
  }
  h3 {
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
    font-size: 0.95rem;
    margin: 0.9rem 0 0.3rem;
    border-bottom: 1px solid var(--line);
    padding-bottom: 0.2rem;
  }
  .sp {
    flex: 1;
  }
  .n {
    color: var(--muted);
    font-size: 0.8em;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.15rem 0;
  }
  .row:hover,
  .char:hover {
    background: var(--hover);
  }
  .name {
    flex: 1;
    min-width: 0;
  }
  select {
    max-width: 9rem;
  }
  .off {
    opacity: 0.5;
  }
  .char {
    border-bottom: 1px solid var(--line);
    padding: 0.2rem 0 0.35rem;
  }
  .sub {
    font-size: 0.75rem;
    color: var(--muted);
    margin-left: 1.6rem;
  }
  .desc {
    font-family: var(--serif);
    font-size: 0.85rem;
    margin: 0.2rem 0 0.2rem 1.6rem;
    white-space: pre-line;
  }
  .desc.short {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    cursor: pointer;
    color: var(--muted);
  }
  .cl {
    font-size: 0.75rem;
    font-weight: 700;
    border: 1px solid var(--line);
    border-radius: 3px;
    padding: 0 0.3rem;
  }
  .badge {
    font-size: 0.7rem;
    background: var(--note-bg);
    border-radius: 3px;
    padding: 0 0.3rem;
  }
  .footer {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    margin-top: 0.8rem;
    position: sticky;
    bottom: 0;
    background: var(--panel);
    padding: 0.4rem 0;
  }
  .footer label {
    font-size: 0.85rem;
  }
  .msg {
    background: var(--note-bg);
    padding: 0.3rem 0.5rem;
    border-radius: 4px;
  }
</style>
