/** Which panes are shown and how wide they are; remembered in localStorage. */
export type Pane = 'chapters' | 'source' | 'panel';

interface LayoutData {
  show: Record<Pane, boolean>;
  /** widths in px of the side panes (the source pane takes what is left) */
  chaptersW: number;
  panelW: number;
  /** largest width (px) of a whole page when boxes are previewed: the box text size */
  boxPageW: number;
  /** edit mode (every editing control shown) or play mode (all of them hidden) */
  editing: boolean;
  /** accent colour: one of the security clearances (IR R O Y G B I V U) */
  tint: string;
  /** the one pane shown on a narrow (phone) screen */
  mobilePane: Pane;
}

const KEY = 'paradash.layout';
const DEFAULT: LayoutData = { show: { chapters: true, source: true, panel: true }, chaptersW: 240, panelW: 440, boxPageW: 1000, editing: true, tint: 'G', mobilePane: 'panel' };

function load(): LayoutData {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (v && typeof v === 'object') return { ...DEFAULT, ...v, show: { ...DEFAULT.show, ...v.show } };
  } catch {
    /* ignore */
  }
  return structuredClone(DEFAULT);
}

export const MIN_W = 140;
/** screens at most this wide show one pane at a time, with a bar at the bottom to switch */
export const NARROW_QUERY = '(max-width: 640px)';

class Layout {
  #d = $state<LayoutData>(typeof localStorage !== 'undefined' ? load() : structuredClone(DEFAULT));
  #narrow = $state(typeof matchMedia !== 'undefined' && matchMedia(NARROW_QUERY).matches);

  /** a phone-sized screen: one pane at a time and no editing */
  get narrow() {
    return this.#narrow;
  }
  get mobilePane() {
    return this.#d.mobilePane;
  }
  set mobilePane(p: Pane) {
    this.#d.mobilePane = p;
  }

  get show() {
    return this.#d.show;
  }
  get chaptersW() {
    return this.#d.chaptersW;
  }
  set chaptersW(w: number) {
    this.#d.chaptersW = Math.max(MIN_W, Math.round(w));
  }
  get panelW() {
    return this.#d.panelW;
  }
  set panelW(w: number) {
    this.#d.panelW = Math.max(MIN_W, Math.round(w));
  }

  get editing() {
    return this.#d.editing;
  }
  set editing(v: boolean) {
    this.#d.editing = v;
  }

  get tint() {
    return this.#d.tint;
  }
  set tint(v: string) {
    this.#d.tint = v;
  }

  get boxPageW() {
    return this.#d.boxPageW;
  }
  /** Makes box previews larger (factor > 1) or smaller. */
  zoomBoxes(factor: number) {
    this.#d.boxPageW = Math.min(4000, Math.max(300, Math.round(this.#d.boxPageW * factor)));
  }

  /** Toggles a pane; at least one pane always stays visible. */
  toggle(p: Pane) {
    const next = !this.#d.show[p];
    if (!next && Object.values(this.#d.show).filter(Boolean).length <= 1) return;
    this.#d.show[p] = next;
  }

  constructor() {
    if (typeof matchMedia !== 'undefined') {
      const mq = matchMedia(NARROW_QUERY);
      mq.addEventListener('change', () => (this.#narrow = mq.matches));
    }
    $effect.root(() => {
      $effect(() => {
        if (typeof document !== 'undefined') document.documentElement.dataset.tint = this.#d.tint;
      });
      $effect(() => {
        const s = JSON.stringify(this.#d);
        try {
          localStorage.setItem(KEY, s);
        } catch {
          /* ignore */
        }
      });
    });
  }
}

export const layout = new Layout();
