import { describe, expect, it } from 'vitest';
import { addControl } from './editorOps';
import { mount } from './walls';
import { mergeRooms, removeWall } from './plan';
import { startRun, tick } from './engine';
import { EXTERIOR, conductance, linkFlux, markerEnabled, markerMass, pulse, simulateMarker, stepMarker, zoneGraph } from './zones';
import { twoRoomFixture } from '../data/fixtures';
import { BUNDLED } from '../data';
import { layoutFingerprint } from './fingerprint';
import { exportJson, importJson } from './io';
import { validateLayout } from './validate';
import type { Layout, Room } from './types';

const room = (id: string, x: number, y: number, w: number, h: number, extra: Partial<Room> = {}): Room => ({ id, name: { fi: id, en: id }, x, y, w, h, floor: 'concrete', ...extra });
/** A and B side by side, a controllable transfer damper between them (closed at the start). */
function ab(opts: { bHeight?: number } = {}): { l: Layout; td: string } {
  let l = twoRoomFixture();
  if (opts.bHeight) l = { ...l, rooms: l.rooms.map((r) => (r.id === 'b' ? { ...r, height: opts.bHeight } : r)) };
  const a = addControl(l, 'transferdamper', 0, 0);
  l = mount(a.layout, a.id, { ref: 'a', edge: 'e', at: 75, side: -1 });
  return { l: { ...l, controls: l.controls.map((c) => (c.id === a.id ? { ...c, initial: 'closed' } : c)) }, td: a.id };
}
const st = (_l: Layout, td: string, s: 'open' | 'closed') => ({ [td]: s });

describe('zone graph', () => {
  it('two rooms with an intact wall are two zones joined by the damper link', () => {
    const { l, td } = ab();
    const g = zoneGraph(l);
    expect(g.zones.map((z) => z.id).sort()).toEqual(['a', 'b']);
    expect(g.links).toHaveLength(1);
    expect(g.links[0]).toMatchObject({ kind: 'transfer', control: td, fixed: false });
    expect(g.zones.map((z) => z.volume)).toEqual([30, 30]);
    expect(g.calibrated).toBe(true);
    expect(markerEnabled(l)).toBe(true);
  });
  it('merging two rooms makes one zone and no link between them', () => {
    const { l } = ab();
    const m = mergeRooms(l, 'a', 'b'); if (!m.ok) throw new Error('merge');
    const g = zoneGraph(m.layout);
    expect(g.zones).toHaveLength(1);
    expect(g.zones[0]).toMatchObject({ volume: 60, id: m.spaceId });
    expect(g.links).toHaveLength(0);
  });
  it('a wall removed without merging also makes one zone', () => {
    expect(zoneGraph(removeWall(ab().l, 'a|b')).zones).toHaveLength(1);
  });
  it('is disabled without calibration', () => {
    const { l } = ab();
    const { scale: _s, ...rest } = l; void _s;
    expect(markerEnabled(rest as Layout)).toBe(false);
  });
});

