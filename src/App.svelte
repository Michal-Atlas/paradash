<script lang="ts">
  import { onMount } from 'svelte';
  import { app, type Tab } from './lib/state/app.svelte';
  import { downloadText } from './lib/state/persist';
  import AdventureMenu from './components/AdventureMenu.svelte';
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
  import { Toolbar, DropdownMenu } from 'bits-ui';
  import { CLEARANCES } from './lib/model/types';

  const CLEARANCE_NAMES: Record<string, string> = {
    IR: 'Infrared', R: 'Red', O: 'Orange', Y: 'Yellow', G: 'Green', B: 'Blue', I: 'Indigo', V: 'Violet', U: 'Ultraviolet',
  };
  /** swatches for the tint menu (dark scheme, light scheme); the same colours as in app.css */
  const TINTS: Record<string, [string, string]> = {
    IR: ['#b4b4b4', '#4a4a4a'], R: ['#ff7b7b', '#c62828'], O: ['#ffad5c', '#c25400'], Y: ['#ffe066', '#8a6d00'], G: ['aquamarine', '#0f766e'],
    B: ['#7cc4ff', '#1864ab'], I: ['#a5adff', '#3b3fc4'], V: ['#d4a6ff', '#7b2cbf'], U: ['#f4f4f4', '#151515'],
  };

  let pending = $state<PendingSelection | null>(null);
  let fileInput = $state<HTMLInputElement>();
  let busy = $state(false);

  onMount(() => {
    app.init();
  });

  async function openFiles(files: FileList | null) {
    if (!files?.length) return;
    busy = true;
    try {
      for (const f of Array.from(files)) {
        if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') await app.attachPdf(f);
        else if (/\.xml$/i.test(f.name)) await app.openXml(await f.text());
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

  const OPEN_HINT = 'Open an adventure XML file (added to your adventures, or replacing the one it was exported from) or a PDF for this adventure; or drop it on the page';

  function exportXml() {
    downloadText(`${slugify(app.adv.title)}.paradash.xml`, app.exportXml());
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
  const MOBILE_LABEL: Record<Pane, string> = { chapters: 'Chapters', source: 'PDF', panel: 'Play' };
  const shownCount = $derived(PANES.filter(([p]) => layout.show[p]).length);
  /** the panes on screen: on a phone just the one picked in the bottom bar */
  const shown = $derived<Record<Pane, boolean>>(
    layout.narrow ? { chapters: layout.mobilePane === 'chapters', source: layout.mobilePane === 'source', panel: layout.mobilePane === 'panel' } : layout.show,
  );
  /** the pane that takes the remaining width */
  const flexPane = $derived<Pane>(shown.source ? 'source' : shown.panel ? 'panel' : 'chapters');
  /** the XML tab is only there in edit mode (a phone is never in edit mode) */
  const tab = $derived<Tab>(app.tab === 'xml' && !app.editing ? 'play' : app.tab);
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

  /** Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y) undo and redo, except while typing, where they act on the text */
  function onkeydown(ev: KeyboardEvent) {
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
    const t = ev.target as HTMLElement | null;
    if (t?.closest('input, textarea, select, [contenteditable]')) return;
    const k = ev.key.toLowerCase();
    if (k === 'z' && !ev.shiftKey) app.undo();
    else if ((k === 'z' && ev.shiftKey) || k === 'y') app.redo();
    else return;
    ev.preventDefault();
  }

  function ondrop(ev: DragEvent) {
    ev.preventDefault();
    openFiles(ev.dataTransfer?.files ?? null);
  }
</script>

<svelte:window ondragover={(e) => e.preventDefault()} {ondrop} {onkeydown} />

<header class="top" class:narrow={layout.narrow}>
  <span class="logo" title="Paradash — The Computer is your friend">Paradash</span>
  <AdventureMenu onopen={() => fileInput?.click()} />
  <input class="title" bind:value={app.adv.title} placeholder="Adventure title" title="Adventure title (click to rename)" aria-label="Adventure title" />
  <span class="spacer"></span>
  <input bind:this={fileInput} type="file" accept=".xml,.pdf,application/pdf" multiple hidden onchange={(e) => openFiles(e.currentTarget.files)} />
  <Toolbar.Root class="bar" aria-label="Paradash">
    {#if !layout.narrow}
    <div class="seg" role="group" aria-label="Mode">
      <Toolbar.Button
        class="mode"
        onclick={() => (app.editing = !app.editing)}
        title={app.editing ? 'Edit mode: click to switch to play mode (editing controls hidden)' : 'Play mode: click to switch to edit mode (draw boxes, edit chapters and entities)'}
      >
        {app.editing ? '✎ Edit' : '▶ Play'}
      </Toolbar.Button>
    </div>
    <div class="seg" role="group" aria-label="Panes">
      {#each PANES as [p, label, icon] (p)}
        {@const last = layout.show[p] && shownCount <= 1}
        <Toolbar.Button
          class={layout.show[p] ? 'on' : ''}
          aria-pressed={layout.show[p]}
          disabled={last}
          onclick={() => layout.toggle(p)}
          title={last ? `${label} is the only pane shown` : `${layout.show[p] ? 'Hide' : 'Show'} ${label}`}>{icon} {label}</Toolbar.Button
        >
      {/each}
    </div>
    {/if}
    <div class="seg" role="group" aria-label="History">
      <Toolbar.Button onclick={() => app.undo()} disabled={!app.canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">↶</Toolbar.Button>
      <Toolbar.Button onclick={() => app.redo()} disabled={!app.canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">↷</Toolbar.Button>
    </div>
    <div class="seg" role="group" aria-label="File">
      {#if !layout.narrow}
        <Toolbar.Button onclick={() => fileInput?.click()} disabled={busy} title={OPEN_HINT}>{busy ? '…' : 'Open'}</Toolbar.Button>
        <Toolbar.Button onclick={exportXml} title="Download adventure XML">Export</Toolbar.Button>
      {/if}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger title="More">
          {#snippet child({ props })}<Toolbar.Button {...props}>⋯</Toolbar.Button>{/snippet}
        </DropdownMenu.Trigger>
        <DropdownMenu.Content class="dropdown" align="end" sideOffset={4}>
          {#if layout.narrow}
            <!-- a phone has no room for these in the header -->
            <DropdownMenu.Item class="item" disabled={busy} onSelect={() => fileInput?.click()}>Open file…</DropdownMenu.Item>
            <DropdownMenu.Item class="item" onSelect={exportXml}>Export XML</DropdownMenu.Item>
            <DropdownMenu.Separator class="sep" />
          {/if}
          <DropdownMenu.Group>
            <DropdownMenu.GroupHeading class="heading">Tint (clearance)</DropdownMenu.GroupHeading>
            <DropdownMenu.RadioGroup class="tints" value={layout.tint} onValueChange={(v: string) => (layout.tint = v)}>
              {#each CLEARANCES as c (c)}
                <DropdownMenu.RadioItem class="tint" value={c} title="{CLEARANCE_NAMES[c]} clearance" closeOnSelect={false}>
                  <span class="sw" style:--sw-d={TINTS[c][0]} style:--sw-l={TINTS[c][1]}></span>{c}
                </DropdownMenu.RadioItem>
              {/each}
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Group>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </div>
  </Toolbar.Root>
</header>

{#if app.error}
  <div class="banner err">
    {app.error}
    <button class="icon" onclick={() => (app.error = null)}>✕</button>
  </div>
{/if}
{#if app.notice}
  <div class="banner note">
    {app.notice}
    <button class="icon" title="Dismiss" onclick={() => (app.notice = null)}>✕</button>
  </div>
{/if}
{#if app.pdfMissing}
  <div class="banner">
    This adventure uses the PDF <b>{app.adv.source.name}</b>, which isn't loaded in this browser.
    <button onclick={() => fileInput?.click()}>Attach PDF…</button>
  </div>
{/if}

<main bind:clientWidth={mainW} class:narrow={layout.narrow}>
  {#if shown.chapters}
    <aside class="left" class:grow={flexPane === 'chapters'} style:width={flexPane === 'chapters' ? null : `${layout.chaptersW}px`}>
      <ChapterTree />
    </aside>
    {#if flexPane !== 'chapters'}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="split" title="Drag to resize" onpointerdown={(e) => startResize(e, 'chapters')}></div>
    {/if}
  {/if}
  <section class="center" class:gone={!shown.source}>
    {#if app.pdf}
      <!-- a fresh viewer for each PDF, so it returns to that PDF's remembered place -->
      {#key app.pdf}<PdfViewer onselect={(s) => (pending = s)} />{/key}
    {:else if !app.pdfMissing}
      <div class="empty">
        <p>Open the adventure's PDF to start: drop it here or use <button onclick={() => fileInput?.click()}>Open</button></p>
      </div>
    {/if}
  </section>
  {#if shown.panel}
    {#if shown.source}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="split" title="Drag to resize" onpointerdown={(e) => startResize(e, 'panel')}></div>
    {/if}
    <aside class="right" class:grow={flexPane === 'panel'} style:width={flexPane === 'panel' ? null : `${layout.panelW}px`}>
      <nav class="tabs">
        {#each TABS.filter(([t]) => app.editing || t !== 'xml') as [t, label] (t)}
          <button class:on={tab === t} onclick={() => (app.tab = t)}>
            {label}{#if t === 'play'}<span class="n">{app.inPlayEntities.length}</span>{/if}{#if t === 'entities'}<span class="n">{app.adv.entities.length}</span>{/if}
          </button>
        {/each}
      </nav>
      <div class="panel">
        {#if tab === 'play'}<PlayDashboard />
        {:else if tab === 'entities'}<EntitiesPanel />
        {:else}<XmlPanel />{/if}
      </div>
    </aside>
  {/if}
</main>

{#if layout.narrow}
  <nav class="bottom" aria-label="Panes">
    {#each PANES as [p, label, icon] (p)}
      <button class:on={layout.mobilePane === p} aria-pressed={layout.mobilePane === p} onclick={() => (layout.mobilePane = p)}>
        <span class="ic">{icon}</span>{MOBILE_LABEL[p]}
      </button>
    {/each}
  </nav>
{/if}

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
  /* the header's button borders stay hidden until the pointer is on it */
  .top:not(:hover) :global(.seg) {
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
    flex: 0 1 26rem;
    min-width: 10rem;
  }
  .title:hover,
  .title:focus {
    border-color: var(--line);
  }
  .spacer {
    flex: 1;
  }
  /* a phone: no logo, and the title gives way to the buttons */
  .top.narrow {
    padding: 0.3rem 0.4rem;
    gap: 0.3rem;
  }
  .top.narrow .logo,
  .top.narrow .spacer {
    display: none;
  }
  .top.narrow .title {
    flex: 1 1 auto;
    min-width: 0;
  }
  .top.narrow :global(.seg) {
    border-color: var(--line);
  }
  .bottom {
    display: flex;
    border-top: 1px solid var(--line);
    background: var(--bg);
    padding-bottom: env(safe-area-inset-bottom);
  }
  .bottom button {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.1rem;
    border: none;
    border-radius: 0;
    border-top: 2px solid transparent;
    background: none;
    padding: 0.4rem 0 0.5rem;
    font-size: 0.85rem;
  }
  .bottom button.on {
    background: none;
    border-top-color: var(--accent);
    color: var(--accent);
  }
  .bottom .ic {
    font-size: 1.2rem;
    line-height: 1;
  }
  /* the mode button always shows the current mode */
  .top :global(.seg > .mode) {
    min-width: 4.6em;
    justify-content: center;
  }
  .banner {
    padding: 0.4rem 0.75rem;
    background: var(--warn-bg);
    border-bottom: 1px solid var(--warn);
    display: flex;
    gap: 0.6rem;
    align-items: center;
  }
  .banner.note {
    background: var(--note-bg);
    border-color: var(--accent);
    justify-content: space-between;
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
  .empty {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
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
  .n {
    font-size: 0.7em;
    margin-left: 0.3em;
  }
  .panel {
    overflow: auto;
    padding: 0.6rem 0.75rem;
    flex: 1;
  }
</style>
