import { createStore, get, set, delMany, keys, promisifyRequest } from 'idb-keyval';
import { parseAdventure } from '../model/xml';

const store = typeof indexedDB !== 'undefined' ? createStore('paradash', 'kv') : undefined;

// ---------------------------------------------------------------- saved adventures
// Every adventure is stored as XML under `adv:<id>`; `library` lists them for the switch menu.
// Versions before the library kept one adventure under `adventure`; it is moved into the library.

/** One saved adventure, as listed in the switch menu. */
export interface LibraryEntry {
  id: string;
  title: string;
  /** when it was last changed (ms since 1970) */
  updated: number;
  /** its PDF's file name and hash, if it has one */
  pdf?: string;
  sha256?: string;
}

const LIBRARY = 'library';
const advKey = (id: string) => 'adv:' + id;

export function newAdventureId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** Runs `fn` on the store in one read-write transaction and waits until it is committed. */
function inTransaction(fn: (s: IDBObjectStore) => void | Promise<void>): Promise<void> {
  return store!('readwrite', async (s) => {
    await fn(s);
    await promisifyRequest(s.transaction);
  });
}

/** The saved adventures, most recently changed first. Moves a pre-library adventure into it first. */
export async function loadLibrary(): Promise<LibraryEntry[]> {
  if (!store) return [];
  let list: LibraryEntry[] = [];
  await inTransaction(async (s) => {
    list = (await promisifyRequest(s.get(LIBRARY))) ?? [];
    const old: string | undefined = await promisifyRequest(s.get('adventure'));
    if (old === undefined) return;
    const id = newAdventureId();
    s.put(old, advKey(id));
    s.delete('adventure');
    list = [...list, { ...entryOf(old), id, updated: Date.now() }];
    s.put(list, LIBRARY);
  });
  return sortLibrary(list);
}

export function sortLibrary(list: LibraryEntry[]): LibraryEntry[] {
  return [...list].sort((a, b) => b.updated - a.updated);
}

/** the library entry for an adventure saved before the library existed */
function entryOf(xml: string): Omit<LibraryEntry, 'id' | 'updated'> {
  try {
    const adv = parseAdventure(xml);
    return { title: adv.title, pdf: adv.source.name, sha256: adv.source.sha256 };
  } catch {
    return { title: 'Untitled adventure' };
  }
}

export async function loadSavedXml(id: string): Promise<string | undefined> {
  return store ? get<string>(advKey(id), store) : undefined;
}

/**
 * Reads a saved adventure and writes what `decide` makes of it, together with its library entry,
 * in one IndexedDB transaction, so no other tab can save in between. Other open tabs are then
 * told that it changed.
 */
export async function updateSavedXml(
  id: string,
  decide: (stored: string | undefined) => string,
  entry: () => Omit<LibraryEntry, 'id' | 'updated'>,
): Promise<void> {
  if (!store) return;
  await inTransaction(async (s) => {
    const stored: string | undefined = await promisifyRequest(s.get(advKey(id)));
    s.put(decide(stored), advKey(id));
    const list: LibraryEntry[] = (await promisifyRequest(s.get(LIBRARY))) ?? [];
    s.put(upsertEntry(list, { ...entry(), id, updated: Date.now() }), LIBRARY);
  });
  channel?.postMessage({ saved: id });
}

/** `list` with `e` replacing the entry with its id, or added */
export function upsertEntry(list: LibraryEntry[], e: LibraryEntry): LibraryEntry[] {
  const i = list.findIndex((x) => x.id === e.id);
  return i < 0 ? [...list, e] : list.with(i, e);
}

/** Deletes a saved adventure, and the stored PDFs no remaining adventure uses. */
export async function deleteSaved(id: string): Promise<void> {
  if (!store) return;
  let left: LibraryEntry[] = [];
  await inTransaction(async (s) => {
    const list: LibraryEntry[] = (await promisifyRequest(s.get(LIBRARY))) ?? [];
    left = list.filter((e) => e.id !== id);
    s.delete(advKey(id));
    s.put(left, LIBRARY);
  });
  channel?.postMessage({ deleted: id });
  const used = new Set(left.map((e) => e.sha256));
  const unused = (await keys(store)).filter((k) => typeof k === 'string' && k.startsWith('pdf:') && !used.has(k.slice(4)));
  if (unused.length) await delMany(unused, store);
}

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('paradash') : undefined;

/** Calls `saved(id)` whenever another tab saves an adventure, `deleted(id)` when it deletes one. */
export function onChangedElsewhere(saved: (id: string) => void, deleted: (id: string) => void) {
  channel?.addEventListener('message', (ev) => {
    if (typeof ev.data?.saved === 'string') saved(ev.data.saved);
    if (typeof ev.data?.deleted === 'string') deleted(ev.data.deleted);
  });
}

// The active adventure is remembered per tab (so tabs can show different ones) and, for new
// tabs, the one last opened anywhere.
const ACTIVE = 'paradash:active';

export function rememberedActive(): string | null {
  try {
    return sessionStorage.getItem(ACTIVE) ?? localStorage.getItem(ACTIVE);
  } catch {
    return null;
  }
}

export function rememberActive(id: string) {
  try {
    sessionStorage.setItem(ACTIVE, id);
    localStorage.setItem(ACTIVE, id);
  } catch {
    // storage disabled: the first adventure is opened next time
  }
}

export async function savePdf(sha256: string, bytes: ArrayBuffer): Promise<void> {
  if (store) await set('pdf:' + sha256, bytes, store);
}

export async function loadPdf(sha256: string): Promise<ArrayBuffer | undefined> {
  return store ? get<ArrayBuffer>('pdf:' + sha256, store) : undefined;
}

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function downloadText(filename: string, text: string, mime = 'application/xml') {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Frees space used by OCR results of earlier versions (OCR was removed). */
export async function forgetOcr(): Promise<void> {
  if (!store) return;
  const old = (await keys(store)).filter((k) => typeof k === 'string' && k.startsWith('ocr'));
  if (old.length) await delMany(old, store);
}
