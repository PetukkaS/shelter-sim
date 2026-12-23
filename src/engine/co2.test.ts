import { describe, expect, it } from 'vitest';
import { BUNDLED } from '../data';
import { apartment as legacyApartment } from '../data/legacy/apartment';
import { airRooms, ducts, gridShelter, place, ventilated } from '../data/fixtures';
import { airflows, roomReadings, stepAir, topology } from './atmosphere';
import { DEFAULT_CO2_PER_PERSON, DEFAULT_OUTDOOR_PPM, co2Inventory, co2Readings, co2Settings, initialCo2, sanitiseCo2, stepCo2, toPpm } from './co2';
import { activate, requestMode, setState, startRun, tick, timeMoving } from './engine';
import { exportJson, importJson, roundTrips } from './io';
import { moveOccupants, setOccupants } from './occupancy';
import { steadyState } from './physics';
import type { Layout, Run } from './types';

const sec = (l: Layout, r: Run, s: number): Run => tick(l, r, s * 1000);
const ppm = (r: Run, id: string): number => toPpm(r.co2![id]);
const flow = (l: Layout, r: Run, id: string) => airflows(l, r).find((f) => f.id === id)!;
/** Set the CO2 of single rooms and ducts, in ppm. */
const withPpm = (r: Run, v: Record<string, number>): Run => ({ ...r, co2: { ...r.co2, ...Object.fromEntries(Object.entries(v).map(([k, p]) => [k, p * 1e-6])) } });
const G = DEFAULT_CO2_PER_PERSON / 1000; // m3/s
const V = 30;

/* The expected values below are worked out by hand from V dx/dt = N G + Q (x_out - x), not taken from the model. */
describe('CO2 against closed-form solutions', () => {
  it('empty sealed room: constant', () => {
    const l = airRooms({ co2: { initial: 1500 } }), r = startRun(l), e = sec(l, r, 3600);
    expect(e.co2).toBe(r.co2); expect(ppm(e, 'a')).toBeCloseTo(1500, 9); expect(timeMoving(l, r)).toBe(false);
  });
  it('occupied sealed room: x = x0 + N G t / V', () => {
    const l = airRooms({ a: 10 }), r = sec(l, startRun(l), 3600);
    // 10 people, 30 m3, 1 h: 0.052 l/s * 3600 s = 187.2 l in 30 m3 = 6240 ppm above the start
    expect(ppm(r, 'a')).toBeCloseTo(425 + 6240, 3);
    expect(r.co2!.b).toBe(DEFAULT_OUTDOOR_PPM * 1e-6);
  });
  it('the rise is proportional to people and inverse to volume', () => {
    const rise = (a: number, b: number, h?: number) => { const l = airRooms({ a, b, bHeight: h }), r = sec(l, startRun(l), 600); return [ppm(r, 'a') - 425, ppm(r, 'b') - 425]; };
    const [a, b] = rise(4, 12); expect(b / a).toBeCloseTo(3, 9);
    const [c, d] = rise(8, 8, 5); expect(c / d).toBeCloseTo(2, 9);
    const l = airRooms({ a: 4, co2: { perPerson: 0.0104 } }); expect(ppm(sec(l, startRun(l), 600), 'a') - 425).toBeCloseTo(2 * a, 6);
  });
  it('fresh air dilutes exponentially: x = x_out + (x0 - x_out) exp(-Q t / V)', () => {
    const l = ventilated(airRooms({ co2: { initial: 5000 } })); let r = startRun(l);
    const q = flow(l, r, 'DF').lps / 1000; expect(q).toBeGreaterThan(0.05);
    // let the ducts fill with outdoor air first; they hold 0.05 m3 each
    r = withPpm(sec(l, r, 20), { a: 5000 });
    r = sec(l, r, 300);
    expect(ppm(r, 'a')).toBeCloseTo(425 + 4575 * Math.exp((-q * 300) / V), 0);
    expect(flow(l, r, 'UL').lps / 1000).toBeCloseTo(q, 6);
  });
  it('occupied and ventilated: settles at x_out + N G / Q', () => {
    const l = ventilated(airRooms({ a: 20 })), r = sec(l, startRun(l), 7200), q = flow(l, r, 'DF').lps / 1000;
    expect(ppm(r, 'a')).toBeCloseTo(425 + ((20 * G) / q) * 1e6, 2);
  });
  it('open passage without net flow: the difference decays with exp(-g (1/Va + 1/Vb) t)', () => {
    const l = airRooms({ damper: 'open', bHeight: 5 });
    let r = withPpm(startRun(l), { a: 3000, b: 600 });
    const k = topology(l).links.find((x) => x.id === 'TD')!, g = k.mix!(r.states); expect(g).toBeCloseTo(1.2 * 0.3, 9);
    r = sec(l, r, 60);
    expect(ppm(r, 'a') - ppm(r, 'b')).toBeCloseTo(2400 * Math.exp(-g * (1 / 30 + 1 / 60) * 60), -0.5);
    const e = sec(l, r, 3600), mean = (3000 * 30 + 600 * 60) / 90;
    expect(ppm(e, 'a')).toBeCloseTo(mean, 6); expect(ppm(e, 'b')).toBeCloseTo(mean, 6);
  });
});

