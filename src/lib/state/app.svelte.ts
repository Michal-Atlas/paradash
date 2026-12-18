import { buildMatcher, type Matcher } from '../linker/matcher';
import { activeVariants, flattenChapters, inPlay } from '../model/conditions';
import { emptyAdventure, newEntity, type Adventure, type Anchor, type Chapter, type Entity } from '../model/types';
import { parseAdventure, serializeAdventure } from '../model/xml';
import { openPdf, outlineToChapters, slugify, type PDFDocumentProxy } from '../pdf/pdf';
import { loadOcr, loadPdf, loadSavedXml, saveOcr, savePdf, saveXml, sha256Hex } from './persist';
import { addBoldness, nativePageLines, ocrPage, ocrRegion, type OcrPage } from '../pdf/ocr';
import { defaultAnalysis, type AnalysisSettings, type Rect } from '../model/types';
import { findTerms, type Term } from '../analysis/links';
import type { PageLines } from '../pdf/lines';

export type Tab = 'play' | 'entities' | 'choices' | 'links' | 'xml';

export type HoverItem = { kind: 'entity'; id: string } | { kind: 'term'; id: string };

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
  loaded = $state(false);

  entityById = $derived(new Map(this.adv.entities.map((e) => [e.id, e])));
  matcher: Matcher = $derived(buildMatcher(this.adv.entities));
  flatChapters = $derived(flattenChapters(this.adv.chapters));
  chapterById = $derived(new Map(this.flatChapters.map((f) => [f.chapter.id, f.chapter])));
  inPlayEntities = $derived(this.adv.entities.filter((e) => inPlay(e, this.adv)));

  /** OCR results for the loaded PDF, by 1-based page number. */
  ocr = $state.raw<Record<number, OcrPage>>({});
  /** Progress of a whole-document OCR run. */
  ocrJob = $state<{ done: number; total: number; page?: number } | null>(null);
  /** Pages known to have no embedded text (scans). */
  scannedPages = $state.raw<Set<number>>(new Set());

  // ------------------------------------------------------------ automatic links
  /** lines of pages with embedded text (scanned pages use `ocr`) */
  native = $state.raw<Record<number, PageLines>>({});
  linkJob = $state<{ done: number; total: number; page?: number; phase: string } | null>(null);
  /** anchors outlined on the PDF while hovering a row in the Links tab */
  previewAnchors = $state.raw<Anchor[] | null>(null);
  /** emphasised words and where else they appear (only once "Find links" has been used for this adventure) */
  terms: Term[] = $derived.by(() => {
    const s = this.adv.analysis;
    if (!s || !this.pdf) return [];
    const end = s.end ?? this.pdf.numPages;
    const pages: { page: number; lines: PageLines }[] = [];
    for (let p = s.start; p <= end; p++) {
      const lines = this.ocr[p] ?? this.native[p];
      if (lines) pages.push({ page: p, lines });
    }
    return findTerms(pages, s);
  });
  termById = $derived(new Map(this.terms.map((t) => [t.id, t])));
  /** per page: link rects to draw (occurrences, and the emphasised definition itself) */
  termLinksByPage = $derived.by(() => {
    const by: Record<number, { id: string; rects: Rect[]; def: boolean }[]> = {};
    for (const t of this.terms) {
      if (!t.occ.length) continue;
      (by[t.def.page] ??= []).push({ id: t.id, rects: t.def.rects, def: true });
      for (const o of t.occ) (by[o.page] ??= []).push({ id: t.id, rects: o.rects, def: false });
    }
    return by;
  });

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
    this.setPdf(null);
    if (adv.source.kind === 'pdf' && adv.source.sha256) {
      const bytes = await loadPdf(adv.source.sha256);
      if (bytes) await this.setPdf(await openPdf(bytes), adv.source.sha256);
    }
  }

  async setPdf(doc: PDFDocumentProxy | null, sha?: string) {
    this.cancelOcr();
    this.pdf = doc;
    this.ocr = {};
    this.scannedPages = new Set();
    this.native = {};
    this.previewAnchors = null;
    this.cancelLinks();
    if (doc && sha) this.ocr = (await loadOcr<OcrPage>(sha)) ?? {};
    // links were set up for this adventure: read embedded text again (fast, no OCR)
    if (doc && this.adv.analysis) this.findLinks(false);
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
    return this.adv.entities[this.adv.entities.length - 1];
  }

  deleteEntity(id: string) {
    this.adv.entities = this.adv.entities.filter((e) => e.id !== id);
    if (this.selectedEntityId === id) this.selectedEntityId = null;
  }

  openEntity(id: string) {
    this.selectedEntityId = id;
    this.tab = 'entities';
    this.closeHovers();
  }

  goTo(anchor: Anchor) {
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

  // ------------------------------------------------------------ OCR

  markScanned(page: number, scanned: boolean) {
    if (this.scannedPages.has(page) === scanned) return;
    const s = new Set(this.scannedPages);
    if (scanned) s.add(page);
    else s.delete(page);
    this.scannedPages = s;
  }

  async #storeOcr(page: number, result: OcrPage) {
    this.ocr = { ...this.ocr, [page]: result };
    const sha = this.adv.source.sha256;
    if (sha) await saveOcr(sha, $state.snapshot(this.ocr));
  }

  async ocrOnePage(page: number) {
    if (!this.pdf) return;
    await this.#storeOcr(page, await ocrPage(this.pdf, page));
  }

  readBox(page: number, r: Rect): Promise<string> {
    if (!this.pdf) return Promise.resolve('');
    return ocrRegion(this.pdf, page, r);
  }

  #ocrRun = 0;

  /** OCRs every page that has no embedded text and no OCR result yet. */
  async ocrAll() {
    const doc = this.pdf;
    if (!doc || this.ocrJob) return;
    const run = ++this.#ocrRun;
    const live = () => run === this.#ocrRun && this.pdf === doc;
    this.ocrJob = { done: 0, total: doc.numPages };
    try {
      for (let p = 1; p <= doc.numPages; p++) {
        if (!live()) return;
        this.ocrJob = { done: p - 1, total: doc.numPages, page: p };
        if (!this.ocr[p]) {
          const tc = await (await doc.getPage(p)).getTextContent();
          const hasText = tc.items.some((i) => 'str' in i && i.str.trim());
          this.markScanned(p, !hasText);
          if (!hasText) {
            const res = await ocrPage(doc, p);
            if (!live()) return;
            await this.#storeOcr(p, res);
          }
        }
      }
    } catch (e) {
      if (live()) this.error = `OCR failed: ${e}`;
    } finally {
      if (run === this.#ocrRun) this.ocrJob = null;
    }
  }

  cancelOcr() {
    this.#ocrRun++;
    this.ocrJob = null;
  }

  // ------------------------------------------------------------ automatic links

  get analysisSettings(): AnalysisSettings {
    return this.adv.analysis ?? defaultAnalysis();
  }

  setAnalysisSettings(patch: Partial<AnalysisSettings>) {
    this.adv.analysis = { ...this.analysisSettings, ...patch };
  }

  ignoreTerm(id: string, on = true) {
    const s = this.analysisSettings;
    const ignore = s.ignore.filter((k) => k !== id);
    if (on) ignore.push(id);
    this.setAnalysisSettings({ ignore });
  }

  #linkRun = 0;

  /** Reads the pages in range: embedded text, existing OCR (adding boldness if missing), and — if `ocr` — OCR for the rest. */
  async findLinks(ocr = true) {
    const doc = this.pdf;
    if (!doc || this.linkJob) return;
    if (!this.adv.analysis) this.adv.analysis = defaultAnalysis();
    if (ocr) this.cancelOcr();
    const run = ++this.#linkRun;
    const live = () => run === this.#linkRun && this.pdf === doc;
    const s = this.analysisSettings;
    const start = Math.max(1, Math.min(s.start, doc.numPages));
    const end = Math.max(start, Math.min(s.end ?? doc.numPages, doc.numPages));
    const total = end - start + 1;
    try {
      for (let p = start; p <= end; p++) {
        if (!live()) return;
        const have = this.ocr[p];
        if (have) {
          if (have.lines.some((l) => l.words.some((w) => w.b == null))) {
            this.linkJob = { done: p - start, total, page: p, phase: 'measuring bold' };
            const res = await addBoldness(doc, p, have);
            if (!live()) return;
            await this.#storeOcr(p, res);
          }
          continue;
        }
        if (this.native[p]) continue;
        this.linkJob = { done: p - start, total, page: p, phase: 'reading' };
        const tc = await (await doc.getPage(p)).getTextContent();
        const hasText = tc.items.some((i) => 'str' in i && i.str.trim());
        this.markScanned(p, !hasText);
        if (hasText) {
          const lines = await nativePageLines(doc, p);
          if (live()) this.native = { ...this.native, [p]: lines };
        } else if (ocr) {
          this.linkJob = { done: p - start, total, page: p, phase: 'OCR' };
          const res = await ocrPage(doc, p);
          if (!live()) return;
          await this.#storeOcr(p, res);
        }
      }
    } catch (e) {
      if (live()) this.error = `Finding links failed: ${e}`;
    } finally {
      if (run === this.#linkRun) this.linkJob = null;
    }
  }

  /** Scrolls to where a term is emphasised (its heading / bold words). */
  goToTerm(id: string) {
    const t = this.termById.get(id);
    if (t) this.goTo({ kind: 'pdf', page: t.def.page, rects: t.block.rects });
  }

  cancelLinks() {
    this.#linkRun++;
    this.linkJob = null;
  }

  /** Removes chapters/entities created by the earlier "Analyze" feature (origin="auto"). */
  removeAutoDetected() {
    const removed = new Set(this.flatChapters.filter((f) => f.chapter.origin === 'auto').map((f) => f.chapter.id));
    const strip = (list: Chapter[]): Chapter[] =>
      list.flatMap((c) => {
        const kids = strip(c.children);
        if (c.origin === 'auto') return kids;
        c.children = kids;
        return [c];
      });
    this.adv.chapters = strip(this.adv.chapters);
    this.adv.entities = this.adv.entities.filter((e) => e.origin !== 'auto');
    for (const e of this.adv.entities) e.chapters = e.chapters.filter((c) => !removed.has(c));
    if (this.adv.session.current && removed.has(this.adv.session.current)) this.adv.session.current = undefined;
    if (this.selectedEntityId && !this.entityById.has(this.selectedEntityId)) this.selectedEntityId = null;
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

  showTermHover(termId: string, el: Element) {
    this.#open({ kind: 'term', id: termId }, el);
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
