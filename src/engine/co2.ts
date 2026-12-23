/**
 * Carbon dioxide in the rooms and ducts (v1.8). Plain functions, no React, no clock, no randomness.
 *
 * Every node of the air model holds a well-mixed volume fraction x (m3 CO2 per m3 air, 420e-6 = 420 ppm). For one step dt:
 *
 *   M x' - M0 x = dt * ( sum(Q_in * x_from) - x' * sum(Q_out) + N * G )       M = V (1 + p / P0)
 *
 * M is the air inventory at the pressures before and after the step, Q the flows the air model has just calculated for the
 * same step, x_from the fraction in the node the air comes from (outdoor air: the outdoor fraction), N the people in the room
 * and G what one person gives off (m3/s). Open two-way passages also exchange equal amounts both ways (`mix`).
 *
 * The step is implicit, so it holds at any step size: fractions stay between the lowest and highest source, whatever leaves
 * one volume enters the next, and still air of the same fraction stays exactly as it is. Nothing else changes CO2: filters
 * and recirculation pass it on, and modes are never read. Sources and assumptions: docs/SIMULATION.md.
 */
import { P0, topology } from './atmosphere';
import { solveDense } from './linalg';
import type { Layout, Run } from './types';
import type { Transport } from './zones';

/** Outdoor air, ppm: about the global mean of 2025 (NOAA: 425.6). */
export const DEFAULT_OUTDOOR_PPM = 425;
/** CO2 given off by one sedentary adult at 1.2 met, litres per second (0.31 l/min; the figure used with ASHRAE 62.1 and ASTM D6245). */
export const DEFAULT_CO2_PER_PERSON = 0.0052;
/** Largest value a layout may state: ppm, and l/s for one person. */
export const CO2_LIMITS = { ppm: 100_000, perPerson: 0.1 } as const;
const PPM = 1e-6;
/** A room whose CO2 changes slower than this (ppm/s) counts as still. */
const STILL_PPM = 1e-4;

export interface Co2Settings { outdoorPpm: number; initialPpm: number; /** l/s */ perPerson: number }
export const co2Settings = (l: Layout): Co2Settings => {
  const outdoorPpm = l.co2?.outdoor ?? DEFAULT_OUTDOOR_PPM;
  return { outdoorPpm, initialPpm: l.co2?.initial ?? outdoorPpm, perPerson: l.co2?.perPerson ?? DEFAULT_CO2_PER_PERSON };
};
export const toPpm = (x: number): number => x / PPM;

/** Fractions at the start of a run: the same in every room and duct. */
export const initialCo2 = (l: Layout): Record<string, number> => { const x = co2Settings(l).initialPpm * PPM; return Object.fromEntries(topology(l).nodes.map((n) => [n.id, x])); };

/** People by node of the air model. A layout without a drawn network has one shared volume, so everybody is in it. */
export function occupantsByNode(l: Layout, occupants: Run['occupants']): number[] {
  const t = topology(l);
  if (!l.net) { const all = Object.values(occupants ?? {}).reduce((s, n) => s + n, 0); return t.nodes.map((_, i) => (i === t.ref ? all : 0)); }
  return t.nodes.map((n) => (n.zone ? occupants?.[n.id] ?? 0 : 0));
}

