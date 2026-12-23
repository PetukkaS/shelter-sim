import { beforeEach, describe, expect, it } from 'vitest';
import { BUNDLED } from '../data';
import { apartment } from '../data/apartment';
import { hall } from '../data/hall';
import { school } from '../data/school';
import { apartment as legacyApartment } from '../data/legacy/apartment';
import { mountOn, wire } from '../data/build';
import { reliefFixture, twoRoomFixture } from '../data/fixtures';
import { GUST_PA, P0, airflows, deviceReadings, localAir, roomReadings, sanitiseAir, stepAir, topology } from './atmosphere';
import { withClosable } from './devices';
import { withDrive } from './drive';
import { addControl, deleteControl, pruneMode, renameControl, setRequirement } from './editorOps';
import { acceptedBy, activate, evalPred, modeMatches, modeMismatches, modeStatus, positionsFor, play, requestMode, setState, startRun, tick, triggerEvent } from './engine';
import { challengeFingerprint, layoutFingerprint } from './fingerprint';
import { exportJson, importJson, roundTrips } from './io';
import { modeNotes, referenceMatrix } from './lines';
import { analyse } from './network';
import { validateLayout } from './validate';
import { markerMass, pulse } from './zones';
import { SAVE_VERSION, loadSave, writeSave } from '../storage';
import type { Control, ControlKind, Layout, Medium, Mode, Run } from './types';

/* ------------------------------------------------------------------------------------------------ helpers */
type Put = [string, ControlKind, number, number, string?, Partial<Control>?];
const put = (l0: Layout, ...items: Put[]): Layout => items.reduce((l, [id, kind, x, y, initial, extra]) => {
  const r = addControl(l, kind, x, y);
  return { ...r.layout, controls: r.layout.controls.map((c) => (c.id === r.id ? { ...c, id, ...(initial ? { initial } : {}), ...extra } : c)) };
}, l0);
/** Two 30 m3 rooms side by side, perfectly tight unless stated, with a door between them. */
const two = (o: { door?: string; leakage?: number; bHeight?: number } = {}): Layout => {
  let l: Layout = { ...twoRoomFixture(), leakage: o.leakage ?? 0, net: { edges: [], junctions: [] } };
  if (o.bHeight) l = { ...l, rooms: l.rooms.map((r) => (r.id === 'b' ? { ...r, height: o.bHeight } : r)) };
  return o.door ? mountOn(put(l, ['TD', 'transferdamper', 0, 0, o.door]), 'TD', 'a', 'e', 75, true) : l;
};
const wires = (l: Layout, ...rs: [string, string][]): Layout => rs.reduce((x, [a, b]) => wire(x, 'air' as Medium, a, b), l);
/** Intake -> blower -> supply terminal in room a. */
const supplied = (l0: Layout, state = 'high', drive = { electric: true, manual: true, speeds: 2 as const }): Layout => {
  const l = put(l0, ['IN', 'intake', 60, 40], ['BL', 'fanunit', 150, 40], ['DF', 'diffuser', 200, 160]);
  return wires({ ...l, controls: l.controls.map((c) => (c.id === 'BL' ? { ...withDrive(c, drive), initial: state } : c)) }, ['IN.out', 'BL.a'], ['BL.b', 'DF.in']);
};
const withPa = (l: Layout, pa: Record<string, number>): Run => { const r = startRun(l); return { ...r, air: { p: { ...r.air!.p, ...pa } } }; };
const pa = (r: Run, id: string): number => r.air!.p[id];
/** Air stored above the outside pressure, m3 at reference conditions. */
const stored = (l: Layout, r: Run): number => topology(l).nodes.reduce((s, n) => s + (n.volume * pa(r, n.id)) / P0, 0);
const flow = (l: Layout, r: Run, id: string) => airflows(l, r).find((f) => f.id === id)!;
const sec = (l: Layout, r: Run, s: number): Run => tick(l, r, s * 1000);

