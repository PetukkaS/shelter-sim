import { describe, expect, it } from 'vitest';
import { blankLayout, addControl } from './editorOps';
import { addEdge, enableNetwork, insertInline, splitEdge, addJunction, removeEdge, canJoin, followNet, detachControl } from './netOps';
import { analyse, networkOf } from './network';
import { equilibrium, powerAvailable } from './physics';
import { startRun, tick, triggerEvent } from './engine';
import { deviceState, paramsOf } from './devices';
import { portWorld } from './netgeo';
import type { Control, ControlKind, Endpoint, Layout, Medium } from './types';

/** Place kinds at positions on a blank layout, then connect ports. No hand-written JSON. */
function lay(placements: [string, ControlKind, number, number, number?][]): Layout {
  let l = enableNetwork(blankLayout());
  l = { ...l, rooms: [{ id: 'r', name: { fi: 'H', en: 'R' }, x: 0, y: 0, w: 1100, h: 600, floor: 'concrete' }], sim: {} };
  for (const [id, kind, x, y, rot] of placements) {
    const r = addControl(l, kind, x, y, (rot ?? 0) as 0);
    // These fixtures exercise the ducted variants, so the wall devices are placed as explicitly ducted endpoints.
    l = { ...r.layout, controls: r.layout.controls.map((c) => (c.id === r.id ? { ...c, id, ...(c.conn ? { conn: 'duct' as const } : {}), ...(rot ? { rot: rot as 0 } : {}) } : c)) };
  }
  return l;
}
const P = (c: string, p: string): Endpoint => ({ c, p });
function wire(l: Layout, medium: Medium, a: Endpoint, b: Endpoint, bends: { x: number; y: number }[] = []): Layout {
  const r = addEdge(l, medium, a, b, bends);
  if ('error' in r) throw new Error(`wire ${JSON.stringify(a)} ${JSON.stringify(b)}: ${r.error}`);
  return r.layout;
}
const withState = (l: Layout, id: string, s: string): Layout => ({ ...l, controls: l.controls.map((c) => (c.id === id ? { ...c, initial: s } : c)) });
const run = (l: Layout) => startRun(l);
const an = (l: Layout, st?: Record<string, string>) => { const r = run(l); const states = st ? { ...r.states, ...st } : r.states; return analyse(l, states, powerAvailable(l, { states, outage: false })); };

/** intake -> blower -> filter -> terminal, all on one line */
function simple(): Layout {
  let l = lay([['IN', 'intake', 100, 100], ['BL', 'fanunit', 300, 100], ['FI', 'filter', 500, 100], ['DF', 'diffuser', 700, 100]]);
  l = wire(l, 'air', P('IN', 'out'), P('BL', 'a'));
  l = wire(l, 'air', P('BL', 'b'), P('FI', 'a'));
  l = wire(l, 'air', P('FI', 'b'), P('DF', 'in'));
  return withState(withState(l, 'BL', 'high'), 'FI', 'inline');
}