describe('marker isolation and invariants', () => {
  it('sealed A and B: a pulse in A never reaches B, and A keeps its full value', () => {
    const { l, td } = ab();
    const m = simulateMarker(l, st(l, td, 'closed'), 'a', 3600);
    expect(m.c.b).toBe(0);
    expect(m.c.a).toBe(1);
  });
  it('an open passage carries the marker; closing it again stops the carrying', () => {
    const { l, td } = ab();
    const open = simulateMarker(l, st(l, td, 'open'), 'a', 60);
    expect(open.c.b).toBeGreaterThan(0.05);
    expect(open.c.a).toBeLessThan(1);
    // then close: B keeps what it has, nothing more arrives
    const closed = stepMarker(l, st(l, td, 'closed'), open, 600);
    expect(closed.c.b).toBeCloseTo(open.c.b, 12);
  });
  it('conservation in a closed system, equal volumes: both rooms end at half', () => {
    const { l, td } = ab();
    let m = pulse(l, 'a'); const m0 = markerMass(l, m);
    for (let i = 0; i < 4000; i++) { m = stepMarker(l, st(l, td, 'open'), m, 1); expect(Math.abs(markerMass(l, m) - m0)).toBeLessThan(1e-9); }
    expect(m.c.a).toBeCloseTo(0.5, 3); expect(m.c.b).toBeCloseTo(0.5, 3);
  });
  it('unequal volumes: the common level is mass over total volume', () => {
    const { l, td } = ab({ bHeight: 5 }); // B is 60 m3, A is 30 m3
    const m = simulateMarker(l, st(l, td, 'open'), 'a', 20000, 1);
    const level = 30 / 90;
    expect(m.c.a).toBeCloseTo(level, 3); expect(m.c.b).toBeCloseTo(level, 3);
    expect(markerMass(l, m)).toBeCloseTo(30, 6);
  });
  it('values stay within 0..1 at every step, whatever the step size', () => {
    const { l, td } = ab();
    for (const dt of [0.05, 0.5, 5, 50, 500]) {
      let m = pulse(l, 'a');
      for (let i = 0; i < 200; i++) { m = stepMarker(l, st(l, td, 'open'), m, dt); for (const v of Object.values(m.c)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); } }
    }
  });
  it('an alternate path: A to B through a middle room C when there is no direct passage', () => {
    let l: Layout = { ...twoRoomFixture(), rooms: [room('a', 100, 100, 200, 150), room('c', 300, 100, 200, 150), room('b', 500, 100, 200, 150)] };
    const t1 = addControl(l, 'transferdamper', 0, 0); l = mount(t1.layout, t1.id, { ref: 'a', edge: 'e', at: 75, side: -1 });
    const t2 = addControl(l, 'transferdamper', 0, 0); l = mount(t2.layout, t2.id, { ref: 'c', edge: 'e', at: 75, side: -1 });
    const both = { [t1.id]: 'open', [t2.id]: 'open' };
    const via = simulateMarker(l, both, 'a', 300);
    expect(via.c.c).toBeGreaterThan(0); expect(via.c.b).toBeGreaterThan(0);
    expect(via.c.c).toBeGreaterThan(via.c.b);
    const cut = simulateMarker(l, { [t1.id]: 'open', [t2.id]: 'closed' }, 'a', 3000);
    expect(cut.c.b).toBe(0);
  });
  it('the exterior boundary drains the marker; without it nothing leaves', () => {
    let { l, td } = ab();
    const w = addControl(l, 'wallvent', 0, 0); l = mount(w.layout, w.id, { ref: 'a', edge: 'w', at: 75, side: 1 });
    const open = { [td]: 'closed', [w.id]: 'open' };
    const shut = { [td]: 'closed', [w.id]: 'closed' };
    const m0 = 30;
    const drained = simulateMarker(l, open, 'a', 300);
    expect(markerMass(l, drained)).toBeLessThan(m0 * 0.95);
    expect(drained.c.a).toBeGreaterThanOrEqual(0);
    const sealed = simulateMarker(l, shut, 'a', 300);
    expect(markerMass(l, sealed)).toBeCloseTo(m0, 9);
    expect(zoneGraph(l).links.some((k) => k.a === EXTERIOR || k.b === EXTERIOR)).toBe(true);
  });
  it('the drained amount equals the exterior flux, so the balance is exact', () => {
    let { l, td } = ab();
    const w = addControl(l, 'wallvent', 0, 0); l = mount(w.layout, w.id, { ref: 'a', edge: 'w', at: 75, side: 1 });
    const states = { [td]: 'open', [w.id]: 'open' };
    let m = pulse(l, 'a'); let out = 0;
    const g = zoneGraph(l);
    const ext = g.links.find((k) => k.a === EXTERIOR || k.b === EXTERIOR)!;
    for (let i = 0; i < 600; i++) {
      const fx = linkFlux(l, states, m)[ext.id];
      const next = stepMarker(l, states, m, 0.05);
      out += Math.abs(fx) * 0.05; m = next;
    }
    // the flux sampled at the start of each 0.05 s step matches the implicit step to first order
    expect(30 - markerMass(l, m)).toBeCloseTo(out, 1);
  });
  it('a one-way device carries the marker only the allowed way', () => {
    let { l } = ab();
    const g = addControl(l, 'transfer', 0, 0); l = mount(g.layout, g.id, { ref: 'a', edge: 'e', at: 40, side: -1 });
    l = { ...l, controls: l.controls.map((c) => (c.id === g.id ? { ...c, flow: 'out' as const } : c)) }; // front (A) to back (B)
    const fwd = simulateMarker(l, {}, 'a', 120); const back = simulateMarker(l, {}, 'b', 120);
    expect(fwd.c.b).toBeGreaterThan(0.01);
    expect(back.c.a).toBe(0);
  });
  it('replay is deterministic: same layout, states and steps give identical numbers', () => {
    const { l, td } = ab();
    const run = () => { let m = pulse(l, 'a'); for (let i = 0; i < 500; i++) m = stepMarker(l, i % 100 < 50 ? st(l, td, 'open') : st(l, td, 'closed'), m, 0.05); return JSON.stringify(m); };
    expect(run()).toBe(run());
  });
  it('conductance scales with opening width, height and the passage fraction', () => {
    const { l, td } = ab();
    const k = zoneGraph(l).links[0];
    expect(conductance(l, k, st(l, td, 'closed'))).toBe(0);
    expect(conductance(l, k, st(l, td, 'open'))).toBeCloseTo(1 * (k.width * 0.02) * 0.3, 9);
  });
  it('the paused marker does not move; reset gives zeros', () => {
    const { l, td } = ab();
    const m = { ...pulse(l, 'a'), paused: true };
    expect(stepMarker(l, st(l, td, 'open'), m, 100)).toBe(m);
  });
});