/* --------------------------------------------------------------------------------------------------- rooms */
describe('rooms', () => {
  it('reads area, height, volume, pressure, flows, marker and exterior boundary', () => {
    const l = { ...two({ bHeight: 5 }), leakage: 0.01 };
    const r = { ...withPa(l, { a: 40 }), marker: pulse(l, 'a') };
    const [a, b] = roomReadings(l, r);
    expect(a).toMatchObject({ id: 'a', area: 12, height: 2.5, volume: 30, calibrated: true, pressurePa: 40, marker: 1 });
    expect(b).toMatchObject({ id: 'b', height: 5, volume: 60, pressurePa: 0, marker: 0 });
    expect(a.exterior.wallM).toBeCloseTo(11, 9); // 4 + 4 + 3 m; the shared 3 m faces room b
    expect(a.outflowLps).toBeGreaterThan(0); expect(a.exterior.outLps).toBeCloseTo(a.outflowLps, 12); expect(a.inflowLps).toBe(0);
  });
  it('uses the documented defaults when the plan has no scale or height', () => {
    const { scale: _s, height: _h, ...l } = two(); void _s; void _h;
    expect(roomReadings(l as Layout, startRun(l as Layout))[0]).toMatchObject({ area: 12, height: 2.5, volume: 30, calibrated: false });
  });
  it('caches the topology until something it depends on changes', () => {
    const l = two({ door: 'open' });
    expect(topology({ ...l, name: { fi: 'x', en: 'x' }, decor: [], modes: [] })).toBe(topology(l));
    expect(topology({ ...l, leakage: 1 })).not.toBe(topology(l));
    expect(topology({ ...l, rooms: l.rooms.map((r) => ({ ...r })) })).not.toBe(topology(l));
    expect(topology({ ...l, controls: [...l.controls] })).not.toBe(topology(l));
  });
});

/* ---------------------------------------------------------------------------------------- passive exchange */
describe('walls, openings and leakage', () => {
  it('isolation: a wall and a closed passage let nothing through', () => {
    for (const l of [two(), two({ door: 'closed' })]) {
      const r = sec(l, withPa(l, { a: 50, b: -20 }), 3600);
      expect(pa(r, 'a')).toBe(50); expect(pa(r, 'b')).toBe(-20);
    }
  });
  it('equalisation and conservation: an open passage evens the rooms and loses no air', () => {
    const l = two({ door: 'open' }); let r = withPa(l, { a: 60 }); const m0 = stored(l, r);
    let gap = 60;
    for (let i = 0; i < 200; i++) { r = tick(l, r, 50); const d = pa(r, 'a') - pa(r, 'b'); expect(d).toBeGreaterThanOrEqual(-1e-9); expect(d).toBeLessThanOrEqual(gap + 1e-12); gap = d; expect(stored(l, r)).toBeCloseTo(m0, 14); }
    expect(pa(r, 'a')).toBeCloseTo(30, 6); expect(pa(r, 'b')).toBeCloseTo(30, 6);
  });
  it('unequal volumes settle at the volume-weighted pressure, and the same inflow lifts the small room more', () => {
    const l = two({ door: 'open', bHeight: 5 });
    const r = sec(l, withPa(l, { a: 60 }), 30);
    expect(pa(r, 'a')).toBeCloseTo(20, 6); expect(pa(r, 'b')).toBeCloseTo(20, 6);
    const small = supplied(two()), big = supplied({ ...two(), rooms: two().rooms.map((q) => ({ ...q, height: 10 })) });
    const rise = (x: Layout) => { const r0 = { ...startRun(x), air: { p: Object.fromEntries(topology(x).nodes.map((n) => [n.id, 0])) } }; return pa(tick(x, r0, 200), 'a'); };
    expect(rise(small)).toBeGreaterThan(3 * rise(big));
  });
  it('leakage is configurable: zero holds for ever, more leaks faster, and it never overshoots', () => {
    const after = (leakage: number) => pa(sec({ ...two(), leakage }, withPa({ ...two(), leakage }, { a: 50 }), 60), 'a');
    expect(after(0)).toBe(50);
    expect(after(0.01)).toBeLessThan(50); expect(after(0.1)).toBeLessThan(after(0.01)); expect(after(100)).toBeGreaterThanOrEqual(0);
  });
  it('a doorway with an unanchored door on it is one path, controlled by the door', () => {
    let l = put(two(), ['OV', 'door', 300, 175, 'closed']);
    l = { ...l, openings: [{ id: 'aukko', x: 300, y: 145, len: 60, dir: 'v' }] };
    const ids = topology(l).links.filter((k) => k.kind !== 'leak').map((k) => k.id);
    expect(ids).toEqual(['OV']);
    const gdoor = { ...l, controls: l.controls.map((c) => ({ ...c, kind: 'gdoor' as const })) };
    expect(pa(sec(gdoor, withPa(gdoor, { a: 50 }), 1), 'a')).toBeGreaterThan(49);
    expect(pa(sec(gdoor, setState(gdoor, withPa(gdoor, { a: 50 }), 'OV', 'open'), 5), 'a')).toBeCloseTo(25, 3);
  });
  it('every bundled exterior connection is a known one, and no object is counted twice', () => {
    const outside: Record<string, string[]> = {
      kerrostalo: ['PL1', 'PO1', 'UL1', 'UO1', 'WV1'], koulu: ['PL1', 'PO1', 'UL1', 'UO1'], halli: ['PO1', 'PO2', 'UL1', 'UO1'],
    };
    for (const l of BUNDLED) {
      const ks = topology(l).links;
      expect(ks.filter((k) => (k.a < 0 || k.b < 0) && k.kind !== 'leak').map((k) => k.id).sort()).toEqual(outside[l.id]);
      expect(new Set(ks.map((k) => k.id)).size).toBe(ks.length);
    }
  });
  it('an ineffective trap with an open drain leaks; an intact one does not', () => {
    const mk = (trap: 'intact' | 'ineffective') => wire(put(two(), ['FD', 'floordrain', 150, 170, undefined, { trap }], ['SO', 'sout', 150, 260]), 'sewer', 'FD.d', 'SO.in');
    expect(pa(sec(mk('ineffective'), withPa(mk('ineffective'), { a: 50 }), 5), 'a')).toBeLessThan(45);
    expect(pa(sec(mk('intact'), withPa(mk('intact'), { a: 50 }), 5), 'a')).toBe(50);
  });
});