describe('CO2 transport', () => {
  const recirc = (damper: string, extra: Parameters<typeof airRooms>[0] = {}, filter = false) => {
    const l = place(airRooms({ damper, ...extra }), ['EX', 'exhin', 350, 160], ['BL', 'fanunit', 250, 40, 'high'], ['DF', 'diffuser', 200, 160], ...(filter ? [['SU', 'filter', 300, 40, 'inline'] as [string, 'filter', number, number, string]] : []));
    return filter ? ducts(l, ['EX.out', 'SU.a'], ['SU.b', 'BL.b'], ['BL.a', 'DF.in']) : ducts(l, ['EX.out', 'BL.b'], ['BL.a', 'DF.in']);
  };
  it('recirculation, filtered or not, spreads CO2 and removes none', () => {
    for (const f of [false, true]) {
      const l = recirc('open', {}, f); let r = withPpm(startRun(l), { a: 4000, b: 1000 }); const m0 = co2Inventory(l, r);
      expect(flow(l, sec(l, r, 5), 'DF').lps).toBeGreaterThan(50);
      for (let i = 0; i < 200; i++) { r = tick(l, r, 50); expect(co2Inventory(l, r)).toBeCloseTo(m0, 12); }
      r = sec(l, r, 1800); expect(co2Inventory(l, r)).toBeCloseTo(m0, 10); expect(ppm(r, 'a')).toBeCloseTo(ppm(r, 'b'), 4);
    }
  });
  it('recirculation with people: the whole amount given off stays inside', () => {
    const l = recirc('open', { a: 6 }), r0 = startRun(l), r = sec(l, r0, 1000);
    expect(co2Inventory(l, r) - co2Inventory(l, r0)).toBeCloseTo(6 * G * 1000, 9);
  });
  it('a particulate filter in the supply changes nothing but the flow', () => {
    const at = (f: string) => { const l = ventilated(airRooms({ a: 10 }), 'a', f), r = sec(l, startRun(l), 7200), q = flow(l, r, 'DF').lps / 1000; return (ppm(r, 'a') - 425) * q; };
    expect(at('inline')).toBeCloseTo(10 * G * 1e6, 2);
    const kinds = ventilated(airRooms()).controls.find((c) => c.id === 'SU')!.states.map((s) => s.id);
    for (const s of kinds.filter((x) => x !== 'inline')) { const v = at(s); if (Number.isFinite(v) && v > 1) expect(v).toBeCloseTo(10 * G * 1e6, 2); }
  });
  it('disconnected rooms do not affect each other', () => {
    for (const l of [airRooms({ a: 30 }), airRooms({ a: 30, damper: 'closed' })]) {
      const r = sec(l, startRun(l), 1800); expect(ppm(r, 'a')).toBeGreaterThan(9000); expect(ppm(r, 'b')).toBeCloseTo(425, 9);
    }
  });
  it('what leaves with the exhaust is what the rooms lose', () => {
    const l = ventilated(airRooms({ damper: 'open', a: 15, b: 3 }), 'b'); let r = startRun(l), out = 0, inn = 0; const m0 = co2Inventory(l, r), duct = 'duct:EX.out';
    expect(topology(l).index.has(duct)).toBe(true);
    for (let i = 0; i < 4000; i++) {
      const s = stepAir(l, { ...r, simMs: r.simMs + 50 }, r.air!, 0.05).transport;
      r = tick(l, r, 50);
      s.links.forEach((k, n) => { if (k.b < 0) out += 0.05 * s.q[n] * r.co2![s.nodes[k.a].id]; if (k.a < 0) inn += 0.05 * s.q[n] * 425e-6; });
    }
    expect(out).toBeGreaterThan(0.01);
    expect(co2Inventory(l, r) - m0).toBeCloseTo(18 * G * 200 + inn - out, 10);
  });
  it('pressure changes alone never change the fraction', () => {
    const l = ventilated(airRooms({ damper: 'open' })); let r = setState(l, startRun(l), 'BL', 'off');
    for (let i = 0; i < 6; i++) { r = sec(l, setState(l, r, 'BL', i % 2 ? 'off' : 'high'), 7.3); for (const v of Object.values(r.co2!)) expect(toPpm(v)).toBeCloseTo(425, 8); }
  });
  it('a one-way device lets nothing through against its direction', () => {
    const l: Layout = { ...airRooms({ damper: 'open' }) }; const w = { ...l, controls: l.controls.map((c) => ({ ...c, flow: 'out' as const })) };
    const g = topology(w).links.find((k) => k.id === 'TD')!; expect(g.mix).toBeUndefined();
    let r = withPpm(startRun(w), { [topology(w).nodes[g.b].id]: 9000 }); r = sec(w, r, 600);
    expect(ppm(r, topology(w).nodes[g.a].id)).toBeCloseTo(425, 9);
  });
  it('modes, activation and the marker never set or read CO2', () => {
    const l = BUNDLED[0]; let r = withPpm(startRun(l), { varasto: 2500 }); const c = r.co2;
    for (const m of l.modes) { r = activate(l, requestMode(r, m.id)).run; expect(r.co2).toBe(c); }
    const plain = sec(l, r, 60), marked = sec(l, { ...r, marker: { c: { varasto: 1 }, zone: 'varasto', paused: false, t: 0 } }, 60);
    expect(marked.co2).toEqual(plain.co2);
  });
});

