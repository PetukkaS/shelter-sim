import { beforeEach, describe, expect, it } from 'vitest';
import { BUNDLED } from '../data';
import { room } from '../data/build';
import { SAVE_VERSION, loadSave, writeSave } from '../storage';
import { blankLayout, duplicateItem } from './editorOps';
import { startRun, tick } from './engine';
import { challengeFingerprint, layoutFingerprint } from './fingerprint';
import { exportJson, importJson, roundTrips } from './io';
import { canEditOccupancy, initialOccupants, moveOccupants, occupancyReadings, occupantsIn, sanitiseOccupants, setInitialOccupants, setOccupants, totalOccupants } from './occupancy';
import { settleEdit } from './partition';
import { mergeRooms, splitRoom, splitSpace } from './plan';
import { validateLayout } from './validate';
import type { Layout, Room } from './types';

const plan = (a = 10, b = 0): Layout => ({ ...blankLayout(), id: 'u-occ', scale: 0.02, height: 2.5, rooms: [{ ...room('a', 'A', 'A', 0, 0, 200, 200), ...(a ? { occupants: a } : {}) }, { ...room('b', 'B', 'B', 200, 0, 200, 200), ...(b ? { occupants: b } : {}) }] as Room[] });
/** A bundled shelter with nobody inside. */
const empty = (l: Layout): Layout => ({ ...l, capacity: undefined, rooms: l.rooms.map(({ occupants: _o, ...r }) => r) });
beforeEach(() => {
  const m = new Map<string, string>();
  (globalThis as unknown as { localStorage: unknown }).localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } };
});