/* ----------------------------------------------------------------------------------------------- equipment */
describe('blowers and ducts', () => {
  it('a connected blower raises the pressure to its own limit and no further', () => {
    const l = supplied(two()); const r = sec(l, startRun(l), 600);
    expect(pa(r, 'a')).toBeGreaterThan(200); expect(pa(r, 'a')).toBeLessThanOrEqual(250 + 1e-6);
    expect(pa(r, 'b')).toBe(0);
  });
  it('a blower without intake or without outlet delivers nothing', () => {
    const l = supplied(two());
    for (const e of l.net!.edges) {
      const cut = { ...l, net: { ...l.net!, edges: l.net!.edges.filter((x) => x !== e) } };
      const r = sec(cut, startRun(cut), 60);
      expect(pa(r, 'a')).toBe(0);
      expect(deviceReadings(cut, r).BL?.lps ?? 0).toBeCloseTo(0, 9);
    }
  });
  it('power loss stops an electric blower and keeps the pressure; the crank works without power', () => {
    const l = supplied(two()); let r = sec(l, startRun(l), 60); const before = pa(r, 'a');
    r = sec(l, { ...r, outage: true }, 60);
    expect(deviceReadings(l, r).BL).toMatchObject({ setting: 'high', opening: 0, reason: 'unpowered' });
    expect(pa(r, 'a')).toBeCloseTo(before, 1);
    const c = supplied(two({ leakage: 0.01 }), 'crank'); const rc = sec(c, { ...withPa(c, { a: 0 }), outage: true }, 60);
    expect(pa(rc, 'a')).toBeGreaterThan(20);
    expect(pa(rc, 'a')).toBeLessThan(pa(sec(supplied(two({ leakage: 0.01 }), 'low'), startRun(supplied(two({ leakage: 0.01 }), 'low')), 60), 'a'));
  });
  it('internal recirculation moves air between rooms without creating any', () => {
    let l = put(two({ door: 'open' }), ['EX', 'exhin', 350, 160], ['BL', 'fanunit', 250, 40, 'high'], ['DF', 'diffuser', 200, 160]);
    l = wires(l, ['EX.out', 'BL.b'], ['BL.a', 'DF.in']);
    const an = analyse(l, startRun(l).states, true);
    expect(an.drivers.BL).toMatchObject({ effective: true, role: 'recirc', up: 'b' }); expect(an.supplyQ).toBe(0); expect(an.extractQ).toBe(0);
    let r: Run = { ...startRun(l), air: { p: Object.fromEntries(topology(l).nodes.map((n) => [n.id, 0])) } };
    for (let i = 0; i < 100; i++) { r = tick(l, r, 100); expect(stored(l, r)).toBeCloseTo(0, 12); }
    expect(pa(r, 'a')).toBeGreaterThan(pa(r, 'b'));
    expect(flow(l, r, 'TD')).toMatchObject({ from: 'a', to: 'b' });
    expect(flow(l, r, 'TD').lps).toBeCloseTo(flow(l, r, 'BL').lps, 3);
  });
  it('switching valves and damper positions steer and throttle the flow', () => {
    let l = put(two(), ['IN', 'intake', 60, 40], ['BL', 'fanunit', 140, 40, 'high'], ['VX', 'diverter', 240, 40], ['DA', 'diffuser', 200, 160], ['DB', 'diffuser', 400, 160], ['VA', 'wallvent', 0, 0, 'open'], ['VB', 'wallvent', 0, 0, 'open']);
    l = mountOn(mountOn(l, 'VA', 'a', 'w', 75), 'VB', 'b', 'e', 75);
    l = wires(l, ['IN.out', 'BL.a'], ['BL.b', 'VX.c'], ['VX.a', 'DA.in'], ['VX.b', 'DB.in']);
    const at = (s: string) => { const r = sec(l, setState(l, startRun(l), 'VX', s), 20); return [flow(l, r, 'DA').lps, flow(l, r, 'DB').lps]; };
    const [s1, s2] = l.controls.find((c) => c.id === 'VX')!.states.map((s) => at(s.id));
    expect(Math.max(...s1)).toBeGreaterThan(50); expect(Math.min(...s1)).toBeCloseTo(0, 6);
    expect(s1.indexOf(Math.max(...s1))).not.toBe(s2.indexOf(Math.max(...s2)));
    const q = ['closed', 'half', 'open'].map((s) => flow(apartment, sec(apartment, setState(apartment, startRun(apartment), 'PE2', s), 60), 'PE2').lps);
    expect(q[0]).toBe(0); expect(q[1]).toBeGreaterThan(5); expect(q[2]).toBeGreaterThan(q[1]);
  });
});

