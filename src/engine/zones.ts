// Air zones and the virtual marker (v1.6). A zone is a set of cells joined by fully removed walls. Zones are linked
// through open doors, open transfer devices, free openings and partly removed walls. An explicit exterior node
// ('out') closes the graph. The marker ("Merkkiaine") is a harmless virtual tracer: a relative concentration per zone,
// 0..1, that mixes through the links. It shows connectivity and mixing only. It is NOT airflow, pressure or a
// ventilation calculation, and the shelter-level pressure and temperature model never reads it.
import { sharedBoundaries } from './walls';
import { OUT, wallInfo, passOf, roomsAt } from './wallconn';
import { cellGroups, fullyCut, isCalibrated, roomDims } from './plan';
import { isDoorLike } from './physics';
import type { Control, L10n, Layout } from './types';

export const EXTERIOR = OUT;
/** Game constant: effective exchange speed through an opening, metres per second. Invented, not measured. */
export const MIX_VEL = 1.0;
/** Default opening heights (m) when the plan does not state one. */
const HEIGHT: Partial<Record<Control['kind'], number>> = { transfer: 0.3, transferdamper: 0.3, wallvent: 0.3 };
export const DEFAULT_OPEN_H = 2.0;
/** Stability limit of the explicit scheme: dt * sum(g) / V per substep. */
const MAX_STEP = 0.4;

export interface Zone { id: string; cells: string[]; name: L10n; /** m3, null while uncalibrated or without a height */ volume: number | null; area: number | null }
export type LinkKind = 'door' | 'transfer' | 'vent' | 'opening' | 'cut';
export interface Link {
  id: string; kind: LinkKind;
  /** Zone ids, or 'out'. For a one-way device, exchange runs only from `a` to `b` when `oneWay` is set. */
  a: string; b: string;
  /** Opening width in world units and height in metres. */
  width: number; height: number;
  /** The controlling object, when there is one. */
  control?: string;
  /** Direction limit: air may only go a -> b. Absent = both ways. */
  oneWay?: boolean;
  /** Always passes (free opening, partly removed wall, fixed grille). */
  fixed: boolean;
  /** World position of the passage, for drawing. */
  x: number; y: number;
}
export interface ZoneGraph { zones: Zone[]; links: Link[]; zoneOf: Record<string, string>; calibrated: boolean }

const cache = new WeakMap<Layout, ZoneGraph>();