describe('v1.8 occupancy', () => {
  it('starts from the layout; layouts without people stay empty', () => {
    expect(startRun(plan(10, 3)).occupants).toEqual({ a: 10, b: 3 });
    for (const b of BUNDLED) expect(startRun(empty(b)).occupants).toEqual({});
  });
  it('sets whole non-negative numbers only', () => {
    const l = plan(), r = startRun(l);
    expect(occupantsIn(setOccupants(l, r, 'b', 7), 'b')).toBe(7);
    expect(setOccupants(l, r, 'a', 0).occupants).toEqual({});
    for (const n of [-1, 1.5, NaN, Infinity, 5001]) expect(setOccupants(l, r, 'a', n)).toBe(r);
    expect(setOccupants(l, r, 'missing', 4)).toBe(r);
  });
  it('moves people without creating or losing any, whatever is asked', () => {
    const l = plan(40, 5); let r = startRun(l), seed = 7;
    const rnd = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    for (let i = 0; i < 500; i++) {
      const [f, t] = rnd(2) ? ['a', 'b'] : ['b', 'a'];
      r = tick(l, moveOccupants(l, r, f, t, rnd(60)), 50);
      expect(totalOccupants(r)).toBe(45); expect(Object.values(r.occupants!).every((n) => Number.isInteger(n) && n > 0)).toBe(true);
    }
    expect(moveOccupants(l, r, 'a', 'a', 1)).toBe(r); expect(moveOccupants(l, r, 'a', 'zz', 1)).toBe(r); expect(moveOccupants(l, r, 'a', 'b', -3)).toBe(r);
    const full = setOccupants(l, startRun(l), 'b', 4990);
    expect(moveOccupants(l, full, 'a', 'b', 40).occupants).toEqual({ a: 30, b: 5000 });
  });
  it('the bundled shelters come with illustrative people in normal rooms only, within the design figure', () => {
    const expected = [{ varasto: 24 }, { pukuA: 22, pukuB: 6, kaytava: 12 }, { halli: 130, kaytava: 24, 'aula-a': 6 }];
    for (const [i, b] of BUNDLED.entries()) {
      expect(initialOccupants(b)).toEqual(expected[i]);
      const o = occupancyReadings(b, startRun(b));
      expect(o.free!).toBeGreaterThan(0);
      for (const r of o.rooms) if (r.occupants) expect(r.areaPer!).toBeGreaterThan(0.75);
      expect(validateLayout(b).filter((i) => /mitoitus|henkil/i.test(i.msg.fi))).toEqual([]);
    }
  });
  it('is fixed in a challenge', () => {
    const l: Layout = { ...empty(BUNDLED[0]), bundled: undefined, rooms: empty(BUNDLED[0]).rooms.map((q, i) => (i ? q : { ...q, occupants: 20 })) };
    const r = startRun(l, l.challenges[0].id), [z] = Object.keys(r.occupants!);
    expect(totalOccupants(r)).toBe(20); expect(canEditOccupancy(r)).toBe(false);
    expect(setOccupants(l, r, z, 1)).toBe(r); expect(moveOccupants(l, r, z, l.rooms[1].id, 1)).toBe(r);
  });
  it('reads floor area and volume per person, total and capacity', () => {
    const l = { ...plan(8, 0), capacity: 12 }, o = occupancyReadings(l, startRun(l));
    expect(o.rooms[0]).toMatchObject({ id: 'a', occupants: 8 }); expect(o.rooms[0].areaPer).toBeCloseTo(2, 9); expect(o.rooms[0].volumePer).toBeCloseTo(5, 9);
    expect(o.rooms[1].areaPer).toBeNull(); expect([o.total, o.capacity, o.free]).toEqual([8, 12, 4]); expect(o.areaPer).toBeCloseTo(4, 9);
    expect(occupancyReadings(plan(), startRun(plan()))).toMatchObject({ capacity: null, free: null });
    expect(validateLayout({ ...l, capacity: 5 }).some((i) => i.sev === 'warn' && /mitoitus/.test(i.msg.fi))).toBe(true);
  });
  it('merging adds up, splitting and copying never multiply people', () => {
    const l = plan(10, 4), m = mergeRooms(l, 'a', 'b'); if (!m.ok) throw new Error(m.error);
    expect(initialOccupants(m.layout)).toEqual({ [m.spaceId]: 14 });
    expect(initialOccupants(splitSpace(m.layout, m.spaceId))).toEqual({ a: 10, b: 4 });
    const s = splitRoom(l, { room: 'a', dir: 'v', at: 100 }); if (!s.ok) throw new Error(s.error);
    expect(initialOccupants(s.layout)).toEqual({ a: 10, b: 4 });
    expect(initialOccupants(settleEdit(l, { ...l, walls: [{ id: 'w', x1: 0, y1: 100, x2: 200, y2: 100 }] }))).toEqual({ a: 10, b: 4 });
    expect(initialOccupants(duplicateItem(l, 'room', 'a')!.layout)).toEqual({ a: 10, b: 4 });
  });
  it('schema 10 keeps the fields, refuses bad ones and reads older files as empty', () => {
    const l = { ...setInitialOccupants(plan(), 'b', 25), capacity: 60 };
    expect(roundTrips(l)).toEqual({ ok: true });
    const r = importJson(exportJson(l)); if (!r.ok) throw new Error(r.error);
    expect([r.layout.schema, r.layout.capacity, r.layout.rooms[1].occupants]).toEqual([10, 60, 25]);
    const bad = (f: (x: { layout: { rooms: Record<string, unknown>[]; capacity?: unknown } }) => void) => { const j = JSON.parse(exportJson(l)); f(j); return importJson(JSON.stringify(j)).ok; };
    for (const v of [-1, 2.5, '5', 5001]) expect(bad((j) => { j.layout.rooms[0].occupants = v; })).toBe(false);
    expect(bad((j) => { j.layout.capacity = 0; })).toBe(false);
    const old = JSON.parse(exportJson(plan(0, 0))); old.version = 9; old.layout.schema = 9;
    const o = importJson(JSON.stringify(old)); if (!o.ok) throw new Error(o.error);
    expect(startRun(o.layout).occupants).toEqual({}); expect(o.layout.capacity).toBeUndefined();
  });
  it('is not part of the rules, so progress survives', () => {
    const a = empty(BUNDLED[0]), b = { ...setInitialOccupants(a, a.rooms[0].id, 30), capacity: 99 };
    expect(layoutFingerprint(b)).toBe(layoutFingerprint(a)); expect(challengeFingerprint(b, b.challenges[0])).toBe(challengeFingerprint(a, a.challenges[0]));
  });
  it('is saved with the run; edited occupancy and older saves start from the layout', () => {
    const l: Layout = { ...plan(10, 0), bundled: true }, r = moveOccupants(l, startRun(l), 'a', 'b', 6);
    const blob = { mode: 'free' as const, free: r, ch: null, order: [], idx: 0, refCol: null };
    writeSave(l, blob);
    expect(loadSave(l)!.blob.free.occupants).toEqual({ a: 4, b: 6 });
    expect(loadSave(setInitialOccupants(l, 'b', 1))!.blob.free.occupants).toEqual({ a: 10, b: 1 });
    const key = 'shelter-sim:v1:save:u-occ', s = JSON.parse(localStorage.getItem(key)!);
    expect(s.v).toBe(SAVE_VERSION);
    delete s.people; delete s.free.occupants; localStorage.setItem(key, JSON.stringify({ ...s, v: 3 }));
    const old = loadSave(l)!; expect(old.migrated).toBe(true); expect(old.dropped).toEqual([]); expect(old.blob.free.occupants).toEqual({ a: 10 });
    for (const bad of [null, [], { a: -1 }, { a: 1.5 }, { gone: 3 }, { a: 1e9 }]) expect(sanitiseOccupants(l, bad)).toBeNull();
  });
});
