import { beforeEach, describe, expect, it } from 'vitest';
import { BUNDLED } from '../data';
import { P0, stepAir, topology } from './atmosphere';
import { co2Inventory, co2Settings, toPpm } from './co2';
import { positionsFor, setState, startRun, tick } from './engine';
import { exportJson, importJson } from './io';
import { moveOccupants, setOccupants, totalOccupants } from './occupancy';
import { loadSave, writeSave } from '../storage';
import type { Layout, Run } from './types';

/* The bundled shelters as a whole: people inside, equipment operated, long times, old files. */
const crowded = (l: Layout, n = 6): Layout => ({ ...l, rooms: l.rooms.map((r) => ({ ...r, occupants: n })) });
const mem = new Map<string, string>();
beforeEach(() => { mem.clear(); globalThis.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } } as Storage; });

describe('v1.8 in the bundled shelters', () => {
  it.each(BUNDLED.map((l) => [l.id, l] as const))('%s: the CO2 balance closes while modes change and people move', (_id, b) => {
    const l = crowded(b), set = co2Settings(l), t = topology(l), zones = t.nodes.filter((n) => n.zone).map((n) => n.id);
    let r = startRun(l), net = 0; const m0 = co2Inventory(l, r), n0 = totalOccupants(r), steps = 1200;
    for (let i = 0; i < steps; i++) {
      if (i % 200 === 0) for (const [c, s] of Object.entries(positionsFor(l, l.modes[(i / 200) % l.modes.length]))) r = setState(l, r, c, s);
      if (i % 50 === 0) r = moveOccupants(l, r, zones[i % zones.length], zones[(i * 7 + 1) % zones.length], 4);
      const m = stepAir(l, { ...r, simMs: r.simMs + 50 }, r.air!, 0.05).transport, states = r.states;
      r = tick(l, r, 50);
      m.links.forEach((k, j) => {
        if (k.a >= 0 && k.b >= 0) return;
        const x = (n: number) => (n < 0 ? set.outdoorPpm * 1e-6 : r.co2![t.nodes[n].id]), q = m.q[j], ex = k.mix ? Math.max(0, k.mix(states) - Math.abs(q)) : 0;
        const inward = q >= 0 ? q * x(k.a) : q * x(k.b), dir = k.b < 0 ? -1 : 1; // a -> b is outward when b is the outside
        net += 0.05 * (dir * inward + ex * (x(-1) - x(k.a < 0 ? k.b : k.a)));
      });
      expect(totalOccupants(r)).toBe(n0);
    }
    expect(co2Inventory(l, r) - m0).toBeCloseTo((n0 * set.perPerson * steps * 0.05) / 1000 + net, 9);
  });
  it.each(BUNDLED.map((l) => [l.id, l] as const))('%s: six simulated hours stay finite, bounded and repeatable', (_id, b) => {
    const l = crowded(b, 3), go = () => { let r = startRun(l); for (let h = 0; h < 6; h++) { for (const [c, s] of Object.entries(positionsFor(l, l.modes[h % l.modes.length]))) r = setState(l, r, c, s); r = tick(l, r, 3_600_000); } return r; };
    const r = go(), total = totalOccupants(r), V = topology(l).nodes.reduce((s, n) => s + n.volume, 0);
    // never above what everybody would give off into the smallest room, never below outdoor air
    const least = Math.min(...topology(l).nodes.filter((n) => n.zone).map((n) => n.volume)), top = 425 + ((total * 0.0052 * 6 * 3600) / 1000 / least) * 1e6;
    for (const n of topology(l).nodes) { const v = toPpm(r.co2![n.id]); expect(v).toBeGreaterThanOrEqual(425 - 1e-6); expect(v).toBeLessThanOrEqual(top); expect(Math.abs(r.air!.p[n.id])).toBeLessThan(500); }
    expect(co2Inventory(l, r)).toBeLessThanOrEqual(425e-6 * V * (1 + 500 / P0) + (total * 0.0052 * 6 * 3600) / 1000);
    expect(r.history!.samples.length).toBeLessThanOrEqual(240);
  }, 60_000);
  it('people change nothing in pressure, temperature or progress', () => {
    for (const b of BUNDLED) { const a = tick(b, setState(b, startRun(b), 'IK1', 'high'), 20_000), l = crowded(b), c = tick(l, setState(l, startRun(l), 'IK1', 'high'), 20_000); expect(c.air).toEqual(a.air); expect(c.env).toEqual(a.env); expect(c.activeMode).toBe(a.activeMode); }
  });
});

describe('v1.8 migration', () => {
  it('a schema 9 file gives the same simulation as before, with nobody inside', () => {
    for (const b of BUNDLED) {
      const old = JSON.parse(exportJson(b)); old.version = 9; old.layout.schema = 9; delete old.layout.capacity; for (const q of old.layout.rooms) delete q.occupants;
      const r = importJson(JSON.stringify(old)); if (!r.ok) throw new Error(r.error);
      const x = tick(r.layout, startRun(r.layout), 5000); expect(x.air).toEqual(tick(b, startRun(b), 5000).air); expect(x.occupants).toEqual({}); expect(r.layout.co2).toBeUndefined(); // people do not move air
    }
  });
  it('v1.7 saves (v3) keep positions, pressure, time and a running challenge', () => {
    const l = BUNDLED[0], strip = (r: Run) => { const { co2: _c, history: _h, occupants: _o, ...x } = r; void _c; void _h; void _o; return x; };
    const free = tick(l, setState(l, startRun(l), 'IK1', 'high'), 4000), ch = tick(l, setState(l, startRun(l, l.challenges[0].id), 'IK1', 'high'), 4000);
    writeSave(l, { mode: 'challenge', free, ch, order: [], idx: 0, refCol: null, done: [l.challenges[0].id] });
    const key = [...mem.keys()][0], o = JSON.parse(mem.get(key)!); mem.set(key, JSON.stringify({ ...o, v: 3, people: undefined, free: strip(o.free), ch: strip(o.ch) }));
    const s = loadSave(l)!; expect(s.dropped).toEqual([]); expect(s.migrated).toBe(true); expect(s.blob.done).toEqual([l.challenges[0].id]);
    for (const [got, was] of [[s.blob.free, free], [s.blob.ch!, ch]] as const) { expect(got.air).toEqual(was.air); expect(got.states).toEqual(was.states); expect(got.simMs).toBe(was.simMs); expect(got.moves).toBe(was.moves); expect(got.co2).toBeTruthy(); expect(got.history!.samples).toHaveLength(1); }
  });
  it('runtime changes of occupancy come back after a reload in free play, a challenge keeps the layout numbers', () => {
    const l = BUNDLED[0], z = l.rooms[0].id, free = setOccupants(l, startRun(l), z, 9), ch = { ...startRun(l, l.challenges[0].id), occupants: { [z]: 5 } };
    writeSave(l, { mode: 'free', free, ch, order: [], idx: 0, refCol: null });
    const s = loadSave(l)!; expect(s.blob.free.occupants).toEqual({ varasto: 24, [z]: 9 }); expect(s.blob.ch!.occupants).toEqual({ varasto: 24 });
  });
});