describe('CO2 over long times and in the bundled shelters', () => {
  it('stays finite and between the possible limits for a simulated day', () => {
    const l = ventilated(airRooms({ damper: 'open', a: 12, b: 4 }), 'b'); let r = startRun(l), prev = 0;
    for (let h = 0; h < 24; h++) { r = sec(l, r, 3600); const now = ppm(r, 'b'); if (h > 2) expect(now).toBeCloseTo(prev, 6); prev = now; }
    const q = flow(l, r, 'DF').lps / 1000; expect(prev).toBeCloseTo(425 + ((16 * G) / q) * 1e6, 2);
  }, 60_000);
  it('a big step gives the same end state as many small ones (implicit, unconditionally stable)', () => {
    const l = gridShelter(20), r = startRun(l), air = stepAir(l, r, steadyState(l, r).air, 1).transport;
    let x = r.co2!; for (let i = 0; i < 60; i++) x = stepCo2(l, r.states, x, r.occupants, 1e6, air);
    let y = x; for (let i = 0; i < 100; i++) y = stepCo2(l, r.states, y, r.occupants, 1, air);
    for (const k of Object.keys(x)) { expect(Number.isFinite(x[k])).toBe(true); expect(toPpm(y[k])).toBeCloseTo(toPpm(x[k]), 1); }
  });
  it('without people the bundled shelters stay at the outdoor level and the clock may idle', () => {
    for (const b of BUNDLED) { const l = { ...b, rooms: b.rooms.map(({ occupants: _o, ...q }) => q) }, r = startRun(l), e = sec(l, r, 60); expect(e.co2).toBe(r.co2); expect(timeMoving(l, e)).toBe(false); }
  });
  it('moving people moves the source, and the clock runs until CO2 has settled', () => {
    const l = airRooms({ a: 10 }); let r = sec(l, startRun(l), 300); const a = ppm(r, 'a');
    r = moveOccupants(l, r, 'a', 'b', 10); expect(timeMoving(l, r)).toBe(true); r = sec(l, r, 300);
    expect(ppm(r, 'a')).toBeCloseTo(a, 9); expect(ppm(r, 'b')).toBeCloseTo(a, 6);
    expect(timeMoving(l, setOccupants(l, r, 'b', 0))).toBe(false); // sealed: nothing left to change
    const v = ventilated(airRooms({ a: 10 })), s = setOccupants(v, sec(v, startRun(v), 600), 'a', 0);
    expect(timeMoving(v, s)).toBe(true); expect(timeMoving(v, sec(v, s, 7200))).toBe(false);
  });
  it('a layout without a drawn network has one shared volume', () => {
    const l: Layout = { ...legacyApartment, rooms: legacyApartment.rooms.map((q, i) => (i < 2 ? { ...q, occupants: 5 } : q)) };
    const r = sec(l, startRun(l), 120), c = co2Readings(l, r)!;
    expect(c.rooms).toHaveLength(1); expect(c.rooms[0]).toMatchObject({ id: 'suoja', occupants: 10 }); expect(c.maxPpm).toBeGreaterThan(425);
  });
});

