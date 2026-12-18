<script lang="ts">
  import { onMount } from 'svelte';
  import { app, type Tab } from './lib/state/app.svelte';
  import { downloadText, clearSaved } from './lib/state/persist';
  import type { PendingSelection } from './lib/selection';
  import { slugify } from './lib/pdf/pdf';
  import ChapterTree from './components/ChapterTree.svelte';
  import TextSource from './components/TextSource.svelte';
  import PdfViewer from './lib/pdf/PdfViewer.svelte';
  import PlayDashboard from './components/PlayDashboard.svelte';
  import EntitiesPanel from './components/EntitiesPanel.svelte';
  import ChoicesEditor from './components/ChoicesEditor.svelte';
  import XmlPanel from './components/XmlPanel.svelte';
  import AnalyzePanel from './components/AnalyzePanel.svelte';
  import HoverCard from './components/HoverCard.svelte';
  import SelectionPopover from './components/SelectionPopover.svelte';

  let pending = $state<PendingSelection | null>(null);
  let fileInput = $state<HTMLInputElement>();
  let busy = $state(false);
  let menuOpen = $state(false);

  onMount(() => {
    app.init();
  });

  async function openFiles(files: FileList | null) {
    if (!files?.length) return;
    busy = true;
    try {
      for (const f of Array.from(files)) {
        if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') await app.attachPdf(f);
        else if (/\.xml$/i.test(f.name)) await app.loadXml(await f.text());
        else app.setText(await f.text(), f.name);
      }
      app.error = app.error?.startsWith('Note:') ? app.error : null;
    } catch (e) {
      app.error = String(e);
    } finally {
      busy = false;
      if (fileInput) fileInput.value = '';
    }
  }

  function exportXml() {
    downloadText(`${slugify(app.adv.title)}.paradash.xml`, app.exportXml());
  }

  async function reset(sample: boolean) {
    if (!confirm('Discard the current adventure? (Export it first if you want to keep it.)')) return;
    await clearSaved();
    if (sample) await app.loadSample();
    else app.newAdventure();
  }

  const TABS: [Tab, string][] = [
    ['play', 'Play'],
    ['entities', 'Entities'],
    ['choices', 'Choices'],
    ['analyze', 'Analyze'],
    ['xml', 'XML'],
  ];

  function ondrop(ev: DragEvent) {
    ev.preventDefault();
    openFiles(ev.dataTransfer?.files ?? null);
  }
</script>

<svelte:window ondragover={(e) => e.preventDefault()} {ondrop} />

<header class="top">
  <span class="logo" title="Paradash — The Computer is your friend">◉ Paradash</span>
  <input class="title" bind:value={app.adv.title} aria-label="Adventure title" />
  <span class="spacer"></span>
  <input bind:this={fileInput} type="file" accept=".xml,.pdf,.txt,.md,application/pdf,text/plain" multiple hidden onchange={(e) => openFiles(e.currentTarget.files)} />
  <button onclick={() => fileInput?.click()} disabled={busy} title="Open adventure XML, PDF, or text file (or drop it on the page)">{busy ? '…' : 'Open'}</button>
  <button onclick={() => app.setText('')} title="Paste adventure text">Paste text</button>
  <button onclick={exportXml} title="Download adventure XML">Export</button>
  <details class="menu" bind:open={menuOpen}>
    <summary>⋯</summary>
    <div>
      <button onclick={() => ((menuOpen = false), reset(false))}>New empty adventure</button>
      <button onclick={() => ((menuOpen = false), reset(true))}>Load sample adventure</button>
    </div>
  </details>
</header>

{#if app.error}
  <div class="banner err">
    {app.error}
    <button class="icon" onclick={() => (app.error = null)}>✕</button>
  </div>
{/if}
{#if app.pdfMissing}
  <div class="banner">
    This adventure uses the PDF <b>{app.adv.source.name}</b>, which isn't loaded in this browser.
    <button onclick={() => fileInput?.click()}>Attach PDF…</button>
  </div>
{/if}

<main>
  <aside class="left">
    <ChapterTree />
  </aside>
  <section class="center">
    {#if app.pdf}
      <PdfViewer onselect={(s) => (pending = s)} />
    {:else if !app.pdfMissing}
      <div class="textscroll"><TextSource onselect={(s) => (pending = s)} /></div>
    {/if}
  </section>
  <aside class="right">
    <nav class="tabs">
      {#each TABS as [t, label] (t)}
        <button class:on={app.tab === t} onclick={() => (app.tab = t)}>
          {label}{#if t === 'play'}<span class="n">{app.inPlayEntities.length}</span>{/if}{#if t === 'entities'}<span class="n">{app.adv.entities.length}</span>{/if}
        </button>
      {/each}
    </nav>
    <div class="panel">
      {#if app.tab === 'play'}<PlayDashboard />
      {:else if app.tab === 'entities'}<EntitiesPanel />
      {:else if app.tab === 'choices'}<ChoicesEditor />
      {:else if app.tab === 'analyze'}<AnalyzePanel />
      {:else}<XmlPanel />{/if}
    </div>
  </aside>
</main>

{#if pending}
  <SelectionPopover sel={pending} onclose={() => (pending = null)} />
{/if}
<HoverCard />

<style>
  .top {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.4rem 0.75rem;
    border-bottom: 2px solid var(--accent);
    background: var(--panel);
  }
  .logo {
    font-weight: 800;
    letter-spacing: 0.04em;
    color: var(--accent);
  }
  .title {
    background: transparent;
    border: 1px solid transparent;
    font-size: 1.05rem;
    font-weight: 600;
    min-width: 16rem;
  }
  .title:hover,
  .title:focus {
    border-color: var(--line);
  }
  .spacer {
    flex: 1;
  }
  .menu {
    position: relative;
  }
  .menu summary {
    list-style: none;
    cursor: pointer;
    padding: 0.25rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 4px;
  }
  .menu > div {
    position: absolute;
    right: 0;
    top: 110%;
    z-index: 50;
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    background: var(--panel);
    border: 1px solid var(--line);
    padding: 0.3rem;
    border-radius: 6px;
    white-space: nowrap;
  }
  .banner {
    padding: 0.4rem 0.75rem;
    background: var(--warn-bg);
    border-bottom: 1px solid var(--warn);
    display: flex;
    gap: 0.6rem;
    align-items: center;
  }
  .banner.err {
    background: var(--danger-bg);
    border-color: var(--danger);
    justify-content: space-between;
  }
  main {
    flex: 1;
    display: grid;
    grid-template-columns: minmax(12rem, 16rem) 1fr minmax(22rem, 30rem);
    min-height: 0;
  }
  .left {
    border-right: 1px solid var(--line);
    padding: 0.6rem;
    overflow: auto;
  }
  .center {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }
  .textscroll {
    overflow: auto;
    flex: 1;
  }
  .right {
    border-left: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .tabs {
    display: flex;
    border-bottom: 1px solid var(--line);
  }
  .tabs button {
    flex: 1;
    border: none;
    border-radius: 0;
    background: none;
    padding: 0.5rem;
    border-bottom: 2px solid transparent;
  }
  .tabs button.on {
    border-bottom-color: var(--accent);
    color: var(--accent);
    font-weight: 600;
  }
  .n {
    font-size: 0.7em;
    margin-left: 0.3em;
    color: var(--muted);
  }
  .panel {
    overflow: auto;
    padding: 0.6rem 0.75rem;
    flex: 1;
  }
</style>
