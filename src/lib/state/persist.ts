import { createStore, get, set, del, delMany, keys } from 'idb-keyval';

const store = typeof indexedDB !== 'undefined' ? createStore('paradash', 'kv') : undefined;

export async function loadSavedXml(): Promise<string | undefined> {
  return store ? get<string>('adventure', store) : undefined;
}

export async function saveXml(xml: string): Promise<void> {
  if (store) await set('adventure', xml, store);
}

export async function clearSaved(): Promise<void> {
  if (store) await del('adventure', store);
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
