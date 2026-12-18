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

export type Anchor =
  | { kind: 'pdf'; page: number; rects: Rect[] }
  | { kind: 'text'; start: number; end: number };

export interface Chapter {
  id: string;
  title: string;
  /** 1-based PDF page where the chapter starts, if known. */
  page?: number;
  /** Where the chapter's text lives in the source (boxes on PDF pages or text ranges). */
  anchors: Anchor[];
  children: Chapter[];
  /** 'auto' when created by document analysis (so a re-run or "remove auto-detected" can manage it). */
  origin?: 'auto';
}

export interface ChoiceOption {
  id: string;
  label: string;
}

export interface Choice {
  id: string;
  /** Chapter in which this choice is asked. */
  chapter: string;
  label: string;
  options: ChoiceOption[];
}

/** Text shown on an entity only once `choice` was recorded as `is`. */
export interface Variant {
  choice: string;
  is: string;
  /** Restrict to these chapters; empty = whenever the entity is shown. */
  chapters: string[];
  text: string;
}

export interface Entity {
  id: string;
  type: EntityType;
  name: string;
  aliases: string[];
  clearance?: Clearance;
  chapters: string[];
  pinned: boolean;
  description: string;
  variants: Variant[];
  anchors: Anchor[];
  notes: string;
  origin?: 'auto';
}

export interface Source {
  kind: 'none' | 'text' | 'pdf';
  name?: string;
  sha256?: string;
  /** Pasted text (only when kind === 'text'). */
  text?: string;
}

/** Settings for automatic document analysis (see src/lib/analysis). */
export interface AnalysisSettings {
  /** first page of the adventure proper (1-based) */
  start: number;
  /** last page to analyse; undefined = last page */
  end?: number;
  columns: 'auto' | 1 | 2 | 3;
  /** a line this many times taller than body text is a heading */
  headingFactor: number;
  /** also link a character's bare first name ("Randalf") */
  bareNames: boolean;
}

export function defaultAnalysis(): AnalysisSettings {
  return { start: 1, columns: 'auto', headingFactor: 1.25, bareNames: false };
}

export interface Session {
  current?: string;
  /** choice id -> option id */
  records: Record<string, string>;
}

export interface Adventure {
  version: 1;
  title: string;
  source: Source;
  chapters: Chapter[];
  choices: Choice[];
  entities: Entity[];
  session: Session;
  analysis?: AnalysisSettings;
}

export function emptyAdventure(): Adventure {
  return {
    version: 1,
    title: 'Untitled adventure',
    source: { kind: 'none' },
    chapters: [],
    choices: [],
    entities: [],
    session: { records: {} },
  };
}

export function newEntity(partial: Partial<Entity> & { id: string; name: string }): Entity {
  return {
    type: 'character',
    aliases: [],
    chapters: [],
    pinned: false,
    description: '',
    variants: [],
    anchors: [],
    notes: '',
    ...partial,
  };
}
