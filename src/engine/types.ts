// Plain, JSON-serialisable model. No React, no DOM, no clock.

export type Lang = 'fi' | 'en';
export interface L10n { fi: string; en: string }

export type Family =
  | 'door' | 'ventilation' | 'filter' | 'valve' | 'panel' | 'gauge' | 'electrical' | 'power' | 'water' | 'sanitation' | 'storage' | 'lighting';

export type ControlKind =
  | 'pdoor' | 'gdoor' | 'pesc' | 'wvalve' | 'svalve' | 'linjakaappi' | 'phatch' | 'fanunit' | 'filter' | 'valve' | 'damper' | 'gauge' | 'panel' | 'elcab' | 'generator' | 'watertank' | 'toilet'
  | 'lamp' | 'desklamp' | 'reading' | 'switch' | 'divider' | 'sign' | 'selector'
  | 'cupboard' | 'bin' | 'chairs' | 'hatch' | 'door' | 'vent' | 'boards';

export type DecorKind =
  | 'table' | 'shelf' | 'bench' | 'lockers' | 'pillar' | 'goal' | 'court' | 'crates'
  | 'stairs' | 'sink' | 'rug' | 'bunk' | 'cabinet' | 'stackedChairs' | 'stackedBoards' | 'indicator'
  | 'duct' | 'pipe' | 'cabletray' | 'fuelcan';

export type FloorKind = 'concrete' | 'wood' | 'court' | 'tile';

export interface StateDef { id: string; label: L10n }

export interface Room {
  id: string; name: L10n; x: number; y: number; w: number; h: number; floor: FloorKind;
}
/** Axis-aligned extra wall segment. */
export interface Wall { id: string; x1: number; y1: number; x2: number; y2: number }
/** Gap cut through walls, axis-aligned. (x,y) is the start, len along `dir`. */
export interface Opening { id: string; x: number; y: number; len: number; dir: 'h' | 'v' }
export interface Decor {
  id: string; kind: DecorKind; x: number; y: number; rot: 0 | 90 | 180 | 270; w?: number; h?: number;
}
export interface Group { id: string; name: L10n }
/**
 * How a read-only instrument derives its reading from other objects. First matching rule wins.
 * Data only. This is an illustrative game response, never a physical model.
 */
export interface Observation { rules: { when: Record<string, string>; show: string }[]; fallback: string }

export interface Control {
  id: string; kind: ControlKind; name: L10n; group: string;
  x: number; y: number; rot: 0 | 90 | 180 | 270;
  /** Mirror the symbol (door handing, valve side). A generic visual variant. */
  flip?: boolean;
  /** Only for read-only kinds (gauge, panel). */
  observe?: Observation;
  /** Optional one-line note shown when the object is inspected. */
  note?: L10n;
  /** Length/width for extendable symbols (divider, boards). */
  len?: number;
  states: StateDef[]; initial: string;
}
/** Finnish terminology from Sisäministeriön julkaisuja 2026:1, section 5.3. Names only: no equipment settings are implied. */
export type TermId = 'valmiustila' | 'ohituskaytto' | 'sulkukaytto' | 'suodatuskaytto';

export interface Mode {
  id: string; name: L10n;
  /** Optional label from the ministry terminology. It classifies the mode, it never defines what equipment must do. */
  term?: TermId;
  /** control id -> required state id. Missing control = unconstrained. */
  requires: Record<string, string>;
}

// Tiny typed predicate vocabulary. Data only, never evaluated as code.
export type Pred =
  | { t: 'is'; c: string; s: string | string[] }
  | { t: 'mode'; m: string }
  | { t: 'and'; all: Pred[] }
  | { t: 'or'; any: Pred[] }
  | { t: 'not'; p: Pred }
  | { t: 'visited'; c: string; s: string }
  | { t: 'milestone'; id: string }
  | { t: 'count'; cs: string[]; s: string; op: '>=' | '<=' | '=='; n: number }
  | { t: 'same'; a: string; b: string }
  | { t: 'meter'; id: string; min: number }
  /** Measured environment (illustrative simulation): relative pressure `p` or temperature `T` compared with a value. */
  | { t: 'env'; k: 'p' | 'T'; op: '>=' | '<='; v: number };