describe('automatic wall devices', () => {
  const l = (() => { const x = reliefFixture(); return { ...x, controls: x.controls.filter((c) => c.id !== 'RV2') }; })();
  const full = (o: Record<string, string> = {}) => ({ ...startRun(l), states: { ...startRun(l).states, IK1: 'high', PE2: 'closed', ...o } });
  it('a relief device holds its threshold without chattering, and setting and actual position are separate', () => {
    let r = sec(l, full(), 120);
    expect(r.env!.p).toBeCloseTo(0.4, 2);
    const seen = new Set<number>();
    for (let i = 0; i < 100; i++) { r = tick(l, r, 50); seen.add(Math.round(pa(r, 'varasto') * 1e4)); }
    expect(seen.size).toBe(1);
    const d = deviceReadings(l, r).RV1;
    expect(d.setting).toBe('auto'); expect(d.opening).toBeGreaterThan(0); expect(d.to).toBe('out'); expect(d.lps).toBeGreaterThan(50);
  });
  it('manual closure isolates it completely', () => {
    const r = sec(l, full({ RV1: 'closed' }), 120);
    expect(deviceReadings(l, r).RV1).toMatchObject({ setting: 'closed', opening: 0, lps: 0 });
    expect(deviceReadings(l, r).RV1.automatic).toBe(1);
    expect(r.env!.p).toBeGreaterThan(1);
  });
  it('relief is outward only; between two rooms it acts on their difference', () => {
    const under = { ...full({ IK1: 'off', VA1: 'closed' }), air: { p: { ...startRun(l).air!.p, varasto: -80 } } };
    expect(deviceReadings(l, tick(l, under, 50)).RV1.lps).toBe(0);
    const mk = put(two(), ['RV', 'relief', 0, 0, undefined, { conn: 'wall', flow: 'out' }]);
    const inner = mountOn({ ...mk, controls: mk.controls.map((c) => withClosable(c, true)) }, 'RV', 'a', 'e', 75, true);
    const r = sec(inner, withPa(inner, { a: 100 }), 60);
    expect(pa(r, 'a') - pa(r, 'b')).toBeLessThan(40); expect(pa(r, 'a')).toBeGreaterThan(pa(r, 'b') + 38);
    const back = sec(inner, withPa(inner, { b: 100 }), 60);
    expect(pa(back, 'b')).toBe(100);
  });
  it('the reverse event pushes air in, lifts the pressure within its own limit and passes', () => {
    const w = mountOn(put(two({ leakage: 0.01 }), ['WV', 'wallvent', 0, 0, 'open']), 'WV', 'a', 'w', 75);
    let r = triggerEvent(w, startRun(w)); let top = 0;
    r = tick(w, r, 1000); expect(localAir(w, r, 'WV').outLps).toBeLessThanOrEqual(0);
    for (let i = 0; i < 300; i++) { r = tick(w, r, 50); top = Math.max(top, pa(r, 'a')); }
    expect(top).toBeGreaterThan(50); expect(top).toBeLessThanOrEqual(GUST_PA + 1e-6);
    expect(pa(sec(w, r, 30), 'a')).toBeCloseTo(0, 3);
    const shut = setState(w, startRun(w), 'WV', 'closed');
    expect(pa(sec(w, triggerEvent(w, shut), 5), 'a')).toBe(0);
  });
});

