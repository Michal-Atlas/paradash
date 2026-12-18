import type { Matcher } from './matcher';

export type Segment = { text: string; entityId?: string };

/** Splits text into plain and entity-linked segments. `selfId` is not linked (avoid self-links). */
export function linkify(text: string, matcher: Matcher, selfId?: string): Segment[] {
  const segs: Segment[] = [];
  let pos = 0;
  for (const m of matcher.find(text)) {
    if (m.entityId === selfId) continue;
    if (m.start > pos) segs.push({ text: text.slice(pos, m.start) });
    segs.push({ text: text.slice(m.start, m.end), entityId: m.entityId });
    pos = m.end;
  }
  if (pos < text.length) segs.push({ text: text.slice(pos) });
  return segs;
}
