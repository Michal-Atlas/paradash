import type { Entity } from '../model/types';

export interface Match {
  start: number;
  end: number;
  entityId: string;
}

export interface Matcher {
  find(text: string): Match[];
  /** number of distinct terms; 0 means find() always returns [] */
  size: number;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Builds a case-insensitive, whole-word matcher over entity names and aliases.
 *  Longer terms win over shorter ones ("Randalf-R-ALF" beats "Randalf"). */
export function buildMatcher(entities: Pick<Entity, 'id' | 'name' | 'aliases'>[]): Matcher {
  const byTerm = new Map<string, string>();
  for (const e of entities) {
    for (const raw of [e.name, ...e.aliases]) {
      const t = raw.trim().replace(/\s+/g, ' ');
      if (t.length < 2) continue;
      const key = t.toLocaleLowerCase();
      if (!byTerm.has(key)) byTerm.set(key, e.id);
    }
  }
  if (byTerm.size === 0) return { find: () => [], size: 0 };
  const terms = [...byTerm.keys()].sort((a, b) => b.length - a.length);
  // whitespace inside a term matches any whitespace run (PDF text often has line breaks)
  const alt = terms.map((t) => escapeRe(t).replace(/ /g, '\\s+')).join('|');
  const re = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${alt})(?![\\p{L}\\p{N}_])`, 'giu');
  return {
    size: byTerm.size,
    find(text: string): Match[] {
      const out: Match[] = [];
      for (const m of text.matchAll(re)) {
        const key = m[0].replace(/\s+/g, ' ').toLocaleLowerCase();
        const entityId = byTerm.get(key);
        if (entityId) out.push({ start: m.index!, end: m.index! + m[0].length, entityId });
      }
      return out;
    },
  };
}
