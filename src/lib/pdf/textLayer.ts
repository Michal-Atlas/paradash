import type { Matcher } from '../linker/matcher';

/** Wraps entity mentions inside a rendered pdf.js text layer with <span class="pmention">.
 *  Text items are joined with spaces (line ends) so names broken across lines still match. */
export function highlightMentions(divs: HTMLElement[], matcher: Matcher, typeOf?: (id: string) => string | undefined) {
  // restore plain text first (idempotent re-highlighting)
  const texts = divs.map((d) => {
    if (d.dataset.orig === undefined) d.dataset.orig = d.textContent ?? '';
    return d.dataset.orig;
  });
  divs.forEach((d, i) => {
    if (d.querySelector('.pmention')) d.textContent = texts[i];
  });
  if (!matcher.size) return;

  const starts: number[] = [];
  let full = '';
  texts.forEach((t, i) => {
    starts.push(full.length);
    full += t;
    if (i < texts.length - 1) full += ' ';
  });

  // per div, the list of [start, end, entityId] in div-local offsets
  const perDiv = new Map<number, [number, number, string][]>();
  for (const m of matcher.find(full)) {
    for (let i = 0; i < divs.length; i++) {
      const ds = starts[i];
      const de = ds + texts[i].length;
      if (de <= m.start || ds >= m.end) continue;
      const list = perDiv.get(i) ?? [];
      list.push([Math.max(m.start, ds) - ds, Math.min(m.end, de) - ds, m.entityId]);
      perDiv.set(i, list);
    }
  }

  for (const [i, ranges] of perDiv) {
    const d = divs[i];
    const t = texts[i];
    const frag = document.createDocumentFragment();
    let pos = 0;
    for (const [s, e, id] of ranges) {
      if (s > pos) frag.append(t.slice(pos, s));
      const span = document.createElement('span');
      const type = typeOf?.(id);
      span.className = type ? `pmention t-${type}` : 'pmention';
      span.dataset.entity = id;
      span.textContent = t.slice(s, e);
      frag.append(span);
      pos = e;
    }
    if (pos < t.length) frag.append(t.slice(pos));
    d.textContent = '';
    d.append(frag);
  }
}
