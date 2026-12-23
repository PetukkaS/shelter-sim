import { beforeEach, describe, expect, it } from 'vitest';
import { BUNDLED } from '../data';
import { apartment as legacyApartment } from '../data/legacy/apartment';
import { airRooms, gridShelter, ventilated } from '../data/fixtures';
import { roomReadings } from './atmosphere';
import { blankLayout } from './editorOps';
import { restartRun, setState, startRun, tick } from './engine';
import { clearHistory, historySeries, maxSamples, sanitiseHistory } from './history';
import { moveOccupants } from './occupancy';
import { loadSave, writeSave } from '../storage';
import type { Layout, Run } from './types';

const busy = (): Layout => ({ ...ventilated(airRooms({ damper: 'open', a: 12, b: 4 }), 'b'), id: 'u-hist', bundled: true });
const mem = new Map<string, string>();
beforeEach(() => { mem.clear(); globalThis.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } } as Storage; });
const blob = (free: Run) => ({ mode: 'free' as const, free, ch: null, order: [], idx: 0, refCol: null });

describe('environmental history', () => {
  it('starts with the present state and samples once per simulated second', () => {
    const l = busy(), r = tick(l, startRun(l), 10_000), h = r.history!;
    expect(h.samples.map((s) => s.t)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); expect(h.rooms).toEqual(['a', 'b']);
    const [a] = roomReadings(l, r), s = h.samples[10];
    expect(s.co2[0]).toBeCloseTo(a.co2Ppm!, 0); expect(s.pa[0]).toBeCloseTo(a.pressurePa, 1); expect(s.lps[0]).toBeCloseTo(a.inflowLps, 0); expect(s.occ).toEqual([12, 4]); expect(s.fresh).toBeGreaterThan(50);
    expect(h.samples[0].fresh).toBeCloseTo(s.fresh, 0);
  });
  it('stays bounded over a long run, covers all of it evenly and is the same for any chunking', () => {
    const l = busy(); let a = startRun(l), b = startRun(l);
    for (let i = 0; i < 40; i++) a = tick(l, a, 60_000 * 2);
    for (let i = 0; i < 1600; i++) b = tick(l, b, 3_000);
    const h = a.history!; expect(h).toEqual(b.history); expect(h.samples.length).toBeLessThanOrEqual(maxSamples(2)); expect(h.samples.length).toBeGreaterThan(maxSamples(2) / 2 - 2);
    expect(h.samples[0].t).toBe(0); expect(h.samples.at(-1)!.t).toBeGreaterThan(4800 - h.every); h.samples.forEach((s, i) => expect(s.t).toBe(i * h.every));
    expect(JSON.stringify(h).length).toBeLessThan(40_000);
  });
  it('keeps a save small in the largest shelter', () => { const l = gridShelter(60), r = tick(l, startRun(l), 1000); expect((JSON.stringify(r.history!.samples[1]).length + 1) * maxSamples(60)).toBeLessThan(120_000); });
  it('gives chart series per room and for the shelter', () => {
    const l = busy(), r = tick(l, moveOccupants(l, tick(l, startRun(l), 5000), 'a', 'b', 2), 5000);
    expect(historySeries(l, r, 'occupants', 'a').points.map((p) => p.v)).toEqual([12, 12, 12, 12, 12, 12, 10, 10, 10, 10, 10]);
    expect(historySeries(l, r, 'occupants').points.every((p) => p.v === 16)).toBe(true);
    const c = historySeries(l, r, 'co2', 'a'); expect(c.unit).toBe('ppm'); expect(c.points[0]).toEqual({ t: 0, v: 425 }); expect(c.max).toBeGreaterThan(c.min);
    expect(historySeries(l, r, 'flow').points.at(-1)!.v).toBe(r.history!.samples.at(-1)!.fresh);
    expect(historySeries(l, r, 'co2', 'zz').points).toEqual([]); expect(historySeries(l, {}, 'co2').points).toEqual([]);
  });
  it('restarting and clearing empty it; clearing goes on from the present time', () => {
    const l = busy(), r = tick(l, startRun(l), 7450);
    expect(restartRun(l, r).history!.samples).toHaveLength(1);
    const c = clearHistory(l, r); expect(c.history!.samples.map((s) => s.t)).toEqual([7.45]); expect(c.co2).toBe(r.co2);
    expect(tick(l, c, 2000).history!.samples.map((s) => s.t)).toEqual([7.45, 8, 9]);
  });
  it('exists only with an air simulation; the lumped layout has one volume', () => {
    expect(startRun({ ...blankLayout(), net: undefined }).history).toBeUndefined();
    expect(startRun(legacyApartment).history!.rooms).toEqual(['suoja']);
  });
  it('is saved and continues; it restarts when the rooms, the people or the save version changed', () => {
    const l = busy(), r = tick(l, startRun(l), 6000); writeSave(l, blob(r));
    const s = loadSave(l)!.blob.free; expect(s.history).toEqual(r.history); expect(s.co2).toEqual(r.co2); expect(s.occupants).toEqual(r.occupants);
    expect(tick(l, s, 5000).history).toEqual(tick(l, r, 5000).history);
    const more = { ...l, rooms: l.rooms.map((q) => (q.id === 'a' ? { ...q, occupants: 1 } : q)) };
    const m = loadSave(more)!.blob.free; expect(m.history!.samples.map((x) => x.t)).toEqual([6]); expect(m.occupants).toEqual({ a: 1, b: 4 });
    const key = [...mem.keys()].find((k) => k.includes('save:'))!, o = JSON.parse(mem.get(key)!); o.v = 3; delete o.people; for (const k of ['co2', 'history', 'occupants']) delete o.free[k]; mem.set(key, JSON.stringify(o));
    const v3 = loadSave(l)!; expect(v3.dropped).toEqual([]); expect(v3.blob.free.air).toEqual(r.air); expect(v3.blob.free.co2!.a).toBeCloseTo(425e-6, 12); expect(v3.blob.free.history!.samples).toHaveLength(1);
  });
  it('damaged records are refused', () => {
    const l = busy(), r = tick(l, startRun(l), 3000), ok = (f: (h: Record<string, any>) => void) => { const h = JSON.parse(JSON.stringify(r.history)); f(h); return sanitiseHistory(l, h, r.simMs); };
    expect(ok(() => {})).toEqual(r.history);
    for (const f of [(h) => { h.every = 3; }, (h) => { h.rooms = ['a']; }, (h) => { h.samples[1].co2 = [1]; }, (h) => { h.samples[1].t = 0; }, (h) => { h.samples[3].t = 99; }, (h) => { h.samples = []; }, (h) => { h.samples[0].pa[0] = null; }] as ((h: Record<string, any>) => void)[]) expect(ok(f)).toBeNull();
  });
  it('does not disturb the bundled shelters: an idle run keeps one sample', () => {
    for (const l of BUNDLED) { const r = startRun(l); expect(r.history!.samples).toHaveLength(1); expect(setState(l, r, 'zz', 'x')).toBe(r); }
  });
});
