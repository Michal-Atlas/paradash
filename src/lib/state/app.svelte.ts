import { buildMatcher, type Matcher } from '../linker/matcher';
import { activeVariants, flattenChapters, indentChapter, inPlay, moveChapterTo, outdentChapter, type DropPlace } from '../model/conditions';
import { emptyAdventure, newEntity, type Adventure, type Anchor, type Chapter, type Entity } from '../model/types';
import { parseAdventure, serializeAdventure } from '../model/xml';
import { openPdf, outlineToChapters, slugify, type PDFDocumentProxy } from '../pdf/pdf';
import { layout } from './layout.svelte';
import { forgetOcr, loadPdf, loadSavedXml, savePdf, saveXml, sha256Hex } from './persist';

export type Tab = 'play' | 'entities' | 'choices' | 'xml';

export type HoverItem = { kind: 'entity'; id: string };

/** One open hover card; cards opened from links inside a card stack on top of it. */
export interface HoverState {
  item: HoverItem;
  rect: { left: number; top: number; bottom: number; right: number };
  anchor: Element;
}

function uniqueId(base: string, taken: Iterable<string>): string {
  const set = new Set(taken);
  let id = base;
  for (let i = 2; set.has(id); i++) id = `${base}-${i}`;
  return id;
}

class AppState {
  adv = $state<Adventure>(emptyAdventure());
  pdf = $state.raw<PDFDocumentProxy | null>(null);
  /** true when the adventure references a PDF that is not loaded */
  pdfMissing = $derived(this.adv.source.kind === 'pdf' && !this.pdf);
  tab = $state<Tab>('play');
  selectedEntityId = $state<string | null>(null);
  /** open hover cards, bottom first */
  hovers = $state.raw<HoverState[]>([]);
  /** entity of the topmost entity card (highlighted on the page) */
  hoverEntityId = $derived(this.hovers.findLast((h) => h.item.kind === 'entity')?.item.id ?? null);
  /** Source viewers watch this to scroll; nonce forces re-trigger. */
  jump = $state<{ anchor: Anchor; nonce: number } | null>(null);
  error = $state<string | null>(null);
  /** box shown full screen (with the boxes it can step through) */
  fullscreen = $state.raw<{ anchors: Anchor[]; index: number } | null>(null);
  loaded = $state(false);

  entityById = $derived(new Map(this.adv.entities.map((e) => [e.id, e])));
  matcher: Matcher = $derived(buildMatcher(this.adv.entities));
  flatChapters = $derived(flattenChapters(this.adv.chapters));
  chapterById = $derived(new Map(this.flatChapters.map((f) => [f.chapter.id, f.chapter])));
  inPlayEntities = $derived(this.adv.entities.filter((e) => inPlay(e, this.adv)));

  /** entity that Shift+drawn boxes are added to (the last one a box was added to or created for) */
  boxTargetId = $state<string | null>(null);