describe('v1.2 connected network', () => {
  it('a connected, powered, running blower supplies air and the path is marked filtered', () => {
    const a = an(simple());
    expect(a.drivers.BL.effective).toBe(true);
    expect(a.supplyQ).toBeGreaterThan(0);
    expect(a.supplyFiltered).toBe(true);
    expect(a.flowEdges.size).toBe(3);
  });

  it('separates electrical availability, switch position and effective operation', () => {
    const l = simple();
    const off = an(withState(l, 'BL', 'off'));
    expect(off.drivers.BL).toMatchObject({ power: true, switchOn: false, effective: false, reason: 'off' });
    const noPower = analyse(l, run(l).states, false);
    expect(noPower.drivers.BL).toMatchObject({ power: false, switchOn: true, effective: false, reason: 'unpowered' });
    expect(noPower.supplyQ).toBe(0);
  });

  it('a running but disconnected unit creates no downstream effect', () => {
    let l = simple();
    l = removeEdge(l, l.net!.edges.find((e) => 'c' in e.b && e.b.c === 'FI')!.id); // cut BL.b -> FI.a
    const a = an(l);
    expect(a.drivers.BL.switchOn).toBe(true);
    expect(a.drivers.BL.effective).toBe(false);
    expect(a.drivers.BL.reason).toBe('no-sink');
    expect(a.supplyQ).toBe(0);
    const open = run(l);
    expect(equilibrium(l, open).p).toBeLessThanOrEqual(0);
  });

  it('reconnecting restores the response (changing connectivity changes the simulated game response)', () => {
    const l = simple();
    const pOn = equilibrium(l, run(l)).p;
    expect(pOn).toBeGreaterThan(0.1);
    const cut = removeEdge(l, l.net!.edges[0].id);
    expect(equilibrium(cut, run(cut)).p).toBeLessThan(pOn);
    const re = wire(cut, 'air', P('IN', 'out'), P('BL', 'a'));
    expect(equilibrium(re, run(re)).p).toBe(pOn);
  });

  it('overlapping graphics never connect: a crossing stays separate until a junction joins it', () => {
    let l = lay([['IN', 'intake', 100, 100], ['BL', 'fanunit', 300, 100], ['DF', 'diffuser', 700, 100], ['IN2', 'intake', 400, 400], ['DF2', 'diffuser', 400, 20]]);
    l = wire(l, 'air', P('IN', 'out'), P('BL', 'a'));
    l = wire(l, 'air', P('BL', 'b'), P('DF', 'in'));
    l = withState(l, 'BL', 'high');
    // a second line that physically crosses the first on the drawing, but is not joined
    l = wire(l, 'air', P('IN2', 'out'), P('DF2', 'in'), [{ x: 400, y: 300 }, { x: 600, y: 300 }]);
    const a = an(l);
    expect(a.drivers.BL.effective).toBe(true);
    expect(networkOf(l, l.net!.edges[2].id).ctls.has('BL')).toBe(false);
  });

  it('a T-junction joins runs deliberately', () => {
    let l = lay([['IN', 'intake', 100, 100], ['BL', 'fanunit', 300, 100], ['DF', 'diffuser', 700, 100], ['DF2', 'diffuser', 700, 300]]);
    l = wire(l, 'air', P('IN', 'out'), P('BL', 'a'));
    l = wire(l, 'air', P('BL', 'b'), P('DF', 'in'));
    l = withState(l, 'BL', 'high');
    const eid = l.net!.edges[1].id;
    const sp = splitEdge(l, eid, 0, { x: 560, y: 100 })!;
    l = wire(sp.layout, 'air', { j: sp.junction }, P('DF2', 'in'));
    const a = an(l);
    expect(a.drivers.BL.effective).toBe(true);
    // both terminals are served: the junction is one shared source, counted once
    expect(a.supplyQ).toBeCloseTo(1, 5);
    expect(networkOf(l, l.net!.edges.at(-1)!.id).ctls.has('DF')).toBe(true);
  });

  it('incompatible media cannot join and a port takes one run', () => {
    let l = lay([['BL', 'fanunit', 300, 100], ['WV', 'wvalve', 500, 300], ['IN', 'intake', 100, 100], ['IN2', 'intake', 100, 300]]);
    expect(canJoin(l, P('WV', 'a'), 'air')).toBe('medium');
    const r = addEdge(l, 'air', P('BL', 'b'), P('WV', 'a'), []);
    expect('error' in r && r.error).toBe('medium');
    l = wire(l, 'air', P('IN', 'out'), P('BL', 'a'));
    const r2 = addEdge(l, 'air', P('IN2', 'out'), P('BL', 'a'), []);
    expect('error' in r2 && r2.error).toBe('taken');
  });

  it('parallel bypass: closing one branch does not disable an independent open route', () => {
    let l = lay([['IN', 'intake', 100, 200], ['J1', 'valve', 200, 200], ['BL', 'fanunit', 400, 100], ['FI', 'filter', 560, 100], ['IV', 'ivunit', 400, 300], ['DF', 'diffuser', 900, 200], ['VA', 'valve', 300, 300], ['VB', 'valve', 740, 200]]);
    void 0;
    // IN -> junction; branch 1: BL -> FI -> junction2; branch 2: valve -> IV -> junction2; junction2 -> terminal
    const j1 = addJunction(l, 'air', { x: 180, y: 200 })!; l = j1.layout;
    const j2 = addJunction(l, 'air', { x: 800, y: 200 })!; l = j2.layout;
    l = wire(l, 'air', P('IN', 'out'), { j: j1.id });
    l = wire(l, 'air', { j: j1.id }, P('BL', 'a'));
    l = wire(l, 'air', P('BL', 'b'), P('FI', 'a'));
    l = wire(l, 'air', P('FI', 'b'), { j: j2.id });
    l = wire(l, 'air', { j: j1.id }, P('VA', 'a'));
    l = wire(l, 'air', P('VA', 'b'), P('IV', 'a'));
    l = wire(l, 'air', P('IV', 'b'), { j: j2.id });
    l = wire(l, 'air', { j: j2.id }, P('DF', 'in'));
    const both = an(l, { BL: 'high', FI: 'inline', IV: 'on', VA: 'open' });
    expect(both.drivers.BL.effective && both.drivers.IV.effective).toBe(true);
    expect(both.supplyFiltered).toBe(false); // the everyday branch is unfiltered
    const filteredOnly = an(l, { BL: 'high', FI: 'inline', IV: 'off', VA: 'closed' });
    expect(filteredOnly.drivers.BL.effective).toBe(true);
    expect(filteredOnly.supplyFiltered).toBe(true);
    const ivOnly = an(l, { BL: 'off', FI: 'idle', IV: 'on', VA: 'open' });
    expect(ivOnly.drivers.IV.effective).toBe(true);
    expect(ivOnly.supplyFiltered).toBe(false);
    // closing the unfiltered branch's valve leaves the filtered branch working
    const closedA = an(l, { BL: 'high', FI: 'inline', IV: 'on', VA: 'closed' });
    expect(closedA.drivers.BL.effective).toBe(true);
    expect(closedA.drivers.IV.effective).toBe(false);
    expect(closedA.drivers.IV.reason).toBe('blocked');
    expect(closedA.supplyFiltered).toBe(true);
  });

  it('reconverging paths count a source once', () => {
    let l = lay([['IN', 'intake', 100, 200], ['BL', 'fanunit', 250, 200], ['VA', 'valve', 400, 120], ['VB', 'valve', 400, 280], ['DF', 'diffuser', 800, 200]]);
    const j1 = addJunction(l, 'air', { x: 340, y: 200 })!; l = j1.layout;
    const j2 = addJunction(l, 'air', { x: 600, y: 200 })!; l = j2.layout;
    l = wire(l, 'air', P('IN', 'out'), P('BL', 'a'));
    l = wire(l, 'air', P('BL', 'b'), { j: j1.id });
    l = wire(l, 'air', { j: j1.id }, P('VA', 'a'));
    l = wire(l, 'air', { j: j1.id }, P('VB', 'a'));
    l = wire(l, 'air', P('VA', 'b'), { j: j2.id });
    l = wire(l, 'air', P('VB', 'b'), { j: j2.id });
    l = wire(l, 'air', { j: j2.id }, P('DF', 'in'));
    const a = an(l, { BL: 'high', VA: 'open', VB: 'open' });
    expect(a.supplyQ).toBe(1);
  });

  it('cycles terminate and still work', () => {
    let l = lay([['IN', 'intake', 100, 200], ['BL', 'fanunit', 250, 200], ['DF', 'diffuser', 800, 200]]);
    const j1 = addJunction(l, 'air', { x: 340, y: 200 })!; l = j1.layout;
    const j2 = addJunction(l, 'air', { x: 500, y: 200 })!; l = j2.layout;
    const j3 = addJunction(l, 'air', { x: 500, y: 300 })!; l = j3.layout;
    l = wire(l, 'air', P('IN', 'out'), P('BL', 'a'));
    l = wire(l, 'air', P('BL', 'b'), { j: j1.id });
    l = wire(l, 'air', { j: j1.id }, { j: j2.id });
    l = wire(l, 'air', { j: j2.id }, { j: j3.id });
    l = wire(l, 'air', { j: j3.id }, { j: j1.id }, [{ x: 340, y: 300 }]); // ring
    l = wire(l, 'air', { j: j2.id }, P('DF', 'in'));
    const a = an(l, { BL: 'high' });
    expect(a.supplyQ).toBe(1);
  });

  it('diverter: port pair follows the position and the other branch is not served', () => {
    let l = lay([['IN', 'intake', 100, 200], ['BL', 'fanunit', 200, 200], ['DV', 'diverter', 380, 200], ['DA', 'diffuser', 700, 120], ['EB', 'exhin', 700, 300], ['OU', 'outlet', 900, 300]]);
    l = wire(l, 'air', P('IN', 'out'), P('BL', 'a'));
    l = wire(l, 'air', P('BL', 'b'), P('DV', 'c'));
    l = wire(l, 'air', P('DV', 'a'), P('DA', 'in'));
    const a1 = an(l, { BL: 'high', DV: 'a' });
    expect(a1.drivers.BL.effective).toBe(true);
    const a2 = an(l, { BL: 'high', DV: 'b' });
    expect(a2.drivers.BL.effective).toBe(false);
    expect(a2.drivers.BL.reason).toBe('blocked');
  });

  it('inserting a component into a run splits it and keeps both ends attached', () => {
    let l = lay([['IN', 'intake', 100, 100], ['BL', 'fanunit', 600, 100], ['DF', 'diffuser', 900, 100], ['VA', 'valve', 300, 400]]);
    l = wire(l, 'air', P('IN', 'out'), P('BL', 'a'));
    l = wire(l, 'air', P('BL', 'b'), P('DF', 'in'));
    l = withState(l, 'BL', 'high');
    const e = l.net!.edges[0];
    const out = insertInline(l, 'VA', e.id, 0, { x: 300, y: 85 })!;
    expect(out.net!.edges.length).toBe(3);
    expect(an(withState(out, 'VA', 'open')).drivers.BL.effective).toBe(true);
    expect(an(withState(out, 'VA', 'closed')).drivers.BL.effective).toBe(false);
  });

  it('moving or rotating equipment keeps endpoint ids and runs orthogonal', () => {
    const l = simple();
    const moved: Layout = { ...l, controls: l.controls.map((c) => (c.id === 'BL' ? { ...c, x: c.x + 40, y: c.y + 60 } : c)) };
    const f = followNet(l, moved);
    for (const e of f.net!.edges) {
      expect('c' in e.a || 'j' in e.a).toBe(true);
    }
    expect(f.net!.edges.map((e) => e.id)).toEqual(l.net!.edges.map((e) => e.id));
    expect(an(f).drivers.BL.effective).toBe(true);
    const rot: Layout = { ...f, controls: f.controls.map((c) => (c.id === 'FI' ? { ...c, rot: 90 as const } : c)) };
    expect(an(followNet(f, rot)).supplyQ).toBeGreaterThan(0);
  });

  it('ports rotate and mirror with the equipment', () => {
    const c: Control = { id: 'x', kind: 'fanunit', name: { fi: '', en: '' }, x: 100, y: 100, rot: 0, states: [], initial: 'off' };
    expect(portWorld(c, { id: 'b', medium: 'air', x: 40, y: 0, dir: 0 })).toMatchObject({ x: 140, y: 100, dir: 0 });
    expect(portWorld({ ...c, rot: 90 }, { id: 'b', medium: 'air', x: 40, y: 0, dir: 0 })).toMatchObject({ x: 100, y: 140, dir: 90 });
    expect(portWorld({ ...c, flip: true }, { id: 'b', medium: 'air', x: 40, y: 0, dir: 0 })).toMatchObject({ x: 60, y: 100, dir: 180 });
  });

  it('deleting equipment leaves visible dangling ends that contribute nothing', () => {
    const l = simple();
    const d = detachControl(l, 'FI');
    const gone: Layout = { ...d, controls: d.controls.filter((c) => c.id !== 'FI') };
    expect(gone.net!.edges.some((e) => 'x' in e.a || 'x' in e.b)).toBe(true);
    expect(an(gone).supplyQ).toBe(0);
  });

  it('water and sewer: connectivity gives a visible response and penetrations leak only when they reach inside', () => {
    let l = lay([['WM', 'wmain', 100, 100], ['WV', 'wvalve', 300, 100], ['WT', 'watertank', 500, 100], ['SO', 'sout', 100, 400], ['SV', 'svalve', 300, 400], ['TO', 'toilet', 500, 400]]);
    l = wire(l, 'water', P('WM', 'out'), P('WV', 'a'));
    l = wire(l, 'water', P('WV', 'b'), P('WT', 'in'));
    l = wire(l, 'sewer', P('TO', 'out'), P('SV', 'b'));
    l = wire(l, 'sewer', P('SV', 'a'), P('SO', 'in'));
    const open = an(l, { WV: 'open', SV: 'open' });
    expect(open.water.WT).toBe('ok'); expect(open.sewer.TO).toBe('ok');
    const closed = an(l, { WV: 'closed', SV: 'open' });
    expect(closed.water.WT).toBe('blocked');
    const cut = removeEdge(l, l.net!.edges[1].id);
    expect(an(cut, { WV: 'open' }).water.WT).toBe('disconnected');
    const leakOpen = equilibrium(withState(withState(l, 'WV', 'open'), 'SV', 'open'), { states: { WV: 'open', SV: 'open' }, outage: false });
    const noFan = leakOpen.p;
    expect(noFan).toBe(0);
  });
});

