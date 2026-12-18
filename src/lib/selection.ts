import type { Anchor } from './model/types';

export interface PendingSelection {
  text: string;
  anchor: Anchor;
  /** viewport coords for the popover (center-bottom of selection) */
  x: number;
  y: number;
  /** drawn with the box tool (text, if any, comes from OCR) */
  box?: boolean;
}

/** Number of text characters between the start of `root` and (node, offset). */
export function textOffset(root: Node, node: Node, offset: number): number {
  const r = document.createRange();
  r.selectNodeContents(root);
  r.setEnd(node, offset);
  return r.toString().length;
}
