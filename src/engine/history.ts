/**
 * Short record of the simulated environment for charts (v1.8). Samples lie on whole multiples of an interval in simulated
 * time. When the record is full, every other sample goes and the interval doubles: it always covers the whole run, at a
 * bounded size, and does not depend on speed or frame rate. Plain functions.
 */
import { airflows, topology } from './atmosphere';
import { occupantsByNode, toPpm } from './co2';
import type { Layout, Run } from './types';
import type { Transport } from './zones';

export interface HistorySample {
  /** Simulated seconds. */
  t: number;
  /** One value per room, in the order of `EnvHistory.rooms`: ppm, Pa, air flowing in (l/s) and people. */
  co2: number[]; pa: number[]; lps: number[]; occ: number[];
  /** Outdoor air entering the shelter by any route, l/s. */
  fresh: number;
}
export interface EnvHistory { /** Seconds between samples. */ every: number; rooms: string[]; samples: HistorySample[] }

const FIRST_EVERY = 1;
/** Most samples kept: 240 in a small shelter, fewer with many rooms so that a save stays small. */
export const maxSamples = (rooms: number): number => Math.max(60, Math.min(240, 2 * Math.floor(1500 / Math.max(1, rooms))));
const rd = (v: number, d: number): number => { const k = 10 ** d; return Math.round(v * k) / k + 0; };

const zones = (l: Layout): { id: string; i: number }[] => topology(l).nodes.flatMap((n, i) => (n.zone ? [{ id: n.id, i }] : []));
function sampleOf(l: Layout, run: Run, move: Pick<Transport, 'links' | 'q'>): HistorySample {
  const zs = zones(l), people = occupantsByNode(l, run.occupants), inflow = new Array<number>(topology(l).nodes.length).fill(0); let fresh = 0;
  move.links.forEach((k, n) => { const q = move.q[n], to = q >= 0 ? k.b : k.a, from = q >= 0 ? k.a : k.b, v = Math.abs(q) * 1000; if (to >= 0) inflow[to] += v; if (from < 0) fresh += v; });
  return {
    t: rd(run.simMs / 1000, 3), co2: zs.map((z) => rd(toPpm(run.co2?.[z.id] ?? 0), 1)), pa: zs.map((z) => rd(run.air?.p[z.id] ?? 0, 2)),
    lps: zs.map((z) => rd(inflow[z.i], 1)), occ: zs.map((z) => people[z.i]), fresh: rd(fresh, 1),
  };
}
/** The air movement of the present pressures, for a sample that no step belongs to. */
const present = (l: Layout, run: Run): Pick<Transport, 'links' | 'q'> => {
  const t = topology(l), nm = (i: number) => (i < 0 ? 'out' : t.nodes[i].id), f = airflows(l, run);
  return { links: t.links, q: t.links.map((k, i) => (f[i].from === nm(k.a) ? f[i].lps : -f[i].lps) / 1000) };
};

/** Empty the record. It goes on from the present moment. */
export const clearHistory = (l: Layout, run: Run): Run => (run.air ? { ...run, history: { every: FIRST_EVERY, rooms: zones(l).map((z) => z.id), samples: [sampleOf(l, run, present(l, run))] } } : run);

/** Is a sample due at this simulated time? */
export const sampleDue = (h: EnvHistory | undefined, simMs: number): h is EnvHistory => !!h && simMs % (h.every * 1000) === 0;
/** Add the sample of the step that has just been taken. */
export function record(l: Layout, h: EnvHistory, run: Run, move: Transport): EnvHistory {
  let { every } = h, samples = [...h.samples.filter((s) => s.t < run.simMs / 1000), sampleOf(l, run, move)];
  if (samples.length > maxSamples(h.rooms.length)) { every *= 2; samples = samples.filter((s, i) => i === 0 || s.t % every === 0); }
  return { ...h, every, samples };
}

/** Stored record that belongs to these rooms and this run, or null. */
export function sanitiseHistory(l: Layout, raw: unknown, simMs: number): EnvHistory | null {
  if (!raw || typeof raw !== 'object') return null;
  const h = raw as Partial<EnvHistory>, rooms = zones(l).map((z) => z.id), n = rooms.length;
  if (!Array.isArray(h.rooms) || h.rooms.join('\n') !== rooms.join('\n') || !Array.isArray(h.samples) || typeof h.every !== 'number' || !Number.isInteger(Math.log2(h.every)) || h.every < FIRST_EVERY) return null;
  if (!h.samples.length || h.samples.length > maxSamples(n)) return null;
  const list = (x: unknown): x is number[] => Array.isArray(x) && x.length === n && x.every((v) => typeof v === 'number' && Number.isFinite(v));
  let last = -1;
  for (const s of h.samples as unknown[]) {
    const q = s as HistorySample;
    if (!q || typeof q !== 'object' || !Number.isFinite(q.t) || q.t <= last || q.t * 1000 > simMs || !list(q.co2) || !list(q.pa) || !list(q.lps) || !list(q.occ) || !Number.isFinite(q.fresh)) return null;
    last = q.t;
  }
  return { every: h.every, rooms, samples: h.samples.map(({ t, co2, pa, lps, occ, fresh }) => ({ t, co2, pa, lps, occ, fresh })) };
}

export type HistoryKey = 'co2' | 'pressure' | 'flow' | 'occupants';
export interface HistorySeries { unit: 'ppm' | 'Pa' | 'l/s' | 'persons'; points: { t: number; v: number }[]; min: number; max: number }
const FIELD = { co2: ['co2', 'ppm'], pressure: ['pa', 'Pa'], flow: ['lps', 'l/s'], occupants: ['occ', 'persons'] } as const;
/**
 * One line of a chart, oldest first. `room` = a volume id. Without it the shelter as a whole: volume-weighted mean CO2 and
 * pressure, incoming outdoor air, total people. Empty when there is no record or no such room.
 */
export function historySeries(l: Layout, run: Pick<Run, 'history'>, key: HistoryKey, room?: string): HistorySeries {
  const h = run.history, [f, unit] = FIELD[key], points: { t: number; v: number }[] = [];
  const k = h && room !== undefined ? h.rooms.indexOf(room) : -1;
  if (h && (room === undefined || k >= 0)) {
    const t = topology(l), vol = h.rooms.map((id) => t.nodes[t.index.get(id) ?? -1]?.volume ?? 0), sum = vol.reduce((s, v) => s + v, 0) || 1;
    for (const s of h.samples) points.push({ t: s.t, v: room !== undefined ? s[f][k] : key === 'flow' ? s.fresh : key === 'occupants' ? s.occ.reduce((a, v) => a + v, 0) : s[f].reduce((a, v, i) => a + v * vol[i], 0) / sum });
  }
  return { unit, points, min: points.reduce((m, p) => Math.min(m, p.v), Infinity), max: points.reduce((m, p) => Math.max(m, p.v), -Infinity) };
}