/** Geometry-only graph. Cached per layout object; states are applied later by `passage`. */
export function zoneGraph(l: Layout): ZoneGraph {
  const hit = cache.get(l); if (hit) return hit;
  const groups = cellGroups(l);
  const zoneOf: Record<string, string> = {};
  const zones: Zone[] = groups.map((cells) => {
    const sp = (l.spaces ?? []).find((s) => cells.includes(s.cells[0]));
    const first = l.rooms.find((r) => r.id === cells[0])!;
    const id = sp ? sp.id : cells.length === 1 ? cells[0] : cells.slice().sort()[0];
    cells.forEach((c) => { zoneOf[c] = id; });
    const ds = cells.map((c) => roomDims(l, l.rooms.find((r) => r.id === c)!));
    const area = ds.every((d) => d.area !== null) ? ds.reduce((s, d) => s + (d.area as number), 0) : null;
    const volume = ds.every((d) => d.volume !== null) ? ds.reduce((s, d) => s + (d.volume as number), 0) : null;
    return { id, cells, name: sp ? sp.name : first.name, volume, area };
  });
  const links: Link[] = [];
  const zOf = (cell: string | null): string | null => (cell === null ? null : cell === OUT ? OUT : zoneOf[cell] ?? null);
  // Doors and wall devices (anchored objects with two sides).
  for (const c of l.controls) {
    const kind: LinkKind | null = isDoorLike(c) ? 'door' : c.kind === 'transfer' || c.kind === 'transferdamper' ? 'transfer' : c.kind === 'wallvent' ? 'vent' : null;
    if (!kind || !c.anchor || c.unresolved) continue;
    const info = wallInfo(l, { ...c, conn: kind === 'door' ? c.conn : 'wall' });
    const sd = info.sides; if (!sd.valid) continue;
    const a = zOf(sd.front), b = zOf(sd.back);
    if (!a || !b || a === b) continue;
    const op = l.openings.find((o) => o.owner === c.id);
    const width = op ? op.len : (c.kind === 'wallvent' || kind === 'transfer' ? 60 : 60);
    const height = op?.h ?? HEIGHT[c.kind] ?? DEFAULT_OPEN_H;
    const dir = kind === 'door' ? 'both' : passOf(l, { ...c, conn: 'wall' });
    const oneWay = dir === 'f2b' || dir === 'b2f';
    links.push({ id: c.id, kind, a: dir === 'b2f' ? b : a, b: dir === 'b2f' ? a : b, width, height, control: c.id, x: c.x, y: c.y, ...(oneWay ? { oneWay: true } : {}), fixed: c.kind === 'transfer' });
  }
  // Free openings (no owner) and partly removed walls join the two sides for good.
  const seen = new Set(links.map((x) => x.control));
  for (const o of l.openings) {
    if (o.owner && seen.has(o.owner)) continue;
    if (o.owner) continue; // owned by something that is not a link (a duct, a hatch kind without sides): not a free passage
    const mx = o.dir === 'h' ? o.x + o.len / 2 : o.x, my = o.dir === 'h' ? o.y : o.y + o.len / 2;
    const off = 10;
    const f = roomsAt(l, mx + (o.dir === 'v' ? off : 0), my + (o.dir === 'h' ? off : 0))[0] ?? null;
    const bk = roomsAt(l, mx - (o.dir === 'v' ? off : 0), my - (o.dir === 'h' ? off : 0))[0] ?? null;
    const a = zOf(f ?? OUT), b = zOf(bk ?? OUT);
    if (a && b && a !== b) links.push({ id: o.id, kind: 'opening', a, b, width: o.len, height: o.h ?? DEFAULT_OPEN_H, fixed: true, x: mx, y: my });
  }
  for (const s of sharedBoundaries(l)) {
    if (fullyCut(l, s)) continue;
    const cuts = (l.cuts ?? []).filter((c) => [...c.rooms].sort().join('|') === s.key);
    const len = cuts.reduce((m, c) => m + Math.max(0, Math.min(c.b, s.b) - Math.max(c.a, s.a)), 0);
    const a = zoneOf[s.rooms[0]], b = zoneOf[s.rooms[1]];
    if (len > 0 && a && b && a !== b) links.push({ id: `cut:${s.key}`, kind: 'cut', a, b, width: len, height: DEFAULT_OPEN_H, fixed: true, x: s.dir === 'v' ? s.c : (s.a + s.b) / 2, y: s.dir === 'v' ? (s.a + s.b) / 2 : s.c });
  }
  const g: ZoneGraph = { zones, links, zoneOf, calibrated: isCalibrated(l) && zones.every((z) => z.volume !== null) };
  cache.set(l, g);
  return g;
}

/** Fraction of a link that passes in the given states, 0..1. */
export function passage(l: Layout, k: Link, states: Record<string, string>): number {
  if (k.fixed) return 1;
  const c = l.controls.find((x) => x.id === k.control); if (!c) return 0;
  return states[c.id] === 'open' ? 1 : 0;
}
/** Exchange coefficient in m3/s for the current states. */
export function conductance(l: Layout, k: Link, states: Record<string, string>): number {
  const s = l.scale ?? 0;
  return MIX_VEL * k.width * s * k.height * passage(l, k, states);
}

/* -------------------------------------------------------------------------------------------------- marker */
export interface MarkerState {
  /** Relative concentration per zone id, 0..1. The exterior is always 0. */
  c: Record<string, number>;
  /** Zone the pulse was released in. The value there is the 100 % reference. */
  zone: string | null;
  paused: boolean;
  /** Simulated seconds since the pulse. */
  t: number;
}
export const emptyMarker = (l: Layout): MarkerState => ({ c: Object.fromEntries(zoneGraph(l).zones.map((z) => [z.id, 0])), zone: null, paused: false, t: 0 });
export const markerEnabled = (l: Layout): boolean => zoneGraph(l).calibrated && zoneGraph(l).zones.length > 0;

/** Release the pulse: the chosen zone goes to 1 (100 %), every other zone to 0. */
export function pulse(l: Layout, zone: string): MarkerState {
  const g = zoneGraph(l);
  const z = g.zones.find((q) => q.id === zone) ? zone : g.zones[0]?.id ?? null;
  const m = emptyMarker(l);
  if (z) m.c[z] = 1;
  m.zone = z;
  return m;
}

