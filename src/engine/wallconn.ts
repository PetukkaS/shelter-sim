/**
 * Wall openings (schema 6): the wall itself is a connection between two identified spaces, or between a room and the
 * outside. Nothing here needs a duct. The spaces are derived from the wall geometry on every call, so moving,
 * resizing or deleting a wall changes the answer at once; an explicit correction (`Control.sides`) wins.
 *
 * STATUS: game-design model. The engine has one protected zone, so it cannot tell internal zone pressures apart. An
 * internal wall connection is shown as a connection but never produces an exterior flow. Direction, passage and flow
 * values are illustrative game responses, not engineering results.
 */
import { connOf, isWallDevKind } from './kinds';
import { EVENT_S, deviceState, eventTime, hasRelief, isClosable, manualClosed, paramsOf } from './devices';
import type { DeviceState } from './devices';
import { WALL_T, anchorPos } from './walls';
import type { Control, Layout, Room } from './types';

/** Value used for the open air outside every room. */
export const OUT = 'out';

export interface WallSides {
  /** The anchor still points at an existing wall. */
  valid: boolean;
  /** Space the body faces (room id or OUT), null when unresolved. */
  front: string | null; back: string | null;
  /** Geometry alone could not decide: overlapping rooms, or both sides in the same space. */
  ambiguous: boolean;
  /** At least one side was set by the player instead of derived. */
  corrected: boolean;
}

const inside = (r: Room, x: number, y: number) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
export const roomsAt = (l: Layout, x: number, y: number): string[] => l.rooms.filter((r) => inside(r, x, y)).map((r) => r.id);

/** The two spaces on either side of a wall-mounted object. */
export function wallSides(l: Layout, c: Control): WallSides {
  const none: WallSides = { valid: false, front: null, back: null, ambiguous: false, corrected: false };
  if (!c.anchor || c.unresolved) return none;
  const pos = anchorPos(l, c.anchor);
  if (!pos) return none;
  const off = WALL_T / 2 + 6;
  const nx = pos.dir === 'v' ? 1 : 0, ny = pos.dir === 'h' ? 1 : 0;
  const s = c.anchor.side;
  const at = (k: number) => roomsAt(l, pos.x + nx * s * off * k, pos.y + ny * s * off * k);
  const f = at(1), b = at(-1);
  const exists = (id: string | undefined) => id === OUT || (!!id && l.rooms.some((r) => r.id === id));
  const pick = (found: string[], over: string | undefined) => (exists(over) ? over! : found.length ? found[0] : OUT);
  const front = pick(f, c.sides?.front), back = pick(b, c.sides?.back);
  const corrected = exists(c.sides?.front) || exists(c.sides?.back);
  const overlap = (f.length > 1 && !exists(c.sides?.front)) || (b.length > 1 && !exists(c.sides?.back));
  const same = front === back;
  return { valid: true, front, back, ambiguous: (overlap || same) && !(corrected && !same && !overlap), corrected };
}

export interface WallInfo {
  sides: WallSides;
  /** One side is the outside, the other a room. */
  exterior: boolean;
  /** Both sides are rooms (two different spaces). */
  internal: boolean;
  allowOut: boolean; allowIn: boolean;
  /** Counts as one physical opening in the simulation (standalone, anchored, exterior, unambiguous). */
  counted: boolean;
  /** Short reason when the device contributes nothing, else null. */
  problem: null | 'no-wall' | 'ambiguous' | 'same-space' | 'internal' | 'ducted';
}

export const defaultFlow = (k: Control['kind']): NonNullable<Control['flow']> => (k === 'wallvent' || k === 'transfer' || k === 'transferdamper' ? 'both' : 'out');

export function wallInfo(l: Layout, c: Control): WallInfo {
  const sides = wallSides(l, c);
  const flow = c.flow ?? defaultFlow(c.kind);
  const allowOut = flow !== 'in', allowIn = flow !== 'out';
  const base = { sides, allowOut, allowIn };
  if (connOf(c) !== 'wall') return { ...base, exterior: false, internal: false, counted: false, problem: 'ducted' };
  if (!sides.valid) return { ...base, exterior: false, internal: false, counted: false, problem: 'no-wall' };
  const exterior = (sides.front === OUT) !== (sides.back === OUT);
  const internal = sides.front !== OUT && sides.back !== OUT && sides.front !== sides.back;
  if (sides.front === sides.back && !sides.corrected) return { ...base, exterior: false, internal: false, counted: false, problem: 'same-space' };
  if (sides.ambiguous) return { ...base, exterior, internal, counted: false, problem: 'ambiguous' };
  return { ...base, exterior, internal, counted: exterior, problem: internal ? 'internal' : exterior ? null : 'same-space' };
}