/* -------------------------------------------------------------------------------------- pressure and modes */
describe('pressure retention and independence of modes', () => {
  const sealed = (l: Layout, r: Run): Run => ({ ...r, states: positionsFor(l, l.modes.find((m) => m.id === 'sulku')!, r.states) });
  const filtered = (l: Layout): Run => sec(l, startRun(l, 'valmius'), 5);
  for (const l of BUNDLED) {
    it(`${l.id}: sealing keeps the pressure, which then falls only by leakage`, () => {
      const r0 = filtered(l); expect(r0.env!.p).toBeGreaterThanOrEqual(0.5);
      const s = tick(l, sealed(l, r0), 50);
      expect(s.env!.p).toBeGreaterThan(r0.env!.p - 0.01);
      const min = sec(l, s, 60), ten = sec(l, min, 540);
      expect(min.env!.p).toBeGreaterThan(0.6 * s.env!.p);
      expect(ten.env!.p).toBeLessThan(min.env!.p); expect(ten.env!.p).toBeGreaterThanOrEqual(0);
      for (const f of airflows(l, min)) if (f.to === 'out' || f.from === 'out') expect(f.lps, f.id).toBeLessThan(3);
    });
    it(`${l.id}: requesting or activating a mode moves neither pressure nor equipment`, () => {
      const r0 = sealed(l, filtered(l));
      for (const m of l.modes) { const q = requestMode(r0, m.id), a = activate(l, q).run; for (const x of [q, a]) { expect(x.air).toBe(r0.air); expect(x.env).toBe(r0.env); expect(x.states).toBe(r0.states); } }
    });
  }
  it('opening the entrance lets the retained pressure out', () => {
    const r = sealed(apartment, filtered(apartment));
    const one = sec(apartment, setState(apartment, r, 'KO1', 'open'), 5), both = sec(apartment, setState(apartment, one, 'PO1', 'open'), 5);
    expect(pa(one, 'varasto')).toBeCloseTo(pa(one, 'eteinen'), 2); expect(one.env!.p).toBeGreaterThan(0.3);
    expect(both.env!.p).toBeCloseTo(0, 3);
  });
  it('bypass moves more air at a lower pressure than filtered operation', () => {
    for (const l of BUNDLED) {
      const at = (id: string, more = {}) => { const r = startRun(l); return sec(l, { ...r, states: { ...positionsFor(l, l.modes.find((m) => m.id === id)!, r.states), ...more } }, 60); };
      const b = at('ohitus', { IK1: 'high' }), f = at('suodatus', { PE2: 'half' });
      expect(flow(l, b, 'UO1').lps).toBeGreaterThan(flow(l, f, 'UO1').lps); expect(b.env!.p).toBeLessThan(f.env!.p);
    }
  });
  it('request, configuration, conditions and satisfaction are reported apart', () => {
    let r = requestMode(startRun(apartment, 'suodatus'), 'suodatus');
    expect(modeStatus(apartment, r)).toMatchObject({ requested: 'suodatus', active: 'sulku', configuration: ['sulku'], satisfied: { positions: false, conditions: false } });
    r = { ...r, states: positionsFor(apartment, apartment.modes.find((m) => m.id === 'suodatus')!, r.states) };
    expect(modeStatus(apartment, r)).toMatchObject({ configuration: ['suodatus'], satisfied: { positions: true, conditions: false } });
    r = sec(apartment, r, 60);
    expect(modeStatus(apartment, r).satisfied).toEqual({ positions: true, conditions: true });
    expect(modeStatus(apartment, r).atmosphere!.p).toBeGreaterThanOrEqual(0.5);
  });
});

