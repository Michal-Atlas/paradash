import type { Anchor } from './model/types';

/** A box just drawn on the PDF, waiting for the user to say what it is. */
export interface PendingSelection {
  anchor: Anchor;
  /** viewport coords for the popover (centre-bottom of the box) */
  x: number;
  y: number;
}
