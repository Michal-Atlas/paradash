<script lang="ts">
  import { linkify } from '../lib/linker/linkify';
  import { app } from '../lib/state/app.svelte';
  import { textOffset, type PendingSelection } from '../lib/selection';
  import EntityLink from './EntityLink.svelte';

  let { onselect }: { onselect: (s: PendingSelection | null) => void } = $props();

  let root = $state<HTMLElement>();
  let draft = $state('');
  const text = $derived(app.adv.source.text ?? '');

  type Piece = { text: string; entityId?: string; anchorOf?: string; anchorStart?: boolean };

  /** linkified segments, further split at entity-anchor boundaries so anchored passages can be shaded */
  const pieces = $derived.by((): Piece[] => {
    const ranges: { start: number; end: number; id: string }[] = [];
    for (const e of app.adv.entities)
      for (const a of e.anchors) if (a.kind === 'text' && a.end > a.start) ranges.push({ start: a.start, end: a.end, id: e.id });
    ranges.sort((a, b) => a.start - b.start);
    const owner = (pos: number) => ranges.find((r) => r.start <= pos && pos < r.end);
    const cuts = new Set<number>(ranges.flatMap((r) => [r.start, r.end]));
    const out: Piece[] = [];
    let pos = 0;
    for (const seg of linkify(text, app.matcher)) {
      const end = pos + seg.text.length;
      let s = pos;
      const inner = [...cuts].filter((c) => c > pos && c < end).sort((a, b) => a - b);
      for (const c of [...inner, end]) {
        const o = owner(s);
        out.push({ text: text.slice(s, c), entityId: seg.entityId, anchorOf: o?.id, anchorStart: o?.start === s });
        s = c;
      }
      pos = end;
    }
    return out;
  });

  function nodeAt(offset: number): [Node, number] | null {
    if (!root) return null;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let acc = 0;
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const len = n.textContent!.length;
      if (acc + len >= offset) return [n, offset - acc];
      acc += len;
    }
    return null;
  }

  $effect(() => {
    const j = app.jump;
    if (!j || j.anchor.kind !== 'text' || !root) return;
    const a = nodeAt(j.anchor.start);
    const b = nodeAt(j.anchor.end);
    if (!a || !b) return;
    const r = document.createRange();
    r.setStart(...a);
    r.setEnd(...b);
    (a[0].parentElement as HTMLElement).scrollIntoView({ block: 'center', behavior: 'smooth' });
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
  });

  function onmouseup() {
    setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !root || !sel.rangeCount) return;
      const r = sel.getRangeAt(0);
      if (!root.contains(r.commonAncestorContainer)) return;
      const start = textOffset(root, r.startContainer, r.startOffset);
      const end = textOffset(root, r.endContainer, r.endOffset);
      const str = text.slice(start, end);
      if (!str.trim()) return;
      const box = r.getBoundingClientRect();
      onselect({ text: str, anchor: { kind: 'text', start, end }, x: box.left + box.width / 2, y: box.bottom });
    });
  }

  function loadDraft() {
    app.setText(draft);
    draft = '';
  }
</script>

{#if app.adv.source.kind !== 'text' || !text}
  <div class="paste">
    <h2>Paste adventure text</h2>
    <p>Paste the adventure here (or open a PDF from the toolbar). Then select passages to turn them into entities.</p>
    <textarea bind:value={draft} rows="18" placeholder="Paste text…"></textarea>
    <button disabled={!draft.trim()} onclick={loadDraft}>Use this text</button>
  </div>
{:else}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <article class="source" bind:this={root} {onmouseup}>{#each pieces as p, i (i)}{#if p.anchorOf}<mark
          class="anchored"
          class:sel={p.anchorOf === app.selectedEntityId}
          data-label={p.anchorStart ? '▸ ' + (app.entity(p.anchorOf)?.name ?? '') : undefined}
          >{#if p.entityId}<EntityLink id={p.entityId}>{p.text}</EntityLink>{:else}{p.text}{/if}</mark
        >{:else if p.entityId}<EntityLink id={p.entityId}>{p.text}</EntityLink>{:else}{p.text}{/if}{/each}</article>
{/if}

<style>
  .paste {
    padding: 1rem 2rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    max-width: 60rem;
  }
  textarea {
    width: 100%;
    font-family: var(--mono);
  }
  .source {
    white-space: pre-wrap;
    padding: 1.25rem 2rem 30vh;
    max-width: 52rem;
    line-height: 1.6;
    font-family: var(--serif);
    font-size: 1.02rem;
  }
  mark.anchored {
    background: var(--anchor-bg);
    color: inherit;
    border-radius: 2px;
  }
  mark.anchored.sel {
    background: var(--anchor-sel-bg);
  }
  mark[data-label]::before {
    content: attr(data-label);
    font-family: var(--sans);
    font-size: 0.7em;
    color: var(--accent);
    margin-right: 0.3em;
    user-select: none;
  }
</style>