/** Standalone wall devices that count once as an exterior opening. */
export const exteriorWallDevices = (l: Layout): { c: Control; info: WallInfo }[] => {
  const out: { c: Control; info: WallInfo }[] = [];
  // Transfer devices never enter the shelter-level pressure model (they are only air zone links).
  for (const c of l.controls) { if (!isWallDevKind(c.kind) || connOf(c) !== 'wall' || c.kind === 'transfer' || c.kind === 'transferdamper') continue; const info = wallInfo(l, c); if (info.counted) out.push({ c, info }); }
  return out;
};

/** Passage of a standalone wall device as a fraction of fully open. Keeps the user setting apart from the automatic position. */
export function wallFraction(c: Control, sid: string | undefined, p: number, simMs: number, reverseAt: number | null | undefined): { fraction: number; auto: DeviceState | null } {
  if (c.kind === 'wallvent' || c.kind === 'transferdamper') return { fraction: sid === 'open' ? 1 : 0, auto: null };
  if (c.kind === 'transfer') return { fraction: 1, auto: null };
  const auto = deviceState(c, p, simMs, reverseAt, manualClosed(c, sid === undefined ? undefined : { [c.id]: sid }));
  return { fraction: auto.fraction, auto };
}

export type WallFlow = 'out' | 'in' | 'none' | 'blocked' | 'internal' | 'unresolved';
export interface WallObs {
  info: WallInfo;
  /** What the player set: the state id of a plain wall vent. Automatic devices have no setting. */
  setting: string | null;
  /** Automatic position (relief and closure behaviour), or null for a plain vent. */
  auto: DeviceState | null;
  /** Effective opening, fraction of fully open (game value). */
  fraction: number;
  /** Observed flow direction. Never implied by the absence of overpressure. */
  flow: WallFlow;
  /** The synthetic event is what admits the inward flow. */
  event: boolean;
}

export interface WallRun { states: Record<string, string>; env?: { p: number }; simMs: number; reverseAt?: number | null }

/** The state of one wall device as three separate things: setting, automatic position, observed flow. */
export function observeWall(l: Layout, c: Control, run: WallRun): WallObs {
  const info = wallInfo(l, c);
  const p = run.env?.p ?? 0;
  const { fraction, auto } = wallFraction(c, run.states[c.id], p, run.simMs, run.reverseAt);
  const setting = c.kind === 'wallvent' || c.kind === 'transferdamper' || isClosable(c) ? run.states[c.id] ?? c.initial : null;
  const mk = (flow: WallFlow, event = false): WallObs => ({ info, setting, auto, fraction, flow, event });
  if (info.problem === 'no-wall' || info.problem === 'ambiguous' || info.problem === 'same-space' || info.problem === 'ducted') return mk('unresolved');
  if (!info.exterior) return mk('internal');
  if (fraction <= 0) return mk('none');
  const t = eventTime(run.simMs, run.reverseAt);
  if (t !== null && t < EVENT_S && info.allowIn) return mk('in', true);
  const cand = p > 0.02 ? 'out' : p < -0.02 ? 'in' : 'none';
  if (cand === 'none') return mk('none');
  return mk((cand === 'out' ? info.allowOut : info.allowIn) ? cand : 'blocked');
}

/** Does the device respond to the pressure on its own (relief behaviour)? */
export const isAutomatic = (c: Control): boolean => c.kind !== 'wallvent';
export const hasThreshold = (c: Control): boolean => hasRelief(c.kind);
export const thresholdOf = (c: Control): number => paramsOf(c).threshold;

/** Which way air may pass a standalone wall device, as front-to-back (f2b), back-to-front (b2f) or both. null = unresolved. */
export function passOf(l: Layout, c: Control): 'f2b' | 'b2f' | 'both' | null {
  const info = wallInfo(l, c);
  if (!info.sides.valid) return null;
  const flow = c.flow ?? defaultFlow(c.kind);
  if (flow === 'both') return 'both';
  // 'out' runs from the protected room towards the outside; between two rooms it runs from the front to the back.
  const outIsF2b = info.exterior ? info.sides.back === OUT : true;
  return (flow === 'out') === outIsF2b ? 'f2b' : 'b2f';
}
