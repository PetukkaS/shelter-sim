/**
 * Wall openings (schema 6): the wall itself is a connection between two identified spaces, or between a room and the
 * outside. Nothing here needs a duct. The spaces are derived from the wall geometry on every call, so moving,
 * resizing or deleting a wall changes the answer at once; an explicit correction (`Control.sides`) wins.
 *
 * STATUS: game-design model. The air exchanged through these openings is calculated in atmosphere.ts; this file only says
 * what an opening joins, how far it is open and which way it may pass air.
 */
import { connOf } from './kinds';
import { EVENT_S, deviceState, eventTime, hasRelief, isClosable, manualClosed, paramsOf } from './devices';
import type { DeviceState } from './devices';
import { cellGroups, containsRoom } from './plan';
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

/** How far beside a wall joint the neighbouring rooms are looked for, world units. */
const JOINT = 4;
const inside = (r: Room, x: number, y: number) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
/** Rooms that cover a point, innermost first: a room drawn inside another one takes its floor from it. */
export const roomsAt = (l: Layout, x: number, y: number): string[] => {
  const hit = l.rooms.filter((r) => inside(r, x, y));
  return (hit.length > 1 ? hit.sort((a, b) => a.w * a.h - b.w * b.h) : hit).map((r) => r.id);
};
/** Do these rooms lie one inside the next? Then the first one owns the point and nothing is ambiguous. */
const nested = (l: Layout, ids: string[]): boolean => ids.every((id, i) => i === 0 || containsRoom(l.rooms.find((r) => r.id === id)!, l.rooms.find((r) => r.id === ids[i - 1])!));

/** Representative room of every enclosed volume: rooms joined by fully removed walls share one. */
const groupCache = new WeakMap<object, { key: unknown; of: Map<string, string> }>();
export function sameVolume(l: Layout, a: string | null, b: string | null): boolean {
  if (a === b) return true;
  if (a === null || b === null || a === OUT || b === OUT || !l.cuts?.length) return false;
  let hit = groupCache.get(l.rooms);
  if (!hit || hit.key !== l.cuts) { hit = { key: l.cuts, of: new Map(cellGroups(l).flatMap((g) => g.map((id): [string, string] => [id, g[0]]))) }; groupCache.set(l.rooms, hit); }
  return hit.of.get(a) !== undefined && hit.of.get(a) === hit.of.get(b);
}

/** World units of a room's edges that face the outside: no room, inner or neighbouring, lies on the other side. */
export function exteriorUnits(l: Layout, r: Room): number {
  const off = WALL_T / 2 + 6;
  let sum = 0;
  for (const e of ['n', 's', 'w', 'e'] as const) {
    const h = e === 'n' || e === 's', lo = h ? r.x : r.y, hi = lo + (h ? r.w : r.h);
    const c = e === 'n' ? r.y : e === 's' ? r.y + r.h : e === 'w' ? r.x : r.x + r.w, out = e === 'n' || e === 'w' ? -off : off;
    const at = [...new Set([lo, hi, ...l.rooms.flatMap((q) => (h ? [q.x, q.x + q.w] : [q.y, q.y + q.h])).filter((v) => v > lo && v < hi)])].sort((a, b) => a - b);
    for (let i = 0; i + 1 < at.length; i++) {
      const m = (at[i] + at[i + 1]) / 2, find = (d: number) => (h ? roomsAt(l, m, c + d) : roomsAt(l, c + d, m));
      const own = find(-out)[0];
      if (!find(out).length && (own === undefined || own === r.id || !containsRoom(r, l.rooms.find((q) => q.id === own)!))) sum += at[i + 1] - at[i];
    }
  }
  return sum;
}