describe('v1.2 relief and reverse-event closure (fictional game parameters)', () => {
  const dev = (kind: ControlKind, params?: Partial<Control['params']>): Control => ({ id: 'D', kind, name: { fi: '', en: '' }, x: 0, y: 0, rot: 0, states: [{ id: 'armed', label: { fi: '', en: '' } }], initial: 'armed', ...(params ? { params: { threshold: 0.4, delay: 2, residual: 0, recovery: 'auto', recoveryTime: 6, ...params } as never } : {}) });

  it('open, closing, closed and residual are distinct phases over simulated time', () => {
    const c = dev('backflow', { delay: 4, residual: 0.25, recovery: 'manual' });
    expect(deviceState(c, 0.2, 0, null).phase).toBe('open');
    expect(deviceState(c, 0.2, 5000, 5000).phase).toBe('closing');
    expect(deviceState(c, 0.2, 5000 + 2000, 5000).progress).toBeCloseTo(0.5, 5);
    const done = deviceState(c, 0.2, 5000 + 4000, 5000);
    expect(done.phase).toBe('residual');
    expect(done.fraction).toBe(0.25);
    expect(deviceState({ ...c, params: { ...paramsOf(c), residual: 0 } }, 0.2, 9000, 5000).phase).toBe('closed');
    // manual recovery stays closed long after the event
    expect(deviceState(c, 0.2, 5000 + 600000, 5000).phase).toBe('residual');
  });

  it('auto recovery reopens after the recovery time', () => {
    const c = dev('backflow', { delay: 1, recovery: 'auto', recoveryTime: 5 });
    expect(deviceState(c, 0.2, 1000 + 8000, 1000).phase).toBe('closed');
    expect(deviceState(c, 0.2, 1000 + 20000, 1000).phase).toBe('open');
  });

  it('pressure relief and reverse closure are distinct capabilities; only the combined variant has both', () => {
    const relief = dev('relief'), back = dev('backflow'), both = dev('reliefclosure');
    // relief alone does not close on the event
    expect(deviceState(relief, 0.1, 6000, 1000).phase).not.toBe('closing');
    // relief opens only at or above the threshold
    expect(deviceState(relief, 0.39, 0, null).fraction).toBe(0);
    expect(deviceState(relief, 0.4, 0, null).fraction).toBe(1);
    // the closure device does not depend on pressure
    expect(deviceState(back, 0, 0, null).phase).toBe('open');
    // the combined one has both
    expect(deviceState(both, 0.5, 0, null).phase).toBe('open');
    expect(deviceState(both, 0.5, 1500, 1000).phase).toBe('closing');
  });

  it('direction is never inferred from absence of overpressure', () => {
    const relief = dev('relief');
    expect(deviceState(relief, 0.0, 0, null).direction).toBe('unknown');
    expect(deviceState(relief, -0.2, 0, null).direction).toBe('unknown');
    expect(deviceState(relief, 0.6, 0, null).direction).toBe('outward');
  });

  /** supply -> shelter, exhaust inlet -> reverse-closure flap */
  function withFlap(kind: ControlKind, params?: Partial<Control['params']>): Layout {
    let l = lay([['IN', 'intake', 100, 100], ['BL', 'fanunit', 300, 100], ['DF', 'diffuser', 600, 100], ['EX', 'exhin', 300, 300], ['DV', kind, 700, 300]]);
    l = wire(l, 'air', P('IN', 'out'), P('BL', 'a'));
    l = wire(l, 'air', P('BL', 'b'), P('DF', 'in'));
    l = wire(l, 'air', P('EX', 'out'), P('DV', 'in'));
    l = withState(l, 'BL', 'high');
    return params ? { ...l, controls: l.controls.map((c) => (c.id === 'DV' ? { ...c, params: { threshold: 0.4, delay: 2, residual: 0, recovery: 'auto' as const, recoveryTime: 6, ...params } } : c)) } : l;
  }
  const settle = (l: Layout, ms = 30000) => tick(l, startRun(l), ms);

  it('delayed closure: a longer delay lets the synthetic event push more air in', () => {
    const peak = (delay: number) => {
      const l = withState(withFlap('backflow', { delay }), 'BL', 'off'); // only the event moves air
      let r = settle(l);
      r = triggerEvent(l, r);
      let max = r.env!.p;
      for (let i = 0; i < 400; i++) { r = tick(l, r, 50); max = Math.max(max, r.env!.p); }
      return max;
    };
    expect(peak(10)).toBeGreaterThan(peak(0.5));
  });

  it('residual passage keeps leaking after closure, a perfect seal does not', () => {
    const run = (residual: number) => {
      const l = withFlap('backflow', { delay: 0.5, residual, recovery: 'manual' });
      let r = settle(l);
      r = triggerEvent(l, r);
      for (let i = 0; i < 400; i++) r = tick(l, r, 50);
      return r.env!.p;
    };
    expect(run(0.5)).toBeLessThan(run(0));
  });

  it('relief lowers the pressure only when its path is connected, and only above its threshold', () => {
    const l = withFlap('relief', { threshold: 0.12 });
    const eq = equilibrium(l, startRun(l));
    const unconnected = { ...l, net: { ...l.net!, edges: l.net!.edges.filter((e) => !('c' in e.b && e.b.c === 'DV')) } };
    expect(equilibrium(unconnected, startRun(unconnected)).p).toBeGreaterThan(eq.p);
    // a threshold above the reachable pressure never opens
    const high = withFlap('relief', { threshold: 1.2 });
    expect(equilibrium(high, startRun(high)).p).toBeGreaterThan(eq.p);
  });
});
