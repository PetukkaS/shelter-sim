import { describe, expect, it } from 'vitest';
import { BUNDLED } from '../data';
import { airRooms, gridShelter, ventilated } from '../data/fixtures';
import { BUDGET_MS, FRAME_MS, MAX_LAG_MS, SPEEDS, advanceWithin, allowedSpeeds, owedAfter, speedFor } from './clock';
import type { Speed } from './clock';
import { activate, requestMode, setState, startRun, tick } from './engine';
import { moveOccupants } from './occupancy';
import type { Layout, Run } from './types';

/** Drive a run the way the game does: one update per 50 ms of real time, with enough computing time. */
const play = (l: Layout, r: Run, speed: Speed, simMs: number, frame = FRAME_MS): Run => {
  let owed = 0;
  while (r.simMs < simMs) { owed = Math.min(owedAfter(owed, frame, speed), simMs - r.simMs); const a = advanceWithin(l, r, owed, Infinity, () => 0); r = a.run; owed -= a.doneMs; }
  return r;
};
const busy = (): Layout => ventilated(airRooms({ damper: 'open', a: 12, b: 4 }), 'b');

describe('simulation speed', () => {
  it('gives bit-identical results at every speed and frame rate', () => {
    const l = busy();
    const act = (r: Run) => moveOccupants(l, setState(l, r, 'BL', 'low'), 'a', 'b', 5);
    const at = (s: Speed, frame?: number) => play(l, act(play(l, startRun(l), s, 60_000, frame)), s, 180_000, frame);
    const one = at(1);
    for (const s of [5, 30, 60] as const) for (const f of [50, 66]) expect(at(s, f)).toEqual(one);
    expect(tick(l, act(tick(l, startRun(l), 60_000)), 120_000)).toEqual(one);
  });
  it('keeps pressure, flow and temperature on simulated time in the bundled shelters', () => {
    for (const b of BUNDLED) {
      const l: Layout = { ...b, rooms: b.rooms.map((r) => ({ ...r, occupants: 3 })) }, r = setState(l, startRun(l), 'IK1', 'high');
      const slow = play(l, r, 1, 30_000), fast = play(l, r, 60, 30_000);
      expect(fast.simMs).toBe(30_000); expect(fast).toEqual(slow);
    }
  });
  it('challenges and the guide allow pause and normal speed only', () => {
    const l = BUNDLED[0], ch = startRun(l, l.challenges[0].id), free = startRun(l);
    expect(allowedSpeeds(free)).toEqual(SPEEDS); expect(allowedSpeeds(ch)).toEqual([0, 1]); expect(allowedSpeeds(free, true)).toEqual([0, 1]);
    expect(speedFor(ch, 60)).toBe(1); expect(speedFor(ch, 0)).toBe(0); expect(speedFor(free, 60)).toBe(60);
  });
  it('a timed challenge counts the same simulated seconds as before', () => {
    for (const l of BUNDLED) for (const c of l.challenges.filter((x) => x.meter || x.blackoutAt !== undefined)) {
      const r = activate(l, requestMode(startRun(l, c.id), c.target)).run;
      let a = r; for (let i = 0; i < 400; i++) a = advanceWithin(l, a, FRAME_MS).run;
      let b = r; for (let i = 0; i < 400; i++) b = tick(l, b, 50);
      expect(a.meters).toEqual(b.meters); expect(a.latched).toEqual(b.latched);
    }
  });
  it('work per update is bounded, late time is dropped and nothing is computed while idle', () => {
    const l = gridShelter(20), r = startRun(l); let t = 0; const clock = () => (t += 5); // every look at the clock costs 5 ms
    const a = advanceWithin(l, r, 60 * FRAME_MS, BUDGET_MS, clock);
    expect(a.limited).toBe(true); expect(a.doneMs).toBeGreaterThan(0); expect(a.doneMs).toBeLessThanOrEqual(5 * 250); expect(a.run.simMs).toBe(a.doneMs);
    expect(owedAfter(0, 10_000, 60)).toBe(MAX_LAG_MS * 60); expect(owedAfter(0, 100, 0)).toBe(0);
    // normal speed always completes, however slow the device
    expect(advanceWithin(l, r, MAX_LAG_MS, 0, clock)).toMatchObject({ doneMs: MAX_LAG_MS, limited: false });
    const still = startRun(airRooms()); expect(advanceWithin(airRooms(), still, 3000).run).toBe(still);
  });
  it('60 rooms at 60x stay well below real time on one core', () => {
    const l = gridShelter(60); let r = tick(l, startRun(l), 500);
    const t = performance.now(); r = tick(l, r, 15_000); const load = (performance.now() - t) / 250; // 15 s of simulation = 250 ms of real time at 60x
    expect(r.simMs).toBe(15_500); expect(load).toBeLessThan(4); // generous: slow and shared test machines
  });
});
