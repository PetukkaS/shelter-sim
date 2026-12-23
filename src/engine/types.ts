// Plain, JSON-serialisable model. No React, no DOM, no clock.

export type Lang = 'fi' | 'en';
export interface L10n { fi: string; en: string }

export type Family =
  | 'door' | 'ventilation' | 'filter' | 'valve' | 'panel' | 'gauge' | 'electrical' | 'power' | 'water' | 'sanitation' | 'storage' | 'lighting';

export type ControlKind =
  | 'pdoor' | 'gdoor' | 'pesc' | 'wvalve' | 'svalve' | 'linjakaappi' | 'phatch' | 'fanunit' | 'filter' | 'valve' | 'damper' | 'gauge' | 'panel' | 'elcab' | 'generator' | 'watertank' | 'toilet'
  | 'sink' | 'wc' | 'drytoilet' | 'floordrain'
  | 'lamp' | 'desklamp' | 'reading' | 'switch' | 'divider' | 'sign' | 'selector'
  | 'cupboard' | 'bin' | 'chairs' | 'hatch' | 'door' | 'vent' | 'boards'
  /* v1.2 connected equipment: ports, media and roles are defined in kinds.ts */
  | 'ivunit' | 'diverter' | 'intake' | 'diffuser' | 'exhin' | 'outlet' | 'relief' | 'backflow' | 'reliefclosure' | 'wmain' | 'sout'
  /* v1.3: plain wall vent (standalone wall opening) */
  | 'wallvent'
  /* v1.6: transfer air devices between two rooms */
  | 'transfer' | 'transferdamper';

export type DecorKind =
  | 'table' | 'shelf' | 'bench' | 'lockers' | 'pillar' | 'goal' | 'court' | 'crates'
  | 'stairs' | 'sink' | 'rug' | 'bunk' | 'cabinet' | 'stackedChairs' | 'stackedBoards' | 'indicator'
  | 'duct' | 'pipe' | 'cabletray' | 'fuelcan';

export type FloorKind = 'concrete' | 'wood' | 'court' | 'tile';

export interface StateDef { id: string; label: L10n }

export interface Room {
  id: string; name: L10n; x: number; y: number; w: number; h: number; floor: FloorKind;
  /** Ceiling height in metres (schema 8). Missing = the layout default `height`. */
  height?: number;
  /** People in the room when a run starts (schema 10). Whole number, missing = 0. */
  occupants?: number;
}
/**
 * A logical room (schema 8): a named union of rectangular cells whose shared boundaries are removed. Merging changes only
 * `cuts` and `spaces`; splitting restores the wall. The cells keep their ids, names and geometry.
 */
export interface Space { id: string; name: L10n; cells: string[] }
/** Edge of a room rectangle. */
export type Edge = 'n' | 'e' | 's' | 'w';
/**
 * Wall anchor (schema 5). The object sits on a wall and follows it when rooms are resized. `ref` is a room id (with
 * `edge`) or a free wall id. `at` is the position along the wall in world units. `side` is the side of the wall the
 * body faces: -1 = north or west, 1 = south or east.
 */
export interface Anchor { ref: string; edge?: Edge; at: number; side: 1 | -1 }
/** Medium carried by a connection. Kanava = air, Vesiputki = water, Viemäri = sewer. */
export type Medium = 'air' | 'water' | 'sewer';
/** Typed local port of an equipment kind. Local coordinates, `dir` is the outward direction in degrees (0 = +x, 90 = +y). */
export interface PortDef { id: string; medium: Medium; x: number; y: number; dir: 0 | 90 | 180 | 270 }
/** End of a connection: an equipment port, an explicit junction, or a free (dangling) end that contributes nothing. */
export type Endpoint = { c: string; p: string } | { j: string } | { x: number; y: number };
export interface NetEdge { id: string; medium: Medium; a: Endpoint; b: Endpoint; /** World-coordinate bends, in order from a to b. */ bends: { x: number; y: number }[] }
export interface Junction { id: string; medium: Medium; x: number; y: number }
/** The functional network (schema 5). When present it alone decides reachability. */
export interface Network { edges: NetEdge[]; junctions: Junction[] }
/**
 * Illustrative game parameters of a wall-mounted relief or reverse-closure device. Dimensionless game values and
 * simulated seconds. They are NOT manufacturer ratings, blast thresholds or leakage rates.
 */
