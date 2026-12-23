/**
 * Simulation speed (v1.8). Speed decides how many of the fixed 50 ms steps run per real second. The step itself never
 * grows, so the same simulated time gives the same result at every speed. The engine still reads no clock: callers pass
 * the elapsed real time and a time function.
 */
import { STEP_MS, tick, timeMoving } from './engine';
import type { Layout, Run } from './types';

/** 0 = pause. */
export const SPEEDS = [0, 1, 5, 30, 60] as const;
export type Speed = (typeof SPEEDS)[number];
/** Real time between two updates of the screen, ms. */
export const FRAME_MS = 50;
/** Longest computation in one update, ms of real time. What does not fit is not caught up later: the simulation runs slower. */
export const BUDGET_MS = 16;
/** Real time that may be made up after a delay (a slow frame), ms. */
export const MAX_LAG_MS = 250;
/** Steps between two looks at the time budget. At normal speed one slice always covers everything owed. */
const SLICE_MS = 5 * STEP_MS;

/** Challenges are timed in simulated seconds and played in real ones, so they and the guide run at normal speed only. */
export const allowedSpeeds = (run: Pick<Run, 'challengeId'>, guided = false): readonly Speed[] => (run.challengeId !== null || guided ? [0, 1] : SPEEDS);
/** The chosen speed, or normal speed where that one is not allowed. */
export const speedFor = (run: Pick<Run, 'challengeId'>, speed: Speed, guided = false): Speed => (allowedSpeeds(run, guided).includes(speed) ? speed : 1);

/** Simulated time still owed, ms. */
export const owedAfter = (owed: number, realMs: number, speed: Speed): number => Math.min(owed + Math.max(0, realMs) * speed, MAX_LAG_MS * speed);

export interface Advance { run: Run; /** Simulated time that was run, ms. */ doneMs: number; /** The time budget ended before the owed time did. */ limited: boolean }
/** Run whole steps for up to `owedMs` of simulated time and at most about `budgetMs` of real time. Idle runs are returned as they are. */
export function advanceWithin(l: Layout, run: Run, owedMs: number, budgetMs: number = BUDGET_MS, now: () => number = () => performance.now()): Advance {
  const whole = owedMs - (owedMs % STEP_MS);
  if (whole <= 0 || !timeMoving(l, run)) return { run, doneMs: 0, limited: false };
  const end = now() + budgetMs;
  let r = run, done = 0;
  do { const ms = Math.min(SLICE_MS, whole - done); r = tick(l, r, ms); done += ms; } while (done < whole && now() < end);
  return { run: r, doneMs: done, limited: done < whole };
}