  #saveTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    $effect.root(() => {
      $effect(() => {
        if (!this.loaded) return;
        const xml = serializeAdventure(this.adv);
        clearTimeout(this.#saveTimer);
        this.#saveTimer = setTimeout(() => saveXml(xml).catch((e) => (this.error = String(e))), 400);
      });
    });
  }

  async init() {
    forgetOcr().catch(() => {});
    try {
      const xml = await loadSavedXml();
      if (xml) await this.loadXml(xml);
      else await this.loadSample();
    } catch (e) {
      this.error = `Could not restore saved adventure: ${e}`;
    }
    this.loaded = true;
  }

  async loadSample() {
    const res = await fetch(import.meta.env.BASE_URL + 'sample.paradash.xml');
    await this.loadXml(await res.text());
  }

  async loadXml(xml: string) {
    const adv = parseAdventure(xml);
    this.adv = adv;
    this.selectedEntityId = null;
    this.setPdf(null);
    if (adv.source.kind === 'pdf' && adv.source.sha256) {
      const bytes = await loadPdf(adv.source.sha256);
      if (bytes) await this.setPdf(await openPdf(bytes), adv.source.sha256);
    }
  }

  async setPdf(doc: PDFDocumentProxy | null, sha?: string) {
    this.pdf = doc;
    void sha;
  }

  newAdventure() {
    this.adv = emptyAdventure();
    this.setPdf(null);
    this.selectedEntityId = null;
  }

  exportXml(): string {
    return serializeAdventure(this.adv);
  }

  async attachPdf(file: File) {
    const bytes = await file.arrayBuffer();
    const sha = await sha256Hex(bytes);
    const doc = await openPdf(bytes);
    await savePdf(sha, bytes);
    const src = this.adv.source;
    if (src.kind === 'pdf' && src.sha256 && src.sha256 !== sha && this.adv.entities.length) {
      this.error = `Note: this PDF differs from the one the adventure was made with (${src.name}). Anchors may be off.`;
    }
    this.adv.source = { kind: 'pdf', name: file.name, sha256: sha };
    await this.setPdf(doc, sha);
    if (this.adv.title === 'Untitled adventure') this.adv.title = file.name.replace(/\.pdf$/i, '');
    if (!this.adv.chapters.length) {
      const chapters = await outlineToChapters(doc, new Set());
      if (chapters.length) this.adv.chapters = chapters;
    }
  }

  async importOutline() {
    if (!this.pdf) return;
    const chapters = await outlineToChapters(this.pdf, new Set(this.chapterById.keys()));
    this.adv.chapters.push(...chapters);
  }

  setText(text: string, name = 'pasted text') {
    this.adv.source = { kind: 'text', name, text };
    this.setPdf(null);
  }

  // ------------------------------------------------------------ entities

  entity(id: string | null | undefined): Entity | undefined {
    return id ? this.entityById.get(id) : undefined;
  }

  addEntity(partial: Partial<Entity> & { name: string }): Entity {
    const id = uniqueId(slugify(partial.name), this.entityById.keys());
    const cur = this.adv.session.current;
    const e = newEntity({ chapters: cur ? [cur] : [], ...partial, id });
    this.adv.entities.push(e);
    if (e.anchors.length) this.boxTargetId = e.id;
    return this.adv.entities[this.adv.entities.length - 1];
  }

  deleteEntity(id: string) {
    this.adv.entities = this.adv.entities.filter((e) => e.id !== id);
    if (this.selectedEntityId === id) this.selectedEntityId = null;
    if (this.boxTargetId === id) this.boxTargetId = null;
  }

  openEntity(id: string) {
    this.selectedEntityId = id;
    this.tab = 'entities';
    this.closeHovers();
  }

  /** Shows a box full screen; ‹ › step through `group` (e.g. all boxes of the entity). */
  openFullscreen(anchor: Anchor, group: Anchor[] = [anchor]) {
    const pdf: Anchor[] = group.filter((a) => a.kind === 'pdf');
    this.closeHovers();
    this.fullscreen = { anchors: pdf, index: Math.max(0, pdf.indexOf(anchor)) };
  }

  goTo(anchor: Anchor) {
    layout.show.source = true;
    this.jump = { anchor, nonce: (this.jump?.nonce ?? 0) + 1 };
  }

  activeVariants(e: Entity) {
    return activeVariants(e, this.adv);
  }

  // ------------------------------------------------------------ chapters

  addChapter(title: string, parentId?: string, page?: number): Chapter {
    const ch: Chapter = { id: uniqueId(slugify(title), this.chapterById.keys()), title, anchors: [], children: [] };
    if (page) ch.page = page;
    const parent = parentId ? this.chapterById.get(parentId) : undefined;
    (parent ? parent.children : this.adv.chapters).push(ch);
    return ch;
  }

  removeChapter(id: string) {
    const strip = (list: Chapter[]): Chapter[] =>
      list.filter((c) => c.id !== id).map((c) => ({ ...c, children: strip(c.children) }));
    this.adv.chapters = strip(this.adv.chapters);
    if (this.adv.session.current === id) this.adv.session.current = undefined;
  }

  moveChapter(id: string, delta: -1 | 1) {
    const visit = (list: Chapter[]): boolean => {
      const i = list.findIndex((c) => c.id === id);
      if (i >= 0) {
        const j = i + delta;
        if (j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]];
        return true;
      }
      return list.some((c) => visit(c.children));
    };
    visit(this.adv.chapters);
  }

  /** Drag and drop in the chapter list; `inside` makes it a subchapter of `target`. */
  dropChapter(id: string, target: string, where: DropPlace): boolean {
    return moveChapterTo(this.adv.chapters, id, target, where);
  }

  indentChapter(id: string) {
    indentChapter(this.adv.chapters, id);
  }

  outdentChapter(id: string) {
    outdentChapter(this.adv.chapters, id);
  }

  setCurrent(id: string | undefined) {
    this.adv.session.current = id;
  }

  /** Scrolls the source to where a chapter is (its first anchor, else its start page). */
  goToChapter(id: string) {
    const ch = this.chapterById.get(id);
    if (!ch) return;
    const a = ch.anchors[0];
    if (a) this.goTo(a);
    else if (ch.page && this.adv.source.kind === 'pdf') this.goTo({ kind: 'pdf', page: ch.page, rects: [] });
  }

  // ------------------------------------------------------------ boxes

  /** Adds a source box to an entity (boxes are shown one after another in its preview). */
  addBox(entityId: string, anchor: Anchor) {
    const e = this.entity(entityId);
    if (!e) return;
    e.anchors.push(anchor);
    this.boxTargetId = e.id;
  }

  // ------------------------------------------------------------ choices

  record(choiceId: string, optionId: string | undefined) {
    if (optionId === undefined) delete this.adv.session.records[choiceId];
    else this.adv.session.records[choiceId] = optionId;
  }

  addChoice(label: string, chapter: string, options: string[]) {
    const id = uniqueId(slugify(label).replace(/-/g, '_'), this.adv.choices.map((c) => c.id));
    this.adv.choices.push({
      id,
      chapter,
      label,
      options: options.map((o) => ({ id: slugify(o).replace(/-/g, '_'), label: o })),
    });
  }

  removeChoice(id: string) {
    this.adv.choices = this.adv.choices.filter((c) => c.id !== id);
    delete this.adv.session.records[id];
  }

  // ------------------------------------------------------------ hover cards

  #openTimer: ReturnType<typeof setTimeout> | undefined;
  #pruneTimer: ReturnType<typeof setTimeout> | undefined;

  /** Opens a card for an entity link; a link inside a card opens a card on top of it (the parent stays). */
  showHover(entityId: string, el: Element) {
    this.#open({ kind: 'entity', id: entityId }, el);
  }

  #open(item: HoverItem, el: Element) {
    clearTimeout(this.#openTimer);
    clearTimeout(this.#pruneTimer);
    const host = el.closest<HTMLElement>('[data-hover-level]');
    const level = host ? Number(host.dataset.hoverLevel) + 1 : 0;
    this.#openTimer = setTimeout(() => {
      const r = el.getBoundingClientRect();
      const cur = this.hovers[level];
      if (cur && cur.item.kind === item.kind && cur.item.id === item.id && cur.anchor === el) {
        this.hovers = this.hovers.slice(0, level + 1);
        return;
      }
      this.hovers = [
        ...this.hovers.slice(0, level),
        { item, anchor: el, rect: { left: r.left, top: r.top, bottom: r.bottom, right: r.right } },
      ];
    }, 220);
  }

  keepHover() {
    clearTimeout(this.#pruneTimer);
  }

  /** The pointer left a link or card: after a moment, close the cards above the one it is now in. */
  hideHover() {
    clearTimeout(this.#openTimer);
    clearTimeout(this.#pruneTimer);
    this.#pruneTimer = setTimeout(() => {
      let keep = -1;
      this.hovers.forEach((h, i) => {
        const card = document.querySelector(`[data-hover-level="${i}"]`);
        if (card?.matches(':hover') || h.anchor.matches(':hover')) keep = i;
      });
      if (keep < this.hovers.length - 1) this.hovers = this.hovers.slice(0, keep + 1);
    }, 300);
  }

  closeHovers() {
    clearTimeout(this.#openTimer);
    clearTimeout(this.#pruneTimer);
    if (this.hovers.length) this.hovers = [];
  }
}

export const app = new AppState();
