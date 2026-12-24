import { flattenChapters, inPlay, moveById, moveChapterTo, type DropPlace } from '../model/conditions';
import { emptyAdventure, newEntity, type Adventure, type Anchor, type Chapter, type Entity } from '../model/types';
import { parseAdventure, serializeAdventure } from '../model/xml';
import { openPdf, outlineToChapters, slugify, type PDFDocumentProxy } from '../pdf/pdf';
import { layout } from './layout.svelte';
import {
  deleteSaved,
  forgetOcr,
  loadLibrary,
  loadPdf,
  loadSavedXml,
  onChangedElsewhere,
  rememberActive,
  rememberedActive,
  savePdf,
  sha256Hex,
  updateSavedXml,
  pushUndoStep,
  takeUndoStep,
  undoCounts,
  type LibraryEntry,
} from './persist';
import { mergeAdventures } from '../model/merge';

export type Tab = 'play' | 'entities' | 'xml';

export type HoverItem = { kind: 'entity'; id: string };

/** One open hover card; cards opened from links inside a card stack on top of it. */
export interface HoverState {
  item: HoverItem;
  rect: { left: number; top: number; bottom: number; right: number };
  anchor: Element;
}

/** “A”, “A and B”, “A, B and 2 more” */
function list(names: string[]): string {
  const q = names.map((n) => (n.startsWith('chapter') || n.startsWith('the ') ? n : `“${n}”`));
  if (q.length <= 2) return q.join(' and ');
  return `${q.slice(0, 2).join(', ')} and ${q.length - 2} more`;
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
  pdfMissing = $derived(!!this.adv.source.sha256 && !this.pdf);
  tab = $state<Tab>('play');
  selectedEntityId = $state<string | null>(null);
  /** open hover cards, bottom first */
  hovers = $state.raw<HoverState[]>([]);
  /** entity of the topmost entity card (highlighted on the page) */
  hoverEntityId = $derived(this.hovers.findLast((h) => h.item.kind === 'entity')?.item.id ?? null);
  /** Source viewers watch this to scroll; nonce forces re-trigger. */
  jump = $state<{ anchor: Anchor; nonce: number } | null>(null);
  error = $state<string | null>(null);
  /** short message, e.g. about edits merged from another tab */
  notice = $state<string | null>(null);
  /** box shown full screen (with the boxes it can step through) */
  fullscreen = $state.raw<{ anchors: Anchor[]; index: number } | null>(null);
  loaded = $state(false);
  /** the saved adventures, most recently changed first (for the switch menu) */
  library = $state.raw<LibraryEntry[]>([]);
  /** the UUID of the adventure shown */
  activeId = $state('');
  canUndo = $state(false);
  canRedo = $state(false);

  entityById = $derived(new Map(this.adv.entities.map((e) => [e.id, e])));
  flatChapters = $derived(flattenChapters(this.adv.chapters));
  chapterById = $derived(new Map(this.flatChapters.map((f) => [f.chapter.id, f.chapter])));
  inPlayEntities = $derived(this.adv.entities.filter((e) => inPlay(e, this.adv)));

  /** Edit mode shows every editing control; play mode hides them all. Remembered with the layout.
   *  A phone-sized screen is always in play mode (the saved choice is kept for wider screens). */
  get editing() {
    return layout.editing && !layout.narrow;
  }
  set editing(v: boolean) {
    layout.editing = v;
    if (!v && this.tab === 'xml') this.tab = 'play';
  }

  /** entity that Shift+drawn boxes are added to (the last one a box was added to or created for) */
  boxTargetId = $state<string | null>(null);
  /** a chapter whose location the next box drawn on the PDF becomes */
  locateChapterId = $state<string | null>(null);

  // ---- saving, shared with other tabs
  // `#base` is the adventure as this tab last read it from or wrote it to the browser's storage.
  // Each save reads what is stored first: if another tab saved meanwhile, both sides' changes are
  // merged (see model/merge.ts) and the result is stored and shown here.
  #base: Adventure = emptyAdventure();
  #baseXml: string | undefined;
  #saveTimer: ReturnType<typeof setTimeout> | undefined;
  #pdfSha: string | undefined;

  constructor() {
    $effect.root(() => {
      $effect(() => {
        if (!this.loaded) return;
        const xml = serializeAdventure(this.adv);
        clearTimeout(this.#saveTimer);
        if (xml === this.#baseXml) return;
        // a change becomes an undo step, and is saved, once there is a short pause
        this.#saveTimer = setTimeout(() => {
          this.#record();
          this.#save().catch((e) => (this.error = String(e)));
        }, 400);
      });
    });
  }

  async init() {
    forgetOcr().catch(() => {});
    try {
      this.library = await loadLibrary();
      const want = rememberedActive();
      const first = this.library.find((e) => e.id === want) ?? this.library[0];
      if (first) await this.switchTo(first.id);
      else await this.loadSample();
    } catch (e) {
      this.error = `Could not restore saved adventure: ${e}`;
    }
    onChangedElsewhere(
      (id) => this.#changedElsewhere(id).catch((e) => (this.error = String(e))),
      (id) => this.#deletedElsewhere(id).catch((e) => (this.error = String(e))),
      (id) => id === this.activeId && this.#updateCan(),
    );
    this.loaded = true;
  }

  #setBase(xml: string | undefined) {
    this.#baseXml = xml;
    this.#base = xml ? parseAdventure(xml) : emptyAdventure();
  }

  #snapshot(): Adventure {
    return $state.snapshot(this.adv) as Adventure;
  }

  async #save() {
    const id = this.activeId;
    const mine = this.#snapshot();
    const mineXml = serializeAdventure(mine);
    const [base, baseXml] = [this.#base, this.#baseXml];
    let out = mineXml;
    let merged: ReturnType<typeof mergeAdventures> | null = null;
    const entry = () => ({ title: (merged?.adv ?? mine).title, pdf: (merged?.adv ?? mine).source.name, sha256: (merged?.adv ?? mine).source.sha256 });
    await updateSavedXml(
      id,
      (stored) => {
        out = mineXml;
        merged = null;
        if (stored === undefined || stored === baseXml || stored === mineXml) return mineXml;
        let theirs: Adventure;
        try {
          theirs = parseAdventure(stored);
        } catch {
          return mineXml;
        }
        merged = mergeAdventures(base, mine, theirs, 'mine');
        out = serializeAdventure(merged.adv);
        return out;
      },
      entry,
    );
    this.library = await loadLibrary();
    // the user switched to another adventure while this was being saved
    if (id !== this.activeId) return;
    this.#setBase(out);
    if (merged) {
      const { adv, conflicts } = merged as ReturnType<typeof mergeAdventures>;
      this.#show(adv, mine);
      if (conflicts.length) this.notice = `Another tab also changed ${list(conflicts)}; the change made here was kept.`;
    }
  }

  /** Saves pending changes now (before switching to another adventure). */
  async #flush() {
    if (!this.loaded) return;
    clearTimeout(this.#saveTimer);
    this.#record();
    if (serializeAdventure(this.adv) !== this.#baseXml) await this.#save();
  }

  /** Another tab saved an adventure: update the menu, and merge it in if it is the one shown here. */
  async #changedElsewhere(id: string) {
    this.library = await loadLibrary();
    if (id !== this.activeId) return;
    const stored = await loadSavedXml(id);
    if (!stored || stored === this.#baseXml || id !== this.activeId) return;
    const theirs = parseAdventure(stored);
    const mine = this.#snapshot();
    const { adv, conflicts } = mergeAdventures(this.#base, mine, theirs, 'theirs');
    this.#setBase(stored);
    this.#show(adv, mine);
    if (conflicts.length) this.notice = `Another tab changed ${list(conflicts)} while you were changing it here; its version is shown now.`;
  }

  /** Another tab deleted an adventure: if it is the one shown here, show another. */
  async #deletedElsewhere(id: string) {
    this.library = await loadLibrary();
    if (id !== this.activeId) return;
    clearTimeout(this.#saveTimer);
    this.notice = `“${this.adv.title}” was deleted in another tab.`;
    await this.#afterDelete();
  }

  /** Shows a merged adventure, keeping edits made here since `from` was taken. */
  #show(next: Adventure, from: Adventure) {
    // edits made here are an undo step of their own; what came from the other tab is not one
    this.#record();
    const now = this.#snapshot();
    const nowXml = serializeAdventure(now);
    const result = nowXml === serializeAdventure(from) ? next : mergeAdventures(from, now, next, 'mine').adv;
    if (serializeAdventure(result) !== nowXml) this.adv = result;
    this.#markRecorded();
    if (result.source.sha256 && result.source.sha256 !== this.#pdfSha) this.#openStoredPdf(result.source.sha256);
  }

  async #openStoredPdf(sha: string) {
    const bytes = await loadPdf(sha);
    if (bytes && this.adv.source.sha256 === sha) await this.setPdf(await openPdf(bytes), sha);
  }

  /** Shows the adventure `adv`, opening its PDF (the one already open is kept if it is the same). */
  async #present(adv: Adventure) {
    this.adv = adv;
    this.selectedEntityId = null;
    this.boxTargetId = null;
    this.locateChapterId = null;
    this.closeHovers();
    const sha = adv.source.sha256;
    if (sha && sha === this.#pdfSha) return;
    this.setPdf(null);
    if (sha) {
      const bytes = await loadPdf(sha);
      if (bytes && this.adv.source.sha256 === sha) await this.setPdf(await openPdf(bytes), sha);
    }
  }

  /** Makes a saved adventure the one shown (saving the changes to the one shown before). */
  async switchTo(id: string) {
    if (id === this.activeId) return;
    await this.#flush();
    const xml = await loadSavedXml(id);
    if (xml === undefined) throw new Error('That adventure is no longer saved in this browser.');
    const adv = parseAdventure(xml);
    // saved before adventures had UUIDs: it keeps the one its library entry got
    adv.id ??= id;
    this.activeId = id;
    rememberActive(id);
    this.#setBase(xml);
    await this.#present(adv);
    this.#markRecorded();
    this.#updateCan();
  }

  /**
   * Adds an adventure (Open, New, the sample) to the saved ones and shows it. If one with its
   * UUID is saved already, that one is replaced instead, as a step that can be undone.
   */
  async addAdventure(adv: Adventure) {
    adv.id ??= crypto.randomUUID();
    if (this.library.some((e) => e.id === adv.id)) {
      await this.switchTo(adv.id);
      const before = this.adv.title;
      await this.#replaceShown(adv);
      this.notice = `“${before}” was replaced by the opened one; Undo brings it back.`;
      return;
    }
    await this.#flush();
    this.activeId = adv.id;
    rememberActive(adv.id);
    this.#setBase(undefined);
    await this.#present(adv);
    this.#markRecorded();
    this.#updateCan();
    // saved straight away, so it is in the menu
    await this.#save();
  }

  /** Replaces the shown adventure's content, as one undo step (it keeps its UUID). */
  async #replaceShown(adv: Adventure) {
    this.#record();
    await this.#present({ ...adv, id: this.activeId });
    this.#record();
  }

  /** Deletes a saved adventure; if it is the one shown, the most recent other one is shown. */
  async deleteAdventure(id: string) {
    if (id === this.activeId) clearTimeout(this.#saveTimer);
    await deleteSaved(id);
    this.library = await loadLibrary();
    if (id === this.activeId) await this.#afterDelete();
  }

  async #afterDelete() {
    this.activeId = '';
    const next = this.library[0];
    if (next) await this.switchTo(next.id);
    else await this.newAdventure();
  }

  async loadSample() {
    const base = import.meta.env.BASE_URL;
    const [xml, pdf] = await Promise.all([
      fetch(base + 'sample.paradash.xml').then((r) => r.text()),
      fetch(base + 'sample.pdf').then((r) => r.arrayBuffer()),
    ]);
    await savePdf(await sha256Hex(pdf), pdf);
    await this.addAdventure(parseAdventure(xml));
  }

  /** Opens an adventure XML file: added as a new adventure, or replacing the one with its UUID. */
  async openXml(xml: string) {
    await this.addAdventure(parseAdventure(xml));
  }

  /** Replaces the shown adventure with edited XML (the XML panel's Apply), as one undo step. */
  async loadXml(xml: string) {
    await this.#replaceShown(parseAdventure(xml));
  }

  // ------------------------------------------------------------ undo
  // Each adventure's history is kept in the browser's storage (see persist.ts), so it survives
  // reloads and is shared by every tab: Undo takes back the latest change, made in any tab.
  // Undoing merges the step's reversal into what is shown now (the same merge as between tabs),
  // so later changes, and changes from other tabs, are kept.

  /** the adventure as of the last step (or when it was shown); later changes are the next step */
  #recordedXml = '';
  /** history reads and writes of this tab, one after another */
  #queue: Promise<unknown> = Promise.resolve();

  #enqueue(fn: () => Promise<unknown>) {
    this.#queue = this.#queue.then(fn).catch((e) => (this.error = String(e)));
    return this.#queue;
  }

  #updateCan() {
    const id = this.activeId;
    this.#enqueue(async () => {
      const n = await undoCounts(id);
      if (id !== this.activeId) return;
      this.canUndo = n.undo > 0;
      this.canRedo = n.redo > 0;
    });
  }

  /** Makes the changes since the last step a step. */
  #record() {
    const xml = serializeAdventure(this.#snapshot());
    if (xml === this.#recordedXml) return;
    const [id, before] = [this.activeId, this.#recordedXml];
    this.#recordedXml = xml;
    if (!before) return;
    this.canUndo = true;
    this.canRedo = false;
    this.#enqueue(() => pushUndoStep(id, { before, after: xml }));
  }

  /** What is shown now is not a change to undo (just switched to, or came from another tab). */
  #markRecorded() {
    this.#recordedXml = serializeAdventure(this.#snapshot());
  }

  undo() {
    this.#step('undo');
  }

  redo() {
    this.#step('redo');
  }

  #step(dir: 'undo' | 'redo') {
    this.#record();
    const id = this.activeId;
    this.#enqueue(async () => {
      const step = await takeUndoStep(id, dir);
      if (!step || id !== this.activeId) return;
      const [done, back] = dir === 'undo' ? [step.after, step.before] : [step.before, step.after];
      const { adv } = mergeAdventures(parseAdventure(done), this.#snapshot(), parseAdventure(back), 'theirs');
      this.adv = { ...adv, id };
      this.#markRecorded();
      const sha = adv.source.sha256;
      if (sha !== this.#pdfSha) {
        if (sha) this.#openStoredPdf(sha);
        else this.setPdf(null);
      }
    });
    this.#updateCan();
  }

  async setPdf(doc: PDFDocumentProxy | null, sha?: string) {
    this.pdf = doc;
    this.#pdfSha = doc ? sha : undefined;
  }

  newAdventure() {
    return this.addAdventure({ ...emptyAdventure(), id: crypto.randomUUID() });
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
    if (src.sha256 && src.sha256 !== sha && this.adv.entities.length) {
      this.error = `Note: this PDF differs from the one the adventure was made with (${src.name}). Anchors may be off.`;
    }
    this.adv.source = { name: file.name, sha256: sha };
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

  /** Reorders entities; the order is saved and used by every list. */
  moveEntity(id: string, target: string, where: 'before' | 'after') {
    moveById(this.adv.entities, id, target, where);
  }

  sortEntitiesByName() {
    this.adv.entities.sort((a, b) => a.name.localeCompare(b.name));
  }

  openEntity(id: string) {
    this.selectedEntityId = id;
    this.tab = 'entities';
    layout.mobilePane = 'panel';
    this.closeHovers();
  }

  /** Shows a box full screen; ‹ › step through `group` (e.g. all boxes of the entity). */
  openFullscreen(anchor: Anchor, group: Anchor[] = [anchor]) {
    this.closeHovers();
    this.fullscreen = { anchors: group, index: Math.max(0, group.indexOf(anchor)) };
  }

  goTo(anchor: Anchor) {
    layout.show.source = true;
    layout.mobilePane = 'source';
    this.jump = { anchor, nonce: (this.jump?.nonce ?? 0) + 1 };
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

  /** Drag and drop in the chapter list; `inside` makes it a subchapter of `target`. */
  dropChapter(id: string, target: string, where: DropPlace): boolean {
    return moveChapterTo(this.adv.chapters, id, target, where);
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
    else if (ch.page) this.goTo({ page: ch.page, rects: [] });
  }

  // ------------------------------------------------------------ boxes

  /** Adds a source box to an entity (boxes are shown one after another in its preview). */
  addBox(entityId: string, anchor: Anchor) {
    const e = this.entity(entityId);
    if (!e) return;
    e.anchors.push(anchor);
    this.boxTargetId = e.id;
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
