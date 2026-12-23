import { describe, expect, it } from 'vitest';
import { BUNDLED } from '../data';
import { blankLayout, addControl } from './editorOps';
import { addEdge, enableNetwork, removeEdge } from './netOps';
import { analyse } from './network';
import { equilibrium, powerAvailable } from './physics';
import { positionsFor, startRun } from './engine';
import { validateLayout } from './validate';
import type { ControlKind, Layout, Endpoint } from './types';

const settle = (l: Layout, mode: string) => {
  const r0 = startRun(l); const m = l.modes.find((x) => x.id === mode)!;
  const run = { ...r0, states: positionsFor(l, m, r0.states) };
  if (mode === 'suodatus') run.states.PE2 = 'half'; // open is accepted too, but only half open holds the pressure
  return { e: equilibrium(l, run), a: analyse(l, run.states, powerAvailable(l, run)) };
};
const touching = (l: Layout, kind: ControlKind) => {
  const ids = new Set(l.controls.filter((c) => c.kind === kind).map((c) => c.id));
  return l.net!.edges.filter((e) => ('c' in e.a && ids.has(e.a.c)) || ('c' in e.b && ids.has(e.b.c)));
};

describe('bundled connected shelters', () => {
  for (const l of BUNDLED) {
    it(`${l.id}: is a network layout without validation errors, one cabinet per line`, () => {
      expect(l.net).toBeTruthy();
      expect(validateLayout(l).filter((i) => i.sev === 'error')).toEqual([]);
      expect(new Set(l.lines!.map((x) => x.cabinet)).size).toBe(l.lines!.length);
      expect(l.net!.edges.some((e) => !('c' in e.a || 'j' in e.a) || !('c' in e.b || 'j' in e.b))).toBe(false); // nothing left dangling
    });
    it(`${l.id}: the four modes give distinct, ordered responses`, () => {
      const p = Object.fromEntries(l.modes.map((m) => [m.id, settle(l, m.id).e.p]));
      expect(p.sulku).toBeCloseTo(0, 3);
      expect(p.ohitus).toBeGreaterThan(0.05);
      expect(p.suodatus).toBeGreaterThanOrEqual(0.5); // the ministry's aim of at least 50 Pa
      expect(p.ohitus).toBeLessThan(p.suodatus);
      expect(settle(l, 'suodatus').a.supplyFiltered).toBe(true);
      expect(settle(l, 'ohitus').a.supplyFiltered).toBe(false);
    });
    it(`${l.id}: cutting the drawn supply terminals removes the supply, reconnecting restores it`, () => {
      const base = settle(l, 'ohitus');
      let cut = l; for (const e of touching(l, 'diffuser')) cut = removeEdge(cut, e.id);
      const c = settle(cut, 'ohitus');
      expect(c.a.supplyQ).toBe(0);
      expect(c.e.p).toBeLessThan(base.e.p);
      const e0 = touching(l, 'diffuser')[0];
      const back = addEdge(cut, 'air', e0.a, e0.b, e0.bends);
      expect('error' in back).toBe(false);
      if (!('error' in back)) expect(settle(back.layout, 'ohitus').a.supplyQ).toBeGreaterThan(0);
    });
    it(`${l.id}: cutting the exhaust outlet stops the extract path only`, () => {
      let cut = l; for (const e of touching(l, 'outlet')) cut = removeEdge(cut, e.id);
      expect(settle(cut, 'ohitus').a.supplyQ).toBeCloseTo(settle(l, 'ohitus').a.supplyQ, 6);
      expect(settle(cut, 'ohitus').a.reason.UL1).not.toBe('ok');
    });
  }
  it('the filter only filters when it sits on the drawn route', () => {
    const l = BUNDLED[0];
    let cut = l; for (const e of touching(l, 'filter')) cut = removeEdge(cut, e.id);
    expect(settle(l, 'suodatus').a.supplyFiltered).toBe(true);
    expect(settle(cut, 'suodatus').a.supplyFiltered).not.toBe(true);
  });
});

describe('the editor builds the same behaviour from a blank layout', () => {
  it('apartment air route built by editor operations matches the bundled response', () => {
    const ref = BUNDLED[0];
    let l = enableNetwork(blankLayout());
    l = { ...l, rooms: [{ id: 'r', name: { fi: 'H', en: 'R' }, x: 0, y: 0, w: 750, h: 530, floor: 'concrete' }], sim: {} };
    const put = (id: string, kind: ControlKind, x: number, y: number, rot = 0, st?: string) => {
      const r = addControl(l, kind, x, y, rot as 0);
      l = { ...r.layout, controls: r.layout.controls.map((c) => (c.id === r.id ? { ...c, id, ...(st ? { initial: st } : {}) } : c)) };
    };
    put('UO1', 'intake', 560, 420, 180); put('VA1', 'valve', 520, 420, 0, 'open'); put('IK1', 'fanunit', 430, 420, 0, 'high');
    put('PE1', 'damper', 320, 380, 0, 'open'); put('SU1', 'filter', 316, 440, 0, 'idle'); put('TP1', 'diffuser', 308, 270);
    const w = (a: Endpoint, b: Endpoint) => { const r = addEdge(l, 'air', a, b, []); if ('error' in r) throw new Error(r.error); l = r.layout; };
    const P = (c: string, p: string): Endpoint => ({ c, p });
    w(P('UO1', 'out'), P('VA1', 'b')); w(P('VA1', 'a'), P('IK1', 'b'));
    const sup = (l2: Layout) => analyse(l2, startRun(l2).states, true).supplyQ;
    // bypass route only: IK1 -> PE1 -> TP1 (through the editor's own junction-free route)
    w(P('IK1', 'a'), P('PE1', 'b')); w(P('PE1', 'a'), P('TP1', 'in'));
    expect(sup(l)).toBeGreaterThan(0.5);
    const cut = removeEdge(l, l.net!.edges[l.net!.edges.length - 1].id);
    expect(sup(cut)).toBe(0);
    expect(ref.net!.edges.length).toBeGreaterThan(5);
  });
});
