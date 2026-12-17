/**
 * Illustrative environment model for Suoja. Plain functions, no React, no clock, no randomness.
 *
 * STATUS: this is a game-design model, NOT a validated engineering model. Every number below is an invented
 * relative value chosen so that cause and effect are readable. None of them comes from a standard, a measurement or
 * an official source, and none may be shown to a player as a real pressure, flow, leakage or temperature limit.
 * Pressure is a relative scale (0 = equalised with the outside, 1 = the game's own reference overpressure).
 * Temperature is an illustrative value in degrees C. See docs/SIMULATION.md for the assumptions.
 *
 * Structure (each concern is a separate function so they can be tested and replaced on their own):
 *   positions  -> equipment states in `run.states`
 *   power      -> powerAvailable()
 *   ventilation-> supplyFlow(), extractFlow()
 *   enclosure  -> leakage()
 *   environment-> equilibrium(), stepEnv()
 *   readings   -> read by the instruments from `run.env`
 */
import { CONTROL_KINDS } from './kinds';
import type { Control, EnvState, Layout, Run } from './types';

/** Fixed integration step in ms. Must equal the engine's STEP_MS (the engine passes it in). */
export const TAU_P = 5;      // s, pressure responds quickly
export const TAU_T = 45;     // s, temperature has inertia
export const P_MIN = -0.3;
export const P_MAX = 1.25;
export const T_EARTH = 12;   // illustrative ground-coupled temperature, degrees C
export const T_OUT = 3;      // illustrative outdoor air temperature, degrees C
export const T_MIN = 0, T_MAX = 30; // instrument scale

/** Leakage of the shelter shell with every opening closed (relative conductance). */
const G_SHELL = 0.2;
/** Conversion from net air flow over total leakage to relative pressure. */
const P_GAIN = 0.25;

export const hasSim = (l: Layout): boolean => !!l.sim;

const ctl = (l: Layout, id: string): Control | undefined => l.controls.find((c) => c.id === id);

/** 0 closed ... 1 open. Filters count as a mild restriction while in line. */
export function openness(c: Control | undefined, sid: string | undefined): number {
  if (!c || !sid) return 0;
  if (c.kind === 'filter') return sid === 'inline' ? 0.85 : 1;
  if (sid === 'open' || sid === 'run' || sid === 'on') return 1;
  if (sid === 'half') return 0.5;
  return 0;
}

/** Fan speed from its state id (relative flow). */
export function fanSpeed(sid: string | undefined): number {
  switch (sid) {
    case 'high': case 'run': return 1;
    case 'on': return 0.7;
    case 'low': return 0.4;
    default: return 0;
  }
}

/** Is electrical power available to the shelter equipment? Mains, or the generator through the cabinet's backup selector. */
export function powerAvailable(l: Layout, run: Pick<Run, 'states' | 'outage'>): boolean {
  const gen = l.power?.generator;
  const genRun = !!gen && run.states[gen] === 'run';
  const mains = !run.outage;
  const cab = l.sim?.electrical;
  if (!cab) return mains || genRun;
  switch (run.states[cab]) {
    case 'mains': return mains;
    case 'backup': return genRun;
    default: return false;
  }
}

/** Conductance (relative) of one door-like object in its current state. */
function doorConductance(c: Control | undefined, sid: string | undefined): number {
  if (!c) return 0;
  const open = sid === 'open';
  switch (c.kind) {
    case 'pdoor': return open ? 1.2 : 0.05;   // heavy door: seals less well than the gas-tight one (game assumption)
    case 'gdoor': return open ? 1.2 : 0.02;
    case 'pesc': case 'phatch': case 'hatch': return open ? 1.0 : 0.01;
    case 'door': return open ? 1.2 : 0.04;
    default: return open ? 0.6 : 0.01;
  }
}
function penetrationConductance(c: Control | undefined, sid: string | undefined): number {
  if (!c) return 0;
  const o = openness(c, sid);
  switch (c.kind) {
    case 'wvalve': return 0.005 + o * 0.115;
    case 'svalve': return 0.005 + o * 0.245;
    case 'pesc': case 'phatch': case 'hatch': case 'pdoor': case 'gdoor': case 'door': return doorConductance(c, sid);
    default: return 0.005 + o * 0.1;
  }
}

/** Series combination: an entrance leaks only as much as its tightest door allows. */
const series = (gs: number[]): number => (gs.length ? 1 / gs.reduce((a, g) => a + 1 / Math.max(g, 1e-6), 0) : 0);

export interface Leakage { total: number; shell: number; entrances: number; relief: number; penetrations: number }