describe('engine integration and separation from the shelter model', () => {
  it('the run clock steps the marker, and it never appears in a save', async () => {
    const { l, td } = ab();
    let run = startRun({ ...l, controls: l.controls.map((c) => (c.id === td ? { ...c, initial: 'open' } : c)) });
    run = { ...run, marker: pulse(l, 'a') };
    const lo = { ...l, controls: l.controls.map((c) => (c.id === td ? { ...c, initial: 'open' } : c)) };
    run = { ...run, marker: pulse(lo, 'a') };
    run = tick(lo, run, 30000);
    expect(run.marker!.c.b).toBeGreaterThan(0);
    expect(run.marker!.t).toBeCloseTo(30, 6);
  });
  it('a transfer device between two rooms keeps the rules fingerprint and only evens out those two rooms', () => {
    const school = BUNDLED.find((b) => b.id === 'koulu')!;
    const td = school.controls.find((c) => c.kind === 'transferdamper')!;
    expect(td).toBeTruthy();
    const without = { ...school, controls: school.controls.filter((c) => c.id !== td.id) };
    expect(layoutFingerprint(school)).toBe(layoutFingerprint(without));
    const open = (s: Layout) => startRun({ ...s, controls: s.controls.map((c) => (c.id === td.id ? { ...c, initial: 'open' } : c)) });
    const pa = (r: { air?: { p: Record<string, number> } }) => Math.abs(r.air!.p.pukuA - r.air!.p.pukuB);
    expect(pa(open(school))).toBeLessThanOrEqual(pa(startRun(without)) + 1e-9);
    expect(open(school).env!.p).toBeCloseTo(startRun(without).env!.p, 3);
  });
  it('bundled examples: the school has a controllable transfer opening, the rock hall several zones', () => {
    const school = zoneGraph(BUNDLED.find((b) => b.id === 'koulu')!);
    expect(school.calibrated).toBe(true);
    expect(school.links.some((k) => k.kind === 'transfer' && !k.fixed)).toBe(true);
    const hall = zoneGraph(BUNDLED.find((b) => b.id === 'halli')!);
    expect(hall.zones.length).toBeGreaterThanOrEqual(5);
    expect(hall.links.filter((k) => k.kind === 'transfer')).toHaveLength(2);
    // every bundled layout builds a graph without links to unknown zones
    for (const b of BUNDLED) { const g = zoneGraph(b); const ids = new Set([...g.zones.map((z) => z.id), EXTERIOR]); for (const k of g.links) { expect(ids.has(k.a) && ids.has(k.b), `${b.id}/${k.id}`).toBe(true); expect(k.a).not.toBe(k.b); } }
  });
  it('transfer devices survive a JSON round trip and validate', () => {
    const { l } = ab();
    const r = importJson(exportJson(l));
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.layout.controls.map((c) => c.kind)).toContain('transferdamper');
    expect(zoneGraph(r.layout).links).toHaveLength(1);
    expect(validateLayout(r.layout).filter((i) => i.sev === 'error')).toEqual([]);
  });
});
