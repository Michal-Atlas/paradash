<script lang="ts">
  import { app } from '../state/app.svelte';
  import type { PendingSelection } from '../selection';
  import type { Rect } from '../model/types';
  import PdfPage from './PdfPage.svelte';

  let { onselect }: { onselect: (s: PendingSelection | null) => void } = $props();

  const doc = $derived(app.pdf!);
  let sizes = $state<{ w: number; h: number }[]>([]);
  let scroller = $state<HTMLDivElement>();
  let containerW = $state(800);
  let zoom = $state(1); // multiplier on fit-width
  let visible = $state<Set<number>>(new Set());

  $effect(() => {
    const d = doc;
    let stop = false;
    (async () => {
      const out: { w: number; h: number }[] = [];
      for (let i = 1; i <= d.numPages; i++) {
        const vp = (await d.getPage(i)).getViewport({ scale: 1 });
        out.push({ w: vp.width, h: vp.height });
      }
      if (!stop) sizes = out;
    })();
    return () => (stop = true);
  });

  const baseW = $derived(sizes.length ? Math.max(...sizes.map((s) => s.w)) : 612);
  const scale = $derived(Math.max(0.3, ((containerW - 140) / baseW) * zoom));

  $effect(() => {
    if (!scroller || !sizes.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        const next = new Set(visible);
        for (const e of entries) {
          const p = Number((e.target as HTMLElement).dataset.page);
          if (e.isIntersecting) next.add(p);
          else next.delete(p);
        }
        visible = next;
      },
      { root: scroller, rootMargin: '600px 0px' },
    );
    for (const el of scroller.querySelectorAll('.page')) io.observe(el);
    return () => io.disconnect();
  });

  // ------------------------------------------------------------ jumping
  $effect(() => {
    const j = app.jump;
    if (!j || j.anchor.kind !== 'pdf' || !scroller) return;
    const { page, rects } = j.anchor;
    const el = scroller.querySelector<HTMLElement>(`.page[data-page="${page}"]`);
    if (!el) return;
    const y = rects.length ? Math.min(...rects.map((r) => r.y)) : 0;
    scroller.scrollTo({ top: el.offsetTop + y * el.offsetHeight - 80, behavior: 'smooth' });
  });

  export function currentPage(): number {
    if (!scroller) return 1;
    const mid = scroller.scrollTop + scroller.clientHeight / 3;
    for (const el of scroller.querySelectorAll<HTMLElement>('.page'))
      if (el.offsetTop + el.offsetHeight > mid) return Number(el.dataset.page);
    return 1;
  }

  // ------------------------------------------------------------ selection & mentions

  function mergeRects(rects: Rect[]): Rect[] {
    const out: Rect[] = [];
    for (const r of rects.filter((r) => r.w > 0.002 && r.h > 0.002).sort((a, b) => a.y - b.y || a.x - b.x)) {
      const last = out[out.length - 1];
      if (last && Math.abs(last.y - r.y) < last.h * 0.5 && r.x <= last.x + last.w + 0.02) {
        const x1 = Math.max(last.x + last.w, r.x + r.w);
        const y1 = Math.max(last.y + last.h, r.y + r.h);
        last.x = Math.min(last.x, r.x);
        last.y = Math.min(last.y, r.y);
        last.w = x1 - last.x;
        last.h = y1 - last.y;
      } else out.push({ ...r });
    }
    return out;
  }

  function onmouseup(ev: MouseEvent) {
    const target = ev.target as HTMLElement;
    setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) {
        const m = target.closest<HTMLElement>('.pmention');
        if (m?.dataset.entity) app.openEntity(m.dataset.entity);
        return;
      }
      const range = sel.getRangeAt(0);
      const startEl = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement) as Element;
      const pageEl = startEl?.closest<HTMLElement>('.page');
      if (!pageEl || !scroller?.contains(pageEl)) return;
      const text = sel.toString();
      if (!text.trim()) return;
      const pb = pageEl.getBoundingClientRect();
      const rects = mergeRects(
        Array.from(range.getClientRects())
          .filter((r) => r.top < pb.bottom && r.bottom > pb.top)
          .map((r) => ({
            x: (Math.max(r.left, pb.left) - pb.left) / pb.width,
            y: (r.top - pb.top) / pb.height,
            w: (Math.min(r.right, pb.right) - Math.max(r.left, pb.left)) / pb.width,
            h: r.height / pb.height,
          })),
      );
      const box = range.getBoundingClientRect();
      onselect({
        text,
        anchor: { kind: 'pdf', page: Number(pageEl.dataset.page), rects },
        x: box.left + box.width / 2,
        y: Math.min(box.bottom, window.innerHeight - 80),
      });
    });
  }

  function onmouseover(ev: MouseEvent) {
    const m = (ev.target as HTMLElement).closest<HTMLElement>('.pmention');
    if (m?.dataset.entity) app.showHover(m.dataset.entity, m);
  }
  function onmouseout(ev: MouseEvent) {
    if ((ev.target as HTMLElement).closest('.pmention')) app.hideHover();
  }
</script>

<div class="toolbar">
  <button onclick={() => (zoom = Math.max(0.3, zoom - 0.15))} title="Zoom out">−</button>
  <span>{Math.round(zoom * 100)}%</span>
  <button onclick={() => (zoom = Math.min(4, zoom + 0.15))} title="Zoom in">+</button>
  <button onclick={() => (zoom = 1)} title="Fit width">Fit</button>
  <span class="muted">{doc.numPages} pages · select text to create entities</span>
</div>
<!-- svelte-ignore a11y_no_static_element_interactions -->
<!-- svelte-ignore a11y_mouse_events_have_key_events -->
<div class="scroller" bind:this={scroller} bind:clientWidth={containerW} {onmouseup} {onmouseover} {onmouseout}>
  {#each sizes as s, i (i)}
    <PdfPage {doc} pageNo={i + 1} {scale} width={Math.floor(s.w * scale)} height={Math.floor(s.h * scale)} visible={visible.has(i + 1)} />
  {/each}
</div>

<style>
  .toolbar {
    display: flex;
    gap: 0.4rem;
    align-items: center;
    padding: 0.3rem 0.6rem;
    border-bottom: 1px solid var(--line);
    font-size: 0.85rem;
  }
  .muted {
    color: var(--muted);
    margin-left: 0.6rem;
  }
  .scroller {
    flex: 1;
    overflow: auto;
    padding: 16px 70px 40vh;
    background: var(--pdf-bg);
  }
</style>
