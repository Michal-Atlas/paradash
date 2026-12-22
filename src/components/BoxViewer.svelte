<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import { drawTurned, pageSize, renderRegion, rotatedSize, unionRect, BOX_PAD } from '../lib/pdf/pdf';

  /** Full-screen view of one PDF box, rendered sharp at the size of the window. */
  const fs = $derived(app.fullscreen);
  const a = $derived(fs ? fs.anchors[fs.index] : undefined);
  let canvas = $state<HTMLCanvasElement>();
  let vw = $state(0);
  let vh = $state(0);
  let loading = $state(false);

  $effect(() => {
    const doc = app.pdf;
    if (!a || a.kind !== 'pdf' || !doc || !canvas || !vw || !vh) return;
    const anchor = a;
    const c = canvas;
    const W = vw, H = vh;
    let stale = false;
    loading = true;
    (async () => {
      const ps = await pageSize(doc, anchor.page);
      const u = anchor.rects.length ? unionRect(anchor.rects) : { x: 0, y: 0, w: 1, h: 1 };
      const w = Math.min(1, u.w + 2 * BOX_PAD) * ps.w;
      const h = Math.min(1, u.h + 2 * BOX_PAD) * ps.h;
      const deg = anchor.rotate ?? 0;
      const [bw, bh] = rotatedSize(w, h, deg);
      const fit = Math.min(W / bw, H / bh); // CSS px per PDF point
      const dpr = window.devicePixelRatio || 1;
      const src = await renderRegion(doc, anchor.page, anchor.rects, Math.min(fit * dpr, 12));
      if (stale) return;
      drawTurned(src, c, deg, bw * fit, bh * fit);
      loading = false;
    })().catch((e) => console.warn('full-screen render failed', e));
    return () => (stale = true);
  });

  function step(d: number) {
    if (!fs || fs.anchors.length < 2) return;
    app.fullscreen = { ...fs, index: (fs.index + d + fs.anchors.length) % fs.anchors.length };
  }
  const close = () => (app.fullscreen = null);
  function showInPdf() {
    const target = a;
    if (!target) return;
    close();
    app.goTo(target);
  }

  function onkeydown(ev: KeyboardEvent) {
    if (!fs) return;
    if (ev.key === 'Escape') close();
    else if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown' || ev.key === 'PageDown') step(1);
    else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' || ev.key === 'PageUp') step(-1);
    else return;
    ev.preventDefault();
  }
</script>

<svelte:window {onkeydown} />

{#if fs && a && a.kind === 'pdf'}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="viewer" role="dialog" tabindex="-1" aria-modal="true" aria-label="Box, full screen" onclick={(e) => e.target === e.currentTarget && close()}>
    <header>
      <span>p. {a.page}{#if fs.anchors.length > 1}{' · '}box {fs.index + 1} of {fs.anchors.length}{/if}{#if loading}{' · …'}{/if}</span>
      <span class="spacer"></span>
      {#if fs.anchors.length > 1}
        <button onclick={() => step(-1)} title="Previous box (←)">‹</button>
        <button onclick={() => step(1)} title="Next box (→)">›</button>
      {/if}
      <button onclick={showInPdf} title="Close and scroll the PDF to this box">⤴ Show in PDF</button>
      <button onclick={close} title="Close (Esc)">✕</button>
    </header>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="stage" bind:clientWidth={vw} bind:clientHeight={vh} onclick={(e) => e.target === e.currentTarget && close()}>
      <canvas bind:this={canvas}></canvas>
    </div>
  </div>
{/if}

<style>
  .viewer {
    position: fixed;
    inset: 0;
    z-index: 2000;
    background: rgb(10 10 12 / 0.97);
    display: flex;
    flex-direction: column;
  }
  header {
    display: flex;
    gap: 0.4rem;
    align-items: center;
    padding: 0.4rem 0.75rem;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .spacer {
    flex: 1;
  }
  .stage {
    flex: 1;
    min-height: 0;
    margin: 0 1.5rem 1.5rem;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  canvas {
    display: block;
    box-shadow: 0 4px 30px rgb(0 0 0 / 0.6);
  }
</style>
