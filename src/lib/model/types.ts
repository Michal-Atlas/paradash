export const ENTITY_TYPES = ['character', 'quote', 'item', 'place', 'event', 'other'] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

export const CLEARANCES = ['IR', 'R', 'O', 'Y', 'G', 'B', 'I', 'V', 'U'] as const;
export type Clearance = (typeof CLEARANCES)[number];

/** A rectangle as fractions (0..1) of the page width/height, origin top-left. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A box on a PDF page (stored as <anchor>). Several rects are drawn as one box around them all. */
export interface Anchor {
  /** 1-based page number */
  page: number;
  rects: Rect[];
  /** degrees (clockwise) to turn the box's content when it is previewed */
  rotate?: number;
}

export interface Chapter {
  id: string;
  title: string;
  /** 1-based PDF page where the chapter starts, if known. */
  page?: number;
  /** Where the chapter is in the PDF (boxes). */
  anchors: Anchor[];
  children: Chapter[];
}

export interface Entity {
  id: string;
  type: EntityType;
  name: string;
  clearance?: Clearance;
  chapters: string[];
  pinned: boolean;
  anchors: Anchor[];
}

/** The PDF the adventure is made from (the file itself stays in the browser; it is matched by hash). */
export interface Source {
  name?: string;
  sha256?: string;
}

export interface Session {
  current?: string;
}

export interface Adventure {
  /**
   * UUID that stays the same through export and open, so opening a file of an adventure
   * that is already saved replaces it instead of adding a copy. Missing in older files.
   */
  id?: string;
  title: string;
  source: Source;
  chapters: Chapter[];
  entities: Entity[];
  session: Session;
}

export function emptyAdventure(): Adventure {
  return {
    title: 'Untitled adventure',
    source: {},
    chapters: [],
    entities: [],
    session: {},
  };
}

export function newEntity(partial: Partial<Entity> & { id: string; name: string }): Entity {
  return {
    type: 'character',
    chapters: [],
    pinned: false,
    anchors: [],
    ...partial,
  };
}