/* ------------------------------------------------------------------------------------------------- marker */
describe('marker and airflow', () => {
  it('is carried by recirculated air and conserved through rooms and ducts', () => {
    let l = put(two({ door: 'open' }), ['EX', 'exhin', 350, 160], ['BL', 'fanunit', 250, 40, 'high'], ['DF', 'diffuser', 200, 160]);
    l = wires(l, ['EX.out', 'BL.b'], ['BL.a', 'DF.in']);
    let r: Run = { ...startRun(l), marker: pulse(l, 'b') };
    const mass = () => markerMass(l, r.marker!, r.air!.p, 0.05), m0 = mass();
    for (let i = 0; i < 400; i++) { r = tick(l, r, 50); expect(mass()).toBeCloseTo(m0, 9); }
    expect(r.marker!.c.a).toBeGreaterThan(0.02);
  });
  it('is flushed out by supply air at the rate of the calculated outflow', () => {
    let r: Run = { ...startRun(apartment), marker: pulse(apartment, 'varasto') };
    const mass = () => markerMass(apartment, r.marker!, r.air!.p, 0.05);
    let out = 0; const m0 = mass();
    for (let i = 0; i < 1200; i++) { r = tick(apartment, r, 50); out += (flow(apartment, r, 'UL1').lps / 1000) * 0.05 * (r.marker!.d!['duct:PE2.b'] ?? 0); }
    expect(m0 - mass()).toBeGreaterThan(1);
    expect(m0 - mass()).toBeCloseTo(out, 0);
    expect(r.marker!.c.varasto).toBeLessThan(1);
  });
  it('does not travel against a strong flow or through a wall', () => {
    const l = two(); let r: Run = { ...withPa(l, { b: 100 }), marker: pulse(l, 'b') };
    r = sec(l, r, 600); expect(r.marker!.c.a).toBe(0); expect(r.marker!.c.b).toBe(1);
  });
});