/** Advance CO2 by `dt` seconds with the air movement of the same step. Returns the same object when nothing changes. */
export function stepCo2(l: Layout, states: Record<string, string>, co2: Record<string, number>, occupants: Run['occupants'], dt: number, air: Transport): Record<string, number> {
  const set = co2Settings(l), out = set.outdoorPpm * PPM, nodes = air.nodes, n = nodes.length;
  const x0 = nodes.map((z) => co2[z.id] ?? set.initialPpm * PPM);
  const people = occupantsByNode(l, occupants), gen = people.map((k) => (k * set.perPerson) / 1000);
  // Outdoor air everywhere and nobody breathing: every flow carries the same fraction, so nothing can change.
  if (x0.every((x) => x === out) && gen.every((g) => g === 0)) return co2;
  const a = Array.from({ length: n }, () => new Array<number>(n).fill(0)), b = new Array<number>(n).fill(0);
  const carry = (i: number, j: number, v: number) => {
    if (i >= 0) { a[i][i] += dt * v; if (j >= 0) a[j][i] -= dt * v; } else if (j >= 0) b[j] += dt * v * out;
  };
  let active = false;
  air.links.forEach((k, i) => {
    const q = air.q[i];
    if (q > 0) carry(k.a, k.b, q); else if (q < 0) carry(k.b, k.a, -q);
    // A strong net flow leaves no room for a counter-flow.
    const ex = k.mix ? Math.max(0, k.mix(states) - Math.abs(q)) : 0;
    if (ex > 0) { carry(k.a, k.b, ex); carry(k.b, k.a, ex); }
    if (q !== 0 || ex > 0) active = true;
  });
  if (!active && gen.every((g) => g === 0)) return co2;
  for (let i = 0; i < n; i++) {
    a[i][i] += nodes[i].volume * (1 + air.p1[i] / P0);
    b[i] += x0[i] * nodes[i].volume * (1 + air.p0[i] / P0) + dt * gen[i];
  }
  const x = solveDense(a, b), next: Record<string, number> = {};
  // Beyond 100 % the model means nothing; the limit only keeps absurd inputs finite.
  for (let i = 0; i < n; i++) next[nodes[i].id] = Math.min(1, Math.max(0, x[i]));
  return next;
}

/** Would CO2 still change noticeably? `air` = the air movement of the next second. */
export function co2Moving(l: Layout, run: Pick<Run, 'states' | 'co2' | 'occupants'>, air: Transport): boolean {
  if (!run.co2) return false;
  const next = stepCo2(l, run.states, run.co2, run.occupants, 1, air);
  return next !== run.co2 && air.nodes.some((z) => z.zone && Math.abs(next[z.id] - (run.co2![z.id] ?? next[z.id])) > STILL_PPM * PPM);
}

/** CO2 held in the rooms and ducts, m3 at outdoor pressure. For balances and tests. */
export const co2Inventory = (l: Layout, run: Pick<Run, 'co2' | 'air'>): number =>
  topology(l).nodes.reduce((s, z) => s + (run.co2?.[z.id] ?? 0) * z.volume * (1 + (run.air?.p[z.id] ?? 0) / P0), 0);

/** Stored fractions that still fit the layout. A missing or damaged value gets the initial one. Null when nothing usable is stored. */
export function sanitiseCo2(l: Layout, raw: unknown): Record<string, number> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>, init = initialCo2(l);
  return Object.fromEntries(Object.keys(init).map((id) => { const v = Object.prototype.hasOwnProperty.call(o, id) ? o[id] : undefined; return [id, typeof v === 'number' && v >= 0 && v <= 1 ? v : init[id]]; }));
}

export interface Co2Reading {
  outdoorPpm: number;
  /** Volume-weighted mean and highest room, ppm. */
  meanPpm: number; maxPpm: number;
  /** One entry per air volume. A layout without a drawn network has a single one, `suoja`. */
  rooms: { id: string; ppm: number; occupants: number; /** l/s given off by the people in it. */ generationLps: number }[];
}
/** CO2 of every room in ppm, or null when the layout has no air simulation. */
export function co2Readings(l: Layout, run: Pick<Run, 'co2' | 'occupants'>): Co2Reading | null {
  if (!run.co2) return null;
  const set = co2Settings(l), t = topology(l), people = occupantsByNode(l, run.occupants);
  const rooms = t.nodes.flatMap((z, i) => (z.zone ? [{ id: z.id, ppm: toPpm(run.co2![z.id] ?? set.initialPpm * PPM), occupants: people[i], generationLps: people[i] * set.perPerson, v: z.volume }] : []));
  const vol = rooms.reduce((s, r) => s + r.v, 0);
  return { outdoorPpm: set.outdoorPpm, meanPpm: vol > 0 ? rooms.reduce((s, r) => s + r.ppm * r.v, 0) / vol : set.outdoorPpm, maxPpm: rooms.reduce((m, r) => Math.max(m, r.ppm), 0), rooms: rooms.map(({ v: _v, ...r }) => { void _v; return r; }) };
}