export interface DeviceParams {
  /** Relief response threshold on the game's relative pressure scale (1 = the game's reference overpressure). */
  threshold: number;
  /** Closure delay after a reverse event starts, simulated seconds. */
  delay: number;
  /** Residual passage while closed, 0 = perfect seal, 1 = fully open (dimensionless). */
  residual: number;
  /** After the event: 'auto' reopens after `recoveryTime`, 'manual' stays closed until the run is reset. */
  recovery: 'auto' | 'manual';
  recoveryTime: number;
}
/** Axis-aligned extra wall segment. */
export interface Wall { id: string; x1: number; y1: number; x2: number; y2: number }
/** Gap cut through walls, axis-aligned. (x,y) is the start, len along `dir`. `owner` is the object whose aperture it is (schema 5). */
export interface Opening { id: string; x: number; y: number; len: number; dir: 'h' | 'v'; owner?: string; /** Height of the opening in metres (schema 8). */ h?: number; /** Sill height above the floor in metres (schema 8). */ sill?: number }
/**
 * Persistent removal of part of the boundary shared by two rooms (schema 5). `a`..`b` is the removed range along the
 * wall axis in world units. Both room ids, names and floor areas stay untouched; the override simply stops the wall
 * being generated there. Restoring deletes the override.
 */
export interface BoundaryCut { id: string; rooms: [string, string]; a: number; b: number }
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
  id: string; kind: ControlKind; name: L10n;
  /** Optional group membership (schema 5). Independent equipment has none. */
  group?: string;
  x: number; y: number; rot: 0 | 90 | 180 | 270;
  /** Wall anchor (schema 5). Independent of group membership. */
  anchor?: Anchor;
  /** The wall this object was anchored to is gone and the player chose to detach it. Shown as unresolved in the editor. */
  unresolved?: boolean;
  /** Drain trap (water seal) of a fixture or floor drain. Unknown stays unknown: nothing is inferred from it. */
  trap?: 'intact' | 'ineffective' | 'unknown';
  /** Game parameters of relief and reverse-closure devices. */
  params?: DeviceParams;
  /**
   * Wall devices (schema 6): 'wall' = the wall itself is the connection between two spaces (no duct, no ports);
   * 'duct' = a ducted endpoint that uses its port. Missing = legacy ducted variant for kinds that have a port.
   */
  conn?: 'wall' | 'duct';
  /** Correction of the two spaces a wall device joins, when geometry is ambiguous. Values are room ids or 'out'. */
  sides?: { front?: string; back?: string };
  /** Blower drive capabilities (schema 6). Missing = the original electric two-speed blower. */
  drive?: { electric: boolean; manual: boolean; speeds: 1 | 2 | 3 };
  /** Number of damper positions: 3 (closed, half, open) or 5 (graduated). Missing = 3. */
  steps?: 3 | 5;
  /** Allowed direction of a wall device: 'out' = from the protected side towards the other side, 'in' = reverse, 'both'. */
  flow?: 'out' | 'in' | 'both';
  /**
   * Manual closure capability (schema 7). Only relief devices that are marked closable carry two states: `auto`
   * (Automaattinen: the device responds to pressure on its own) and `closed` (Suljettu: no passage in the idealised
   * game model). Fixed automatic variants omit it. The state itself is the manual setting.
   */
  closable?: boolean;
  /** Installation height above the floor in metres (schema 8). Informational: it does not change the simulation. */
  mountH?: number;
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
  /** control id -> required state id (mandatory). A control in none of these fields is unconstrained. */
  requires: Record<string, string>;
  /** control id -> accepted states (schema 9). Any of them satisfies the mode; the first is the usual one. */
  permits?: Record<string, string[]>;
  /** control id -> further states tolerated while the mode is already active, e.g. a drain opened for use (schema 9). */
  temporary?: Record<string, string[]>;
  /** Positions that depend on each other (schema 9): only `is`, `and`, `or`, `not`, `count` and `same`. */
  condition?: Pred;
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
  | { t: 'env'; k: 'p' | 'T'; op: '>=' | '<='; v: number }
  /** Connected supply (schema 5): `supply` = at least one effective supply path, `filtered` = every effective supply path passes a filter. */
  | { t: 'net'; k: 'supply' | 'filtered' | 'unfiltered' | 'extract' | 'water' | 'sewer' };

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
  schema: 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
  id: string; name: L10n; fictional: boolean; bundled?: boolean;
  blurb?: L10n;
  world: { w: number; h: number };
  rock?: boolean; overview?: boolean;
  rooms: Room[]; walls: Wall[]; openings: Opening[]; decor: Decor[];
  groups: Group[]; controls: Control[]; modes: Mode[]; challenges: Challenge[];
  lines?: Line[]; lights?: Light[]; power?: PowerDef; sim?: SimDef;
  /** Functional network (schema 5). Present = the network decides reachability and `sim` role lists are ignored. */
  net?: Network;
  /** Persistent removals of shared room boundaries (schema 5). */
  cuts?: BoundaryCut[];
  /** Metres per world unit (schema 8). Missing = uncalibrated: no metric values are shown or used. */
  scale?: number;
  /** Default ceiling height in metres (schema 8). */
  height?: number;
  /** Shell leakage in cm2 per m2 of exterior wall (schema 9). Missing = the documented default, 0 = perfectly tight. */
  leakage?: number;
  /** Number of people the shelter is planned for (schema 10). Shown and compared only, never enforced. */
  capacity?: number;
  /** Carbon dioxide settings (schema 10): outdoor and initial indoor level in ppm, and litres per second from one person. See co2.ts for the defaults. */
  co2?: { outdoor?: number; initial?: number; perPerson?: number };
  /** Logical rooms made of merged cells (schema 8). */
  spaces?: Space[];
}