/** The two spaces on either side of a wall-mounted object. */
export function wallSides(l: Layout, c: Control): WallSides {
  const none: WallSides = { valid: false, front: null, back: null, ambiguous: false, corrected: false };
  if (!c.anchor || c.unresolved) return none;
  const pos = anchorPos(l, c.anchor);
  if (!pos) return none;
  const off = WALL_T / 2 + 6;
  const nx = pos.dir === 'v' ? 1 : 0, ny = pos.dir === 'h' ? 1 : 0;
  const s = c.anchor.side;
  const edgeRoom = c.anchor.edge ? c.anchor.ref : null;
  // The side of the wall that lies inside the room whose edge carries the object.
  const inward = c.anchor.edge === 'n' || c.anchor.edge === 'w' ? 1 : -1;
  const probe = (k: number, t: number) => roomsAt(l, pos.x + nx * s * off * k + ny * t, pos.y + ny * s * off * k + nx * t);
  const at = (k: number): { ids: string[]; clear: boolean } => {
    let ids = probe(k, 0);
    if (!ids.length) {
      // Exactly where another wall meets this one the point lies on that wall. Look just beside it, on both sides.
      const u = probe(k, -JOINT), v = probe(k, JOINT);
      if (u.length && v.length && u[0] !== v[0]) return { ids: [u[0], v[0]], clear: sameVolume(l, u[0], v[0]) };
      ids = u.length ? u : v;
    }
    if (ids.length < 2) return { ids, clear: true };
    if (nested(l, ids)) return { ids, clear: edgeRoom === null || !ids.includes(edgeRoom) || ids[0] === edgeRoom || s * k !== inward };
    // Rooms that partly overlap: the edge belongs to its own room, so that room is on its inner side.
    if (s * k === inward && edgeRoom && ids.includes(edgeRoom)) return { ids: [edgeRoom, ...ids.filter((q) => q !== edgeRoom)], clear: true };
    return { ids, clear: false };
  };
  const pf = at(1), pb = at(-1), f = pf.ids, b = pb.ids;
  const exists = (id: string | undefined) => id === OUT || (!!id && l.rooms.some((r) => r.id === id));
  const pick = (found: string[], over: string | undefined) => (exists(over) ? over! : found.length ? found[0] : OUT);
  const front = pick(f, c.sides?.front), back = pick(b, c.sides?.back);
  const corrected = exists(c.sides?.front) || exists(c.sides?.back);
  const overlap = (!pf.clear && !exists(c.sides?.front)) || (!pb.clear && !exists(c.sides?.back));
  const same = sameVolume(l, front, back);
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
  const internal = sides.front !== OUT && sides.back !== OUT && !sameVolume(l, sides.front, sides.back);
  if (sameVolume(l, sides.front, sides.back) && !sides.corrected) return { ...base, exterior: false, internal: false, counted: false, problem: 'same-space' };
  if (sides.ambiguous) return { ...base, exterior, internal, counted: false, problem: 'ambiguous' };
  return { ...base, exterior, internal, counted: exterior, problem: internal ? 'internal' : exterior ? null : 'same-space' };
}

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

export interface WallRun {
  states: Record<string, string>; env?: { p: number }; simMs: number; reverseAt?: number | null;
  /** Calculated pressure across this opening and its flow (localAir in atmosphere.ts). Missing = judged from `env`. */
  local?: { p: number; outLps: number | null };
}

/** The state of one wall device as three separate things: setting, automatic position, observed flow. */
export function observeWall(l: Layout, c: Control, run: WallRun): WallObs {
  const info = wallInfo(l, c);
  const p = run.local?.p ?? run.env?.p ?? 0;
  const { fraction, auto } = wallFraction(c, run.states[c.id], p, run.simMs, run.reverseAt);
  const setting = c.kind === 'wallvent' || c.kind === 'transferdamper' || isClosable(c) ? run.states[c.id] ?? c.initial : null;
  const mk = (flow: WallFlow, event = false): WallObs => ({ info, setting, auto, fraction, flow, event });
  if (info.problem === 'no-wall' || info.problem === 'ambiguous' || info.problem === 'same-space' || info.problem === 'ducted') return mk('unresolved');
  if (!info.exterior) return mk('internal');
  if (fraction <= 0) return mk('none');
  const t = eventTime(run.simMs, run.reverseAt);
  const q = run.local?.outLps;
  if (typeof q === 'number' && Math.abs(q) > 0.05) return mk(q > 0 ? 'out' : 'in', q < 0 && t !== null && t < EVENT_S);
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