/** Enclosure condition: total relative leakage conductance. */
export function leakage(l: Layout, states: Record<string, string>): Leakage {
  const sim = l.sim;
  if (!sim) return { total: G_SHELL, shell: G_SHELL, entrances: 0, relief: 0, penetrations: 0 };
  let entrances = 0;
  for (const grp of sim.entrances ?? []) entrances += series(grp.map((id) => doorConductance(ctl(l, id), states[id])));
  let relief = 0;
  for (const id of sim.exhaust ?? []) relief += 0.5 * openness(ctl(l, id), states[id]);
  let penetrations = 0;
  for (const id of sim.seals ?? []) penetrations += penetrationConductance(ctl(l, id), states[id]);
  return { total: G_SHELL + entrances + relief + penetrations, shell: G_SHELL, entrances, relief, penetrations };
}

/** Relative supply air flow into the enclosure. */
export function supplyFlow(l: Layout, states: Record<string, string>, powered: boolean): number {
  const sim = l.sim;
  if (!sim || !powered) return 0;
  let q = 0;
  for (const id of sim.fans ?? []) q += fanSpeed(states[id]);
  if (q === 0) return 0;
  let path = 1;
  for (const id of sim.supply ?? []) path *= openness(ctl(l, id), states[id]);
  return q * path;
}
/** Relative extract flow (fans pulling air out of the enclosure). */
export function extractFlow(l: Layout, states: Record<string, string>, powered: boolean): number {
  const sim = l.sim;
  if (!sim || !powered) return 0;
  let q = 0;
  for (const id of sim.extract ?? []) q += fanSpeed(states[id]);
  return q * 0.6;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Round to 1e-6 so equal inputs always give bit-identical text and comparisons. */
const q6 = (v: number) => Math.round(v * 1e6) / 1e6;

/** Steady state of the environment under the current positions and power. */
export function equilibrium(l: Layout, run: Pick<Run, 'states' | 'outage'>): EnvState {
  const powered = powerAvailable(l, run);
  const lk = leakage(l, run.states);
  const qin = supplyFlow(l, run.states, powered);
  const qout = extractFlow(l, run.states, powered);
  const p = clamp(((qin - qout) / lk.total) * P_GAIN, P_MIN, P_MAX);
  // Temperature: ground-coupled base, a little equipment heat, pulled towards outdoor air by air exchange.
  const gen = l.power?.generator;
  const heat = (gen && run.states[gen] === 'run' ? 3.5 : 0) + 0.8 * Math.max(qin, qout / 0.6);
  const exchange = qin + qout + Math.max(0, lk.total - G_SHELL) * 0.4;
  const x = exchange / (exchange + 1.5);
  const T = clamp(T_EARTH + heat - (T_EARTH - T_OUT) * x, T_MIN, T_MAX);
  return { p: q6(p), T: q6(T) };
}

/** Advance the environment by dtMs (exact exponential approach, so the step size does not matter for stability). */
export function stepEnv(l: Layout, run: Pick<Run, 'states' | 'outage'>, env: EnvState, dtMs: number): EnvState {
  const eq = equilibrium(l, run);
  const kp = Math.exp(-dtMs / 1000 / TAU_P), kt = Math.exp(-dtMs / 1000 / TAU_T);
  let p = eq.p + (env.p - eq.p) * kp;
  let T = eq.T + (env.T - eq.T) * kt;
  if (Math.abs(p - eq.p) < 5e-4) p = eq.p;
  if (Math.abs(T - eq.T) < 2e-3) T = eq.T;
  return { p: q6(p), T: q6(T) };
}

/** True while the environment is still moving towards its steady state (lets callers skip idle frames). */
export function envMoving(l: Layout, run: Run): boolean {
  if (!l.sim || !run.env) return false;
  const eq = equilibrium(l, run);
  return run.env.p !== eq.p || run.env.T !== eq.T;
}

export type Trend = -1 | 0 | 1;
/** Direction of change: derived from where the reading is heading, so it is reproducible. */
export function trendOf(l: Layout, run: Run): { p: Trend; T: Trend } {
  if (!l.sim || !run.env) return { p: 0, T: 0 };
  const eq = equilibrium(l, run);
  const t = (v: number, e: number, thr: number): Trend => (Math.abs(e - v) <= thr ? 0 : e > v ? 1 : -1);
  return { p: t(run.env.p, eq.p, 0.01), T: t(run.env.T, eq.T, 0.08) };
}

export const sanitiseEnv = (e: unknown): EnvState | null => {
  if (!e || typeof e !== 'object') return null;
  const o = e as Record<string, unknown>;
  if (typeof o.p !== 'number' || typeof o.T !== 'number' || !Number.isFinite(o.p) || !Number.isFinite(o.T)) return null;
  return { p: clamp(o.p, P_MIN, P_MAX), T: clamp(o.T, T_MIN, T_MAX) };
};

/** Kinds that count as door-like leak paths (used by validation and the editor). */
export const DOORLIKE: string[] = ['pdoor', 'gdoor', 'pesc', 'phatch', 'hatch', 'door'];
export const isDoorLike = (c: Control): boolean => DOORLIKE.includes(c.kind) && !!CONTROL_KINDS[c.kind];