describe('CO2 settings and readings', () => {
  it('reads ppm per room next to the other room readings', () => {
    const l = airRooms({ a: 10, co2: { outdoor: 400, initial: 900 } }), r = sec(l, startRun(l), 60);
    expect(co2Settings(l)).toEqual({ outdoorPpm: 400, initialPpm: 900, perPerson: DEFAULT_CO2_PER_PERSON });
    const [a, b] = roomReadings(l, r); expect([a.occupants, b.occupants]).toEqual([10, 0]); expect(a.co2Ppm).toBeCloseTo(900 + 104, 6); expect(b.co2Ppm).toBeCloseTo(900, 9);
    const c = co2Readings(l, r)!; expect(c.meanPpm).toBeCloseTo(952, 6); expect(c.maxPpm).toBeCloseTo(1004, 6); expect(c.rooms[0].generationLps).toBeCloseTo(0.052, 12);
  });
  it('settings round-trip, bad ones are refused', () => {
    const l = airRooms({ co2: { outdoor: 430, initial: 800, perPerson: 0.004 } }); expect(roundTrips(l)).toEqual({ ok: true });
    for (const co2 of [{ outdoor: -1 }, { initial: 2e5 }, { perPerson: 1 }, { outdoor: 'x' }, 5]) expect(importJson(exportJson({ ...l, co2: co2 as never })).ok).toBe(false);
  });
  it('damaged stored values are repaired', () => {
    const l = airRooms(); expect(sanitiseCo2(l, { a: 0.002, b: NaN, ghost: 1 })).toEqual({ a: 0.002, b: initialCo2(l).b });
    for (const x of [null, 3, [], 'x']) expect(sanitiseCo2(l, x)).toBeNull();
    expect(sanitiseCo2(l, { a: -1, b: 2 })).toEqual(initialCo2(l));
  });
});