/** Pressures of the air model in Pa relative to the outside, by room id and duct node (v1.7). See atmosphere.ts. */
export interface AirState { p: Record<string, number> }
/** Instrument reading: p is the pressure of the largest room (1 = 100 Pa, limited to the dial), T an illustrative temperature in degrees C. */
export interface EnvState { p: number; T: number }

export interface Run {
  states: Record<string, string>;
  /** Simulated environment. Present only when the layout defines `sim`. Evolves with time, independent of Aktivoi. */
  env?: EnvState;
  /** People by air volume id (`Zone.id`). Volumes without people are left out. See occupancy.ts. */
  occupants?: Record<string, number>;
  /** CO2 as a volume fraction (1e-6 = 1 ppm) by room id and duct node. Present with `air`. See co2.ts. */
  co2?: Record<string, number>;
  /** Bounded record of CO2, pressure, flow and people over simulated time. Present with `air`. See history.ts. */
  history?: import('./history').EnvHistory;
  /** Pressure of every room and duct. Changes only through calculated flows, never through a mode. */
  air?: AirState;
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
  /** Simulated time (ms) at which the synthetic reverse event was started, or null. Fixture only: not a real event model. */
  reverseAt?: number | null;
  /** Virtual marker (v1.6), session only: never saved. See zones.ts. */
  marker?: import('./zones').MarkerState;
}

export interface Failure { code: 'no-target' | 'mode' | 'goal' | 'milestone' | 'meter'; text: L10n; detail: L10n[] }

export type Action =
  | { t: 'set'; c: string; s: string }
  | { t: 'wait'; ms: number }
  | { t: 'request'; m: string }
  | { t: 'activate' }
  | { t: 'event' };
