import { buildMatcher, type Matcher } from '../linker/matcher';
import { activeVariants, flattenChapters, inPlay } from '../model/conditions';
import { emptyAdventure, newEntity, type Adventure, type Anchor, type Chapter, type Entity } from '../model/types';
import { parseAdventure, serializeAdventure } from '../model/xml';
import { openPdf, outlineToChapters, slugify, type PDFDocumentProxy } from '../pdf/pdf';
import { loadPdf, loadSavedXml, savePdf, saveXml, sha256Hex } from './persist';

export type Tab = 'play' | 'entities' | 'choices' | 'xml';

export interface HoverState {
  entityId: string;
  rect: { left: number; top: number; bottom: number; right: number };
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
  hover = $state<HoverState | null>(null);
  /** Source viewers watch this to scroll; nonce forces re-trigger. */
  jump = $state<{ anchor: Anchor; nonce: number } | null>(null);
  error = $state<string | null>(null);
  loaded = $state(false);

  entityById = $derived(new Map(this.adv.entities.map((e) => [e.id, e])));
  matcher: Matcher = $derived(buildMatcher(this.adv.entities));
  flatChapters = $derived(flattenChapters(this.adv.chapters));
  chapterById = $derived(new Map(this.flatChapters.map((f) => [f.chapter.id, f.chapter])));
  inPlayEntities = $derived(this.adv.entities.filter((e) => inPlay(e, this.adv)));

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
    this.pdf = null;
    if (adv.source.kind === 'pdf' && adv.source.sha256) {
      const bytes = await loadPdf(adv.source.sha256);
      if (bytes) this.pdf = await openPdf(bytes);
    }
  }

  newAdventure() {
    this.adv = emptyAdventure();
    this.pdf = null;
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
    this.pdf = doc;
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
    this.pdf = null;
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
    return this.adv.entities[this.adv.entities.length - 1];
  }

  deleteEntity(id: string) {
    this.adv.entities = this.adv.entities.filter((e) => e.id !== id);
    if (this.selectedEntityId === id) this.selectedEntityId = null;
  }

  openEntity(id: string) {
    this.selectedEntityId = id;
    this.tab = 'entities';
    this.hover = null;
  }

  goTo(anchor: Anchor) {
    this.jump = { anchor, nonce: (this.jump?.nonce ?? 0) + 1 };
  }

  activeVariants(e: Entity) {
    return activeVariants(e, this.adv);
  }

  // ------------------------------------------------------------ chapters

  addChapter(title: string, parentId?: string, page?: number): Chapter {
    const ch: Chapter = { id: uniqueId(slugify(title), this.chapterById.keys()), title, children: [] };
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

  setCurrent(id: string | undefined) {
    this.adv.session.current = id;
    const ch = id ? this.chapterById.get(id) : undefined;
    if (ch?.page && this.adv.source.kind === 'pdf') this.goTo({ kind: 'pdf', page: ch.page, rects: [] });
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

  #hoverTimer: ReturnType<typeof setTimeout> | undefined;
  showHover(entityId: string, el: Element) {
    clearTimeout(this.#hoverTimer);
    const r = el.getBoundingClientRect();
    this.#hoverTimer = setTimeout(() => {
      this.hover = { entityId, rect: { left: r.left, top: r.top, bottom: r.bottom, right: r.right } };
    }, 220);
  }
  keepHover() {
    clearTimeout(this.#hoverTimer);
  }
  hideHover() {
    clearTimeout(this.#hoverTimer);
    this.#hoverTimer = setTimeout(() => (this.hover = null), 250);
  }
}

export const app = new AppState();
