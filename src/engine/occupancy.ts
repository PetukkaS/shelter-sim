/**
 * People in the shelter (v1.8): a whole number per air volume. No individuals, no positions, no walking.
 *
 * The layout states how many are in each room when a run starts (`Room.occupants`). The run holds the present numbers by
 * volume id (`Zone.id`, so a merged room has one number). Plain functions, they return the same run when nothing changes.
 */
import { LIMITS } from './limits';
import { BUNDLED_HEIGHT, BUNDLED_SCALE, floorUnits } from './plan';
import { zoneGraph } from './zones';
import type { L10n, Layout, Room, Run } from './types';

export type Occupants = Record<string, number>;
const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;

/** Occupancy at the start of a run. Merged rooms add up. */
export function initialOccupants(l: Layout): Occupants {
  const out: Occupants = {};
  for (const z of zoneGraph(l).zones) {
    const n = z.cells.reduce((s, id) => s + (l.rooms.find((r) => r.id === id)?.occupants ?? 0), 0);
    if (n > 0) out[z.id] = n;
  }
  return out;
}
export const occupantsIn = (run: Pick<Run, 'occupants'>, zone: string): number => run.occupants?.[zone] ?? 0;
export const totalOccupants = (run: Pick<Run, 'occupants'>): number => Object.values(run.occupants ?? {}).reduce((s, n) => s + n, 0);

/** Players may change occupancy in free play only. A challenge keeps the numbers of the layout. */
export const canEditOccupancy = (run: Pick<Run, 'challengeId'>): boolean => run.challengeId === null;
/** The most people one volume can hold in the model: the limit of a room, times the merged rooms. */
const roof = (l: Layout, zone: string): number | null => { const z = zoneGraph(l).zones.find((q) => q.id === zone); return z ? LIMITS.occupants * z.cells.length : null; };
const put = (o: Occupants, zone: string, n: number): Occupants => { const { [zone]: _z, ...rest } = o; void _z; return n > 0 ? { ...rest, [zone]: n } : rest; };

/** People arrive in or leave the shelter: set the number in one volume. Refuses anything but a whole number in range. */
export function setOccupants(l: Layout, run: Run, zone: string, n: number): Run {
  const max = roof(l, zone);
  if (!canEditOccupancy(run) || max === null || !isCount(n) || n > max || occupantsIn(run, zone) === n) return run;
  return { ...run, occupants: put(run.occupants ?? {}, zone, n) };
}
/** Move up to `n` people between two volumes, no more than are there or fit. The total never changes. */
export function moveOccupants(l: Layout, run: Run, from: string, to: string, n: number): Run {
  const max = roof(l, to);
  if (!canEditOccupancy(run) || from === to || roof(l, from) === null || max === null || !isCount(n)) return run;
  const k = Math.min(n, occupantsIn(run, from), max - occupantsIn(run, to));
  if (k <= 0) return run;
  return { ...run, occupants: put(put(run.occupants ?? {}, from, occupantsIn(run, from) - k), to, occupantsIn(run, to) + k) };
}

/** Editor: initial number of people in one room, 0 clears it. The layout itself is returned for an invalid number. */
export function setInitialOccupants(l: Layout, roomId: string, n: number): Layout {
  if (!isCount(n) || n > LIMITS.occupants || !l.rooms.some((r) => r.id === roomId)) return l;
  return { ...l, rooms: l.rooms.map((r): Room => { if (r.id !== roomId) return r; const { occupants: _o, ...q } = r; void _o; return n > 0 ? { ...q, occupants: n } : q; }) };
}

/** Stored numbers that still fit the layout, or null: then the numbers of the layout apply. Nobody is dropped silently. */
export function sanitiseOccupants(l: Layout, raw: unknown): Occupants | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Occupants = {};
  for (const [id, n] of Object.entries(raw)) {
    const max = roof(l, id);
    if (max === null || !isCount(n) || n > max) return null;
    if (n > 0) out[id] = n;
  }
  return out;
}

export interface RoomOccupancy { id: string; name: L10n; occupants: number; /** m2 and m3, with the default dimensions when `calibrated` is false. */ area: number; volume: number; /** Null in an empty room. */ areaPer: number | null; volumePer: number | null }
export interface OccupancyReading {
  rooms: RoomOccupancy[]; total: number; area: number; volume: number; areaPer: number | null; volumePer: number | null; calibrated: boolean;
  /** Planned number of people and how many places are left (negative = over). Null when the layout states none. */
  capacity: number | null; free: number | null;
}
export function occupancyReadings(l: Layout, run: Pick<Run, 'occupants'>): OccupancyReading {
  const g = zoneGraph(l), s = l.scale && l.scale > 0 ? l.scale : BUNDLED_SCALE;
  const per = (v: number, n: number) => (n > 0 ? v / n : null);
  const rooms = g.zones.map((z) => {
    let area = 0, volume = 0;
    for (const id of z.cells) { const r = l.rooms.find((q) => q.id === id)!, a = floorUnits(l, r) * s * s; area += a; volume += a * (r.height ?? l.height ?? BUNDLED_HEIGHT); }
    const n = occupantsIn(run, z.id);
    return { id: z.id, name: z.name, occupants: n, area, volume, areaPer: per(area, n), volumePer: per(volume, n) };
  });
  const total = totalOccupants(run), area = rooms.reduce((m, r) => m + r.area, 0), volume = rooms.reduce((m, r) => m + r.volume, 0);
  return { rooms, total, area, volume, areaPer: per(area, total), volumePer: per(volume, total), calibrated: g.calibrated, capacity: l.capacity ?? null, free: l.capacity === undefined ? null : l.capacity - total };
}