export interface Milestone { id: string; label: L10n; when: Pred }
export interface MeterDef {
  id: string; label: L10n;
  /** Units gained per simulated second while `when` (default: challenge goal) holds. */
  up: number; down: number; max: number;
  /** Activation threshold. */
  threshold: number;
}
export interface Challenge {
  id: string; title: L10n;
  start: Record<string, string>;
  /** Mode considered active when the challenge starts. */
  startMode: string | null;
  target: string;
  /** Extra requirements beyond the target mode's matrix column (cross-group etc.). */
  extra?: Pred;
  milestones?: Milestone[];
  meter?: MeterDef;
  hint?: L10n;
  /** Seconds of scenario time after which mains power is lost (one deterministic interruption). */
  blackoutAt?: number;
}

/** One numbered line of a linjakaappi: an ordered set of existing objects with printed tags and a schematic. */
export interface Line {
  id: string; name: L10n;
  /** Id of the linjakaappi object that opens this card. */
  cabinet: string;
  /** Ordered members. `tag` is the printed number shared by scene, drawing and matrix. */
  members: { c: string; tag: string }[];
  /** Optional schematic positions (0..100 box). Missing members get an automatic position. */
  pos?: Record<string, { x: number; y: number }>;
  /** Physical connections (duct, pipe, cable) between two members, drawn on the technical plan. Reference only. */
  links?: [string, string][];
}
/** Emergency or backup light. Illustrative: it only shapes the blackout view. */
export interface Light { id: string; x: number; y: number; r: number; backup?: boolean }
/** Power scenario data. The generator object decides whether backup lights are available. */
export interface PowerDef { generator: string }

/**
 * Illustrative environment model wiring (schema 4). Names which objects take part in the pressure and temperature
 * response. Data only: no engineering values are stored here (see src/engine/physics.ts and docs/SIMULATION.md).
 */
export interface SimDef {
  /** Supply fans: their running state drives air into the enclosure (needs electrical power). */
  fans?: string[];
  /** Extract fans: remove air from the enclosure. */
  extract?: string[];
  /** Objects in series on the supply air path (dampers, valves, filters). */
  supply?: string[];
  /** Relief paths that let air out when open (exhaust dampers, valves). */
  exhaust?: string[];
  /** Series door groups (outer then inner). Each group is one leak path that is open only when every member is open. */
  entrances?: string[][];
  /** Single penetrations that leak when open (hatches, water and drain valves). */
  seals?: string[];
  /** Electrical cabinet whose selector decides which supply feeds the shelter. */
  electrical?: string;
}

export interface Layout {
  schema: 2 | 3 | 4;
  id: string; name: L10n; fictional: boolean; bundled?: boolean;
  blurb?: L10n;
  world: { w: number; h: number };
  rock?: boolean; overview?: boolean;
  rooms: Room[]; walls: Wall[]; openings: Opening[]; decor: Decor[];
  groups: Group[]; controls: Control[]; modes: Mode[]; challenges: Challenge[];
  lines?: Line[]; lights?: Light[]; power?: PowerDef; sim?: SimDef;
}

/** Illustrative environment: p is relative differential pressure (0 = equalised with outside), T is an illustrative temperature in degrees C. */
export interface EnvState { p: number; T: number }

export interface Run {
  states: Record<string, string>;
  /** Simulated environment. Present only when the layout defines `sim`. Evolves with time, independent of Aktivoi. */
  env?: EnvState;
  activeMode: string | null;
  requestedMode: string | null;
  challengeId: string | null;
  visited: Record<string, string[]>;
  latched: Record<string, boolean>;
  meters: Record<string, number>;
  acc: number; simMs: number; moves: number;
  /** Mains power lost. Separate from shelter modes. */
  outage?: boolean;
  status: 'playing' | 'won';
  broken: boolean;
  /** Last control changed, with a counter so the UI can pulse it. */
  lastChanged: { id: string; n: number } | null;
  failures: Failure[] | null;
  attempts: number;
}

export interface Failure { code: 'no-target' | 'mode' | 'goal' | 'milestone' | 'meter'; text: L10n; detail: L10n[] }

export type Action =
  | { t: 'set'; c: string; s: string }
  | { t: 'wait'; ms: number }
  | { t: 'request'; m: string }
  | { t: 'activate' };
