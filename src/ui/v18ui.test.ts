import { describe, expect, it } from 'vitest';
import { BUNDLED } from '../data';
import { room } from '../data/build';
import { guideLayoutOf } from '../engine/guide';
import { addControl, blankLayout } from '../engine/editorOps';
import { startRun } from '../engine/engine';
import { divideRooms } from '../engine/partition';
import { mount, rotFor, snapToWall } from '../engine/walls';
import type { Layout } from '../engine/types';
import { connectionOf } from './connection';
import { fmtElapsed, fmtOpt, fmtPpm, niceAxis, seriesTrend } from './format';

describe('chart axes', () => {
  it('stay finite with no values, one value and constant values', () => {
    for (const [a, b] of [[Infinity, -Infinity], [NaN, NaN], [0, 0], [425, 425], [-3, -3], [9, 9.0000001], [0, 1e9]]) {
      const x = niceAxis(a, b, 5);
      expect(x.hi).toBeGreaterThan(x.lo);
      expect(x.ticks.length).toBeGreaterThanOrEqual(2); expect(x.ticks.length).toBeLessThanOrEqual(8);
      expect(x.ticks.every(Number.isFinite)).toBe(true);
      if (Number.isFinite(a)) { expect(x.lo).toBeLessThanOrEqual(a); expect(x.hi).toBeGreaterThanOrEqual(b); }
    }
  });
  it('reads trends and times', () => {
    expect(seriesTrend([], 1, 0)).toBe(0); expect(seriesTrend([{ t: 0, v: 5 }], 5, 0.5)).toBe(0);
    const up = Array.from({ length: 50 }, (_, i) => ({ t: i * 10, v: i * 10 }));
    expect(seriesTrend(up, 500, 2)).toBe(1); expect(seriesTrend(up, 0, 2)).toBe(-1);
    expect([fmtElapsed(0), fmtElapsed(65_900), fmtElapsed(3_723_000), fmtElapsed(NaN)]).toEqual(['0:00', '1:05', '1:02:03', '0:00']);
    expect([fmtOpt(null, 'fi'), fmtOpt(Infinity, 'fi'), fmtPpm(NaN, 'en')]).toEqual(['–', '–', '–']);
  });
});

describe('connection readout', () => {
  const base: Layout = { ...blankLayout(), id: 'u-con', scale: 0.02, height: 2.5, rooms: [room('a', 'A', 'A', 100, 100, 400, 300)] };
  const valve = (l: Layout, x: number, y: number) => {
    const s = snapToWall(l, { x, y }, { tol: 30, step: 5, half: 0 })!;
    const r = addControl(l, 'relief', s.x, s.y, rotFor(s.dir, s.side));
    const next = mount(r.layout, r.id, s);
    return connectionOf(next, next.controls.find((c) => c.id === r.id)!);
  };
  it('names an internal, exterior and same-space placement and says how to fix the last', () => {
    const divided = divideRooms({ ...base, walls: [{ id: 'w', x1: 300, y1: 100, x2: 300, y2: 400 }] });
    const inside = valve(divided, 301, 250);
    expect([inside.volumes.connects, inside.ok, inside.fix]).toEqual(['internal', true, null]);
    expect(inside.path.fi).toMatch(/→/);
    const outer = valve(divided, 100, 250);
    expect(outer.volumes.connects).toBe('exterior'); expect(outer.path.fi).toMatch(/→ Ulkoilma/);
    const partial = valve(divideRooms({ ...base, walls: [{ id: 'w', x1: 300, y1: 100, x2: 300, y2: 300 }] }), 301, 200);
    expect(partial.volumes.connects).toBe('same-space'); expect(partial.fix!.fi).toMatch(/seinästä seinään/);
  });
  it('dividing is idempotent for the bundled shelters, and the guide has nobody inside', () => {
    for (const b of BUNDLED) expect(divideRooms(b)).toBe(b);
    const g = guideLayoutOf(BUNDLED[0]);
    expect(startRun(g).occupants).toEqual({}); expect(g.capacity).toBeUndefined();
  });
});
