<script lang="ts">
  import { onMount } from 'svelte';
  import { app, type Tab } from './lib/state/app.svelte';
  import { downloadText, clearSaved } from './lib/state/persist';
  import type { PendingSelection } from './lib/selection';
  import { slugify } from './lib/pdf/pdf';
  import ChapterTree from './components/ChapterTree.svelte';
  import PdfViewer from './lib/pdf/PdfViewer.svelte';
  import PlayDashboard from './components/PlayDashboard.svelte';
  import EntitiesPanel from './components/EntitiesPanel.svelte';
  import XmlPanel from './components/XmlPanel.svelte';
  import { layout, MIN_W, type Pane } from './lib/state/layout.svelte';
  import HoverStack from './components/HoverStack.svelte';
  import BoxViewer from './components/BoxViewer.svelte';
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
        else throw new Error(`${f.name}: open a PDF or a .paradash.xml file`);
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
    ['xml', 'XML'],
  ];

  const PANES: [Pane, string, string][] = [
    ['chapters', 'Chapters', '☰'],
    ['source', 'PDF', '▤'],
    ['panel', 'Entities & play', '▦'],
  ];
  /** the pane that takes the remaining width */
  const flexPane = $derived<Pane>(layout.show.source ? 'source' : layout.show.panel ? 'panel' : 'chapters');
  let mainW = $state(1200);

  /** Dragging a divider: `which` is the side pane whose width it changes. */
  function startResize(ev: PointerEvent, which: 'chapters' | 'panel') {
    if (ev.button !== 0) return;
    ev.preventDefault();
    const el = ev.currentTarget as HTMLElement;
    el.setPointerCapture(ev.pointerId);
    const x0 = ev.clientX;
    const w0 = which === 'chapters' ? layout.chaptersW : layout.panelW;
    const other = which === 'chapters' ? (layout.show.panel && flexPane !== 'panel' ? layout.panelW : 0) : layout.show.chapters ? layout.chaptersW : 0;
    const max = Math.max(MIN_W, mainW - other - (flexPane === which ? 0 : MIN_W) - 12);
    const move = (e: PointerEvent) => {
      const dx = e.clientX - x0;
      const w = Math.min(max, which === 'chapters' ? w0 + dx : w0 - dx);
      if (which === 'chapters') layout.chaptersW = w;
      else layout.panelW = w;
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      document.body.classList.remove('resizing');
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    document.body.classList.add('resizing');
  }

  function ondrop(ev: DragEvent) {
    ev.preventDefault();
    openFiles(ev.dataTransfer?.files ?? null);
  }
</script>

<svelte:window ondragover={(e) => e.preventDefault()} {ondrop} />

<header class="top">
  <span class="logo" title="Paradash — The Computer is your friend">Paradash</span>
  <input class="title" bind:value={app.adv.title} readonly={!app.editing} aria-label="Adventure title" />
  <span class="spacer"></span>
  <span class="mode" role="group" aria-label="Mode">
    <button class:on={!app.editing} onclick={() => (app.editing = false)} title="Play mode: editing controls are hidden">▶ Play</button>
    <button class:on={app.editing} onclick={() => (app.editing = true)} title="Edit mode: draw boxes, edit chapters and entities">✎ Edit</button>
  </span>
  <span class="panes" role="group" aria-label="Panes">
    {#each PANES as [p, label, icon] (p)}
      <button class:on={layout.show[p]} onclick={() => layout.toggle(p)} title="{layout.show[p] ? 'Hide' : 'Show'} {label}">{icon} {label}</button>
    {/each}
  </span>
  <input bind:this={fileInput} type="file" accept=".xml,.pdf,application/pdf" multiple hidden onchange={(e) => openFiles(e.currentTarget.files)} />
  <button onclick={() => fileInput?.click()} disabled={busy} title="Open a PDF or an adventure XML file (or drop it on the page)">{busy ? '…' : 'Open'}</button>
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

<main bind:clientWidth={mainW}>
  {#if layout.show.chapters}
    <aside class="left" class:grow={flexPane === 'chapters'} style:width={flexPane === 'chapters' ? null : `${layout.chaptersW}px`}>
      <ChapterTree />
    </aside>
    {#if flexPane !== 'chapters'}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="split" title="Drag to resize" onpointerdown={(e) => startResize(e, 'chapters')}></div>
    {/if}
  {/if}
  <section class="center" class:gone={!layout.show.source}>
    {#if app.pdf}
      <PdfViewer onselect={(s) => (pending = s)} />
    {:else if !app.pdfMissing}
      <div class="empty">
        <p>Open the adventure's PDF to start: drop it here or use <button onclick={() => fileInput?.click()}>Open</button></p>
      </div>
    {/if}
  </section>
  {#if layout.show.panel}
    {#if layout.show.source}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="split" title="Drag to resize" onpointerdown={(e) => startResize(e, 'panel')}></div>
    {/if}
    <aside class="right" class:grow={flexPane === 'panel'} style:width={flexPane === 'panel' ? null : `${layout.panelW}px`}>
      <nav class="tabs">
        {#each TABS.filter(([t]) => app.editing || t !== 'xml') as [t, label] (t)}
          <button class:on={app.tab === t} onclick={() => (app.tab = t)}>
            {label}{#if t === 'play'}<span class="n">{app.inPlayEntities.length}</span>{/if}{#if t === 'entities'}<span class="n">{app.adv.entities.length}</span>{/if}
          </button>
        {/each}
      </nav>
      <div class="panel">
        {#if app.tab === 'play'}<PlayDashboard />
        {:else if app.tab === 'entities'}<EntitiesPanel />
        {:else}<XmlPanel />{/if}
      </div>
    </aside>
  {/if}
</main>

{#if pending && app.editing}
  <SelectionPopover sel={pending} onclose={() => (pending = null)} />
{/if}
<HoverStack />
<BoxViewer />

<style>
  .top {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.35rem 0.75rem;
    border-bottom: 1px solid var(--line);
    background: var(--bg);
  }
  /* the header stays quiet (grey) until the pointer is on it */
  .top:not(:hover) :is(.logo, button:not(.on), summary) {
    color: var(--muted);
    border-color: transparent;
  }
  .logo {
    font-variant: small-caps;
    letter-spacing: 0.06em;
    font-size: 1.05rem;
  }
  .title {
    background: transparent;
    border: 1px solid transparent;
    font-size: 1.05rem;
    font-weight: 600;
    min-width: 16rem;
  }
  .title:not([readonly]):hover,
  .title:not([readonly]):focus {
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
    display: flex;
    min-height: 0;
    min-width: 0;
  }
  .left,
  .right {
    flex: none;
    min-width: 0;
    min-height: 0;
  }
  .left.grow,
  .right.grow {
    flex: 1;
  }
  .left {
    padding: 0.6rem;
    overflow: auto;
  }
  .center {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }
  .center.gone {
    display: none;
  }
  .split {
    flex: none;
    width: 6px;
    cursor: col-resize;
    background: var(--line);
    border-left: 2px solid var(--bg, transparent);
    border-right: 2px solid var(--bg, transparent);
    touch-action: none;
  }
  .split:hover {
    background: var(--accent);
  }
  :global(body.resizing) {
    cursor: col-resize;
    user-select: none;
  }
  :global(body.resizing) :global(canvas) {
    pointer-events: none;
  }
  .panes,
  .mode {
    display: flex;
  }
  .mode button {
    border-radius: 0;
    margin-left: -1px;
    color: var(--muted);
  }
  .mode button:first-child {
    border-radius: 4px 0 0 4px;
  }
  .mode button:last-child {
    border-radius: 0 4px 4px 0;
  }
  .mode button.on {
    color: var(--on-accent);
    background: var(--accent);
    border-color: var(--accent);
    font-weight: 600;
  }
  .panes button {
    border-radius: 0;
    margin-left: -1px;
    color: var(--muted);
    font-size: 0.85rem;
  }
  .panes button:first-child {
    border-radius: 4px 0 0 4px;
  }
  .panes button:last-child {
    border-radius: 0 4px 4px 0;
  }
  .panes button.on {
    color: var(--fg);
    background: var(--hover);
  }
  .empty {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--muted);
  }
  .right {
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
    color: var(--fg);
  }
  .tabs button:not(.on) {
    color: var(--muted);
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