/* ----------------------------------------------------------------------------------------------- numerics */
describe('stability and determinism', () => {
  const mix = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  it('random operation for an hour stays finite and bounded in every bundled and legacy shelter', () => {
    for (const l of [...BUNDLED, legacyApartment]) {
      const rnd = mix(7); let r: Run = startRun(l); if (l.net) r = { ...r, marker: pulse(l, 'varasto') };
      for (let i = 0; i < 240; i++) {
        const c = l.controls[Math.floor(rnd() * l.controls.length)], s = c.states[Math.floor(rnd() * c.states.length)];
        r = setState(l, r, c.id, s.id);
        if (rnd() < 0.05) r = triggerEvent(l, r);
        if (rnd() < 0.1) r = { ...r, outage: !r.outage };
        r = tick(l, r, 15000);
        for (const v of Object.values(r.air!.p)) { expect(Number.isFinite(v)).toBe(true); expect(Math.abs(v)).toBeLessThanOrEqual(300); }
        for (const v of [...Object.values(r.marker?.c ?? {}), ...Object.values(r.marker?.d ?? {})]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
        expect(Number.isFinite(r.env!.T)).toBe(true);
      }
    }
  }, 60000);
  it('the balance of every room closes: stored change equals net flow', () => {
    let r = play(hall, startRun(hall), [{ t: 'set', c: 'O1', s: 'open' }, { t: 'set', c: 'IK1', s: 'high' }]);
    for (let i = 0; i < 50; i++) {
      const s = stepAir(hall, { ...r, simMs: r.simMs }, r.air!, 0.05), topo = topology(hall);
      topo.nodes.forEach((n, k) => {
        const net = topo.links.reduce((a, x, j) => a + (x.b === k ? s.transport.q[j] : 0) - (x.a === k ? s.transport.q[j] : 0), 0);
        expect((n.volume / P0) * (s.air.p[n.id] - pa(r, n.id))).toBeCloseTo(net * 0.05, 11);
      });
      r = { ...r, air: s.air };
    }
  });
  it('replay is identical, whatever the frame length', () => {
    const go = (frame: number) => {
      let r: Run = { ...startRun(school), marker: pulse(school, 'pukuA') };
      const run = (ms: number) => { for (let t = 0; t < ms; t += frame) r = tick(school, r, frame); };
      run(3000); r = setState(school, r, 'IK1', 'high'); run(9000); r = triggerEvent(school, r); run(3000); r = setState(school, r, 'O1', 'open'); run(12000);
      return JSON.stringify([r.air, r.env, r.marker, r.simMs]);
    };
    expect(go(50)).toBe(go(1500)); expect(go(1500)).toBe(go(1500)); expect(go(10)).toBe(go(3000));
  });
});

/* ------------------------------------------------------------------------------------------ mode rules */
describe('mode rules (SM 2026:1, 5.3)', () => {
  const md = (l: Layout, id: string) => l.modes.find((m) => m.id === id)!;
  const inMode = (l: Layout, id: string, more: Record<string, string> = {}): Run => { const r = startRun(l); return { ...r, states: { ...positionsFor(l, md(l, id), r.states), ...more } }; };
  it('bypass keeps the drain valve closed, and tolerates opening it for use once the mode is active', () => {
    for (const l of BUNDLED) {
      expect(modeMatches(l, inMode(l, 'ohitus', { VJ1: 'open' }), 'ohitus')).toBe(false);
      let r = activate(l, requestMode(inMode(l, 'ohitus'), 'ohitus')).run; expect(r.activeMode).toBe('ohitus');
      r = setState(l, r, 'VJ1', 'open'); expect(r.activeMode).toBe('ohitus');
      r = setState(l, r, 'PE1', 'closed'); expect(r.activeMode).toBeNull();
    }
  });
  it('bypass accepts electric full speed or the crank, and the water valve either way', () => {
    for (const IK1 of ['high', 'crank']) for (const VV1 of ['open', 'closed']) expect(modeMatches(apartment, inMode(apartment, 'ohitus', { IK1, VV1 }), 'ohitus')).toBe(true);
    for (const IK1 of ['off', 'manual', 'low']) expect(modeMatches(apartment, inMode(apartment, 'ohitus', { IK1 }), 'ohitus')).toBe(false);
  });
  it('readiness permits open or closed openings and a stopped or running unit, but ties the intake valve to the unit', () => {
    const ok = (more: Record<string, string>) => modeMatches(apartment, inMode(apartment, 'valmius', more), 'valmius');
    expect(ok({ PO1: 'open', KO1: 'open', PL1: 'open', WV1: 'open' })).toBe(true);
    expect(ok({ PE2: 'closed', VV1: 'closed', VJ1: 'closed' })).toBe(true);
    expect(ok({ IK1: 'off', VA1: 'closed' })).toBe(true); expect(ok({ IK1: 'crank', VA1: 'open' })).toBe(true);
    expect(ok({ IK1: 'off', VA1: 'open' })).toBe(false); expect(ok({ IK1: 'high', VA1: 'closed' })).toBe(false);
    expect(ok({ SU1: 'inline' })).toBe(false);
    expect(modeMismatches(apartment, inMode(apartment, 'valmius', { IK1: 'off', VA1: 'open' }), 'valmius')).toHaveLength(1); // one change is enough, whichever
  });
  it('sealed and filtered operation follow the source; filtered can reach 50 Pa', () => {
    for (const l of BUNDLED) {
      for (const c of ['PE1', 'PE2', 'VA1', 'VV1', 'VJ1']) expect(acceptedBy(md(l, 'sulku'), c)).toEqual(['closed']);
      expect(acceptedBy(md(l, 'sulku'), 'IK1')).toEqual(['off', 'manual']);
      expect(acceptedBy(md(l, 'suodatus'), 'IK1')).toEqual(['high', 'crank']);
      expect(sec(l, inMode(l, 'suodatus', { PE2: 'half' }), 60).env!.p).toBeGreaterThanOrEqual(0.5);
    }
  });
  it('the line card prints alternatives, temporary positions and the coupling note', () => {
    const row = (id: string) => Object.fromEntries(referenceMatrix(apartment)[0].rows.find((r) => r.id === id)!.cells.map((c) => [c.mode, c]));
    expect(row('VJ1').ohitus.required!.fi).toBe('Kiinni (tarvittaessa Auki)');
    expect(row('PO1').valmius).toMatchObject({ required: { fi: 'Kiinni / Auki' }, optional: true });
    expect(row('VV1').valmius.required).toBeNull(); expect(row('IK1').valmius.linked).toBe(true);
    expect(modeNotes(apartment).map((n) => n.mode.id)).toEqual(['valmius']);
  });
  it('permits, temporary and condition survive a file round trip, renaming and deleting', () => {
    for (const l of BUNDLED) expect(roundTrips(l)).toEqual({ ok: true });
    const re = renameControl(apartment, 'VJ1', 'VJX'), b = md(re, 'ohitus');
    expect(b.requires.VJX).toBe('closed'); expect(b.temporary).toEqual({ VJX: ['open'] });
    expect(evalPred(renameControl(apartment, 'VA1', 'VAX'), startRun(renameControl(apartment, 'VA1', 'VAX')), md(renameControl(apartment, 'VA1', 'VAX'), 'valmius').condition!)).toBe(true);
    expect(md(deleteControl(apartment, 'VV1'), 'ohitus').permits).not.toHaveProperty('VV1');
    expect(pruneMode(md(apartment, 'valmius'), (id) => id !== 'VA1').condition).toBeUndefined();
    const set = setRequirement(md(apartment, 'ohitus'), 'IK1', 'high'); expect(set.requires.IK1).toBe('high'); expect(set.permits).not.toHaveProperty('IK1');
  });
  it('refuses a mode condition that measures anything but positions', () => {
    const o = JSON.parse(exportJson(apartment)); o.layout.modes[0].condition = { t: 'env', k: 'p', op: '>=', v: 0.5 };
    expect(importJson(JSON.stringify(o)).ok).toBe(false);
  });
  it('a schema 8 shelter with plain requirements keeps its meaning and its fingerprint', () => {
    const plain: Mode[] = [{ id: 'm', name: { fi: 'M', en: 'M' }, requires: { PO1: 'closed' } }];
    const o = JSON.parse(exportJson({ ...apartment, modes: plain, challenges: [] })); o.version = 8; o.layout.schema = 8;
    const r = importJson(JSON.stringify(o)); if (!r.ok) throw new Error(r.error);
    expect(r.layout.schema).toBe(10); expect(r.layout.modes).toEqual(plain);
    expect(modeMatches(r.layout, startRun(r.layout), 'm')).toBe(true);
    expect(layoutFingerprint(r.layout)).toBe(layoutFingerprint({ ...apartment, modes: plain }));
    expect(validateLayout(r.layout).filter((i) => i.sev === 'error')).toEqual([]);
  });
});

/* -------------------------------------------------------------------------------------------------- saves */
describe('saved air state', () => {
  const mem = new Map<string, string>(), key = (l: Layout) => `shelter-sim:v1:save:${l.id}`;
  beforeEach(() => { mem.clear(); globalThis.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } } as Storage; });
  const blob = (free: Run, ch: Run | null) => ({ mode: 'free' as const, free, ch, order: [], idx: 0, refCol: null, done: ['sulku'] });
  it('restores the pressure of every room exactly', () => {
    const r = sec(school, setState(school, startRun(school), 'IK1', 'high'), 3);
    writeSave(school, blob(r, null));
    const s = loadSave(school)!;
    expect(s.migrated).toBe(false); expect(s.blob.free.air).toEqual(r.air); expect(s.blob.free.env).toEqual(r.env);
    expect(sec(school, s.blob.free, 5).air).toEqual(sec(school, r, 5).air);
  });
  it('a v2 save keeps positions and completion, restarts the air, and drops a challenge that measured the old pressure', () => {
    const free = setState(apartment, startRun(apartment), 'PE2', 'closed');
    const old = (id: string) => {
      const ch = { ...startRun(apartment, id), moves: 3 };
      writeSave(apartment, blob({ ...free, env: { p: 0.33, T: 9 }, activeMode: 'valmius' }, ch));
      const o = JSON.parse(mem.get(key(apartment))!); o.v = 2; delete o.free.air; delete o.ch.air; mem.set(key(apartment), JSON.stringify(o));
      return loadSave(apartment)!;
    };
    const s = old('sulku');
    expect(s.migrated).toBe(true); expect(s.blob.done).toEqual(['sulku']); expect(s.blob.free.states.PE2).toBe('closed'); expect(s.blob.free.activeMode).toBe('valmius');
    expect(s.blob.free.env!.p).not.toBeCloseTo(0.33, 3); expect(s.blob.free.air).toBeTruthy();
    expect(s.blob.ch!.moves).toBe(3);
    const e = old('suodatus'); expect(e.blob.ch!.moves).toBe(0); expect(e.dropped).toContain('challenge');
    expect(SAVE_VERSION).toBe(4);
  });
  it('repairs damaged pressures and never throws', () => {
    const fb = startRun(apartment).air!;
    const a = sanitiseAir(apartment, { p: { varasto: Infinity, eteinen: 1e9, ghost: 4 } }, fb)!;
    expect(a.p.varasto).toBe(fb.p.varasto); expect(a.p.eteinen).toBeLessThanOrEqual(500); expect(a.p).not.toHaveProperty('ghost');
    for (const x of [null, 3, {}, { p: 'x' }]) expect(sanitiseAir(apartment, x, fb)).toBeNull();
  });
  it('fingerprints cover the new mode fields and leakage', () => {
    const f = layoutFingerprint(apartment);
    expect(layoutFingerprint({ ...apartment, leakage: 1 })).not.toBe(f);
    expect(layoutFingerprint({ ...apartment, modes: apartment.modes.map((m) => ({ ...m, permits: undefined })) })).not.toBe(f);
    expect(challengeFingerprint(apartment, apartment.challenges[0])).toBe(challengeFingerprint({ ...apartment }, apartment.challenges[0]));
  });
});
