/**
 * Shelter environment for Suoja: the instrument readings and the illustrative temperature on top of the air model.
 * Plain functions, no React, no clock, no randomness.
 *
 *   positions  -> `run.states`
 *   power      -> powerAvailable()
 *   air        -> atmosphere.ts: pressure and flow of every room and duct, in `run.air`
 *   readings   -> `run.env`: the pressure of the largest room on the game's dial, and the temperature
 *
 * Pressure never comes from a mode or a target value. It only follows from flows between the present pressures.
 * STATUS: a game-design model, NOT a validated engineering model. See docs/SIMULATION.md.
 */
import { FAN_Q, PA_PER_UNIT, referencePa, steadyAir, stepAir, topology, uniformAir } from './atmosphere';
import { co2Moving } from './co2';
import { totalOccupants } from './occupancy';
import { eventPending } from './devices';
import { speedOf } from './drive';
import { analyse } from './network';
import { powerAvailable } from './power';
import type { AirRun } from './atmosphere';
import type { AirState, EnvState, Layout, Run } from './types';
import type { Transport } from './zones';

export { powerAvailable };
export type EqRun = AirRun;

export const TAU_T = 45;     // s, temperature has inertia
export const P_MIN = -0.3;
export const P_MAX = 1.25;
export const T_EARTH = 12;   // illustrative ground-coupled temperature, degrees C
export const T_OUT = 3;      // illustrative outdoor air temperature, degrees C
export const T_MIN = 0, T_MAX = 30; // instrument scale
/** A room whose pressure moves slower than this (Pa/s) counts as still. */
const STILL = 1e-3;

export const hasSim = (l: Layout): boolean => !!l.sim || !!l.net;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const q6 = (v: number) => Math.round(v * 1e6) / 1e6;

/** Dial reading of the reference room. The dial saturates; the air state behind it does not. */
export const dialOf = (l: Layout, air: AirState | undefined): number => clamp(referencePa(l, air) / PA_PER_UNIT, P_MIN, P_MAX);

/** Temperature the present air exchange and equipment lead to: ground-coupled base, equipment heat, pulled towards outdoor air. */
function targetT(l: Layout, run: EqRun, exchange: number): number {
  const powered = powerAvailable(l, run);
  let fan = 0;
  if (l.net) for (const d of Object.values(analyse(l, run.states, powered).drivers)) { if (d.effective) fan = Math.max(fan, speedOf(run.states[d.id])); }
  else if (powered) for (const id of [...(l.sim?.fans ?? []), ...(l.sim?.extract ?? [])]) fan = Math.max(fan, speedOf(run.states[id]));
  const gen = l.power?.generator;
  const heat = (gen && run.states[gen] === 'run' ? 3.5 : 0) + 0.8 * fan;
  const e = (2 * exchange) / FAN_Q;
  return q6(clamp(T_EARTH + heat - (T_EARTH - T_OUT) * (e / (e + 1.5)), T_MIN, T_MAX));
}

/** Air and readings the present positions and power settle to, from an equalised start. */
export function steadyState(l: Layout, run: EqRun): { env: EnvState; air: AirState } {
  const s = steadyAir(l, run);
  return { air: s.air, env: { p: dialOf(l, s.air), T: targetT(l, run, s.exchange) } };
}
export const equilibrium = (l: Layout, run: EqRun): EnvState => steadyState(l, run).env;

export interface EnvStep { env: EnvState; air: AirState; transport: Transport }
/** Advance air and temperature by one fixed step. */
export function stepEnv(l: Layout, run: EqRun, env: EnvState, air: AirState | undefined, dtMs: number): EnvStep {
  const s = stepAir(l, run, air ?? uniformAir(l, env.p * PA_PER_UNIT), dtMs / 1000);
  const eq = targetT(l, run, s.exchange);
  const T = eq + (env.T - eq) * Math.exp(-dtMs / 1000 / TAU_T);
  return { air: s.air, transport: s.transport, env: { p: dialOf(l, s.air), T: Math.abs(T - eq) < 2e-3 ? eq : q6(T) } };
}

/** How the present state would change over the next second. */
function outlook(l: Layout, run: Run): { rates: number[]; ref: number; T: number; transport: Transport } {
  const air = run.air ?? uniformAir(l, run.env!.p * PA_PER_UNIT);
  const s = stepAir(l, run, air, 1), topo = topology(l);
  const rates = topo.nodes.map((n) => (n.zone ? s.air.p[n.id] - (air.p[n.id] ?? 0) : 0));
  return { rates, ref: topo.ref < 0 ? 0 : rates[topo.ref], T: targetT(l, run, s.exchange) - run.env!.T, transport: s.transport };
}

/** True while people breathe, or while pressure, temperature, CO2 or a device timeline is still moving (lets callers skip idle frames). */
export function envMoving(l: Layout, run: Run): boolean {
  if (!hasSim(l) || !run.env) return false;
  if (eventPending(l.controls, run.simMs, run.reverseAt)) return true;
  if (run.co2 && totalOccupants(run) > 0) return true;
  const o = outlook(l, run);
  return Math.abs(o.T) > 2e-3 || o.rates.some((r) => Math.abs(r) > STILL) || co2Moving(l, run, o.transport);
}

export type Trend = -1 | 0 | 1;
/** Direction of change of the two dials, from the present flows. */
export function trendOf(l: Layout, run: Run): { p: Trend; T: Trend } {
  if (!hasSim(l) || !run.env) return { p: 0, T: 0 };
  const o = outlook(l, run);
  const t = (v: number, thr: number): Trend => (Math.abs(v) <= thr ? 0 : v > 0 ? 1 : -1);
  return { p: t(o.ref, 0.05), T: t(o.T, 0.08) };
}

export const sanitiseEnv = (e: unknown): EnvState | null => {
  if (!e || typeof e !== 'object') return null;
  const o = e as Record<string, unknown>;
  if (typeof o.p !== 'number' || typeof o.T !== 'number' || !Number.isFinite(o.p) || !Number.isFinite(o.T)) return null;
  return { p: clamp(o.p, P_MIN, P_MAX), T: clamp(o.T, T_MIN, T_MAX) };
};