/** Marker amount in units of m3 (relative concentration times volume). Conserved by the exchange. */
export function markerMass(l: Layout, m: MarkerState): number {
  return zoneGraph(l).zones.reduce((s, z) => s + (m.c[z.id] ?? 0) * (z.volume ?? 0), 0);
}

/** Advance the marker by `dt` seconds. Well-mixed zones, conservative exchange, bounded in [0, 1]. Pure. */
export function stepMarker(l: Layout, states: Record<string, string>, m: MarkerState, dt: number): MarkerState {
  if (m.paused || dt <= 0) return m;
  const g = zoneGraph(l); if (!g.calibrated) return m;
  const vol = new Map(g.zones.map((z) => [z.id, z.volume as number]));
  const act = g.links.map((k) => ({ k, g: conductance(l, k, states) })).filter((x) => x.g > 0);
  const load = new Map<string, number>();
  for (const { k, g: gg } of act) for (const id of [k.a, k.b]) if (id !== EXTERIOR) load.set(id, (load.get(id) ?? 0) + gg);
  let worst = 0;
  for (const [id, sum] of load) worst = Math.max(worst, (sum / (vol.get(id) as number)) * dt);
  const n = Math.max(1, Math.ceil(worst / MAX_STEP));
  const h = dt / n;
  let c = m.c;
  for (let i = 0; i < n; i++) {
    const d: Record<string, number> = {};
    for (const { k, g: gg } of act) {
      const ca = k.a === EXTERIOR ? 0 : c[k.a] ?? 0, cb = k.b === EXTERIOR ? 0 : c[k.b] ?? 0;
      // flux from a to b (positive) in m3/s of marker
      const flux = k.oneWay ? gg * Math.max(0, ca) : gg * (ca - cb);
      if (k.a !== EXTERIOR) d[k.a] = (d[k.a] ?? 0) - flux;
      if (k.b !== EXTERIOR) d[k.b] = (d[k.b] ?? 0) + flux;
    }
    const nx: Record<string, number> = {};
    for (const z of g.zones) nx[z.id] = Math.min(1, Math.max(0, (c[z.id] ?? 0) + (h * (d[z.id] ?? 0)) / (vol.get(z.id) as number)));
    c = nx;
  }
  return { ...m, c, t: m.t + dt };
}

/** Net marker flux of each link in m3/s (positive = from a to b), for the arrows of the overlay. */
export function linkFlux(l: Layout, states: Record<string, string>, m: MarkerState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of zoneGraph(l).links) {
    const gg = conductance(l, k, states); if (gg <= 0) { out[k.id] = 0; continue; }
    const ca = k.a === EXTERIOR ? 0 : m.c[k.a] ?? 0, cb = k.b === EXTERIOR ? 0 : m.c[k.b] ?? 0;
    out[k.id] = k.oneWay ? gg * Math.max(0, ca) : gg * (ca - cb);
  }
  return out;
}

/** Run a pulse for `seconds` with fixed states. Deterministic. Used for the closed-versus-open comparison. */
export function simulateMarker(l: Layout, states: Record<string, string>, zone: string, seconds: number, dt = 0.5): MarkerState {
  let m = pulse(l, zone);
  for (let t = 0; t < seconds - 1e-9; t += dt) m = stepMarker(l, states, m, Math.min(dt, seconds - t));
  return m;
}

/** Colour scale of the marker tint. Fixed: it never rescales to the data, so the tint and the number always agree. */
export const MARKER_STOPS: { at: number; rgb: [number, number, number] }[] = [
  { at: 0, rgb: [251, 246, 232] }, { at: 0.25, rgb: [190, 224, 214] }, { at: 0.5, rgb: [93, 178, 170] }, { at: 0.75, rgb: [31, 122, 140] }, { at: 1, rgb: [14, 58, 94] },
];
export function markerColour(v: number): string {
  const x = Math.min(1, Math.max(0, v));
  for (let i = 1; i < MARKER_STOPS.length; i++) {
    const a = MARKER_STOPS[i - 1], b = MARKER_STOPS[i];
    if (x <= b.at) { const t = (x - a.at) / (b.at - a.at); return `rgb(${a.rgb.map((q, j) => Math.round(q + (b.rgb[j] - q) * t)).join(',')})`; }
  }
  return `rgb(${MARKER_STOPS[4].rgb.join(',')})`;
}
export const pct = (v: number): string => `${Math.round(Math.min(1, Math.max(0, v)) * 100)} %`;

