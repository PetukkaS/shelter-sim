import { describe, expect, it } from 'vitest';
import { blankLayout, addControl } from './editorOps';
import { addEdge, enableNetwork } from './netOps';
import { airflows, localAir } from './atmosphere';
import { equilibrium } from './physics';
import { startRun, tick, triggerEvent } from './engine';
import { mount, orphans, syncAnchors } from './walls';
import { roomReadings } from './atmosphere';
import { OUT, observeWall, passOf, wallInfo } from './wallconn';
import { validateLayout } from './validate';
import { exportJson, importJson } from './io';
import type { Control, ControlKind, Endpoint, Layout } from './types';

const P = (c: string, p: string): Endpoint => ({ c, p });
function put(l: Layout, id: string, kind: ControlKind, x: number, y: number, patch: Partial<Control> = {}): Layout {
  const r = addControl(l, kind, x, y, 0);
  return { ...r.layout, controls: r.layout.controls.map((c) => (c.id === r.id ? { ...c, id, ...patch } : c)) };
}
function wire(l: Layout, a: Endpoint, b: Endpoint): Layout {
  const r = addEdge(l, 'air', a, b, []);
  if ('error' in r) throw new Error(r.error);
  return r.layout;
}
/** Two rooms side by side, a blower feeding a terminal in room A. No wall device yet. */
function base(): Layout {
  let l = enableNetwork(blankLayout());
  l = { ...l, rooms: [
    { id: 'A', name: { fi: 'A', en: 'A' }, x: 100, y: 100, w: 300, h: 200, floor: 'concrete' },
    { id: 'B', name: { fi: 'B', en: 'B' }, x: 400, y: 100, w: 200, h: 200, floor: 'concrete' },
  ], sim: {} };
  l = put(l, 'IN', 'intake', 150, 150); l = put(l, 'BL', 'fanunit', 250, 150, { initial: 'high' }); l = put(l, 'DF', 'diffuser', 350, 150);
  l = wire(l, P('IN', 'out'), P('BL', 'a')); l = wire(l, P('BL', 'b'), P('DF', 'in'));
  return l;
}
const wallDev = (l: Layout, id: string, kind: ControlKind, anchor: NonNullable<Control['anchor']>, patch: Partial<Control> = {}): Layout =>
  mount(put(l, id, kind, 0, 0, patch), id, anchor);
const WEST = { ref: 'A', edge: 'w' as const, at: 100, side: 1 as const };   // outside | A
const SHARED = { ref: 'A', edge: 'e' as const, at: 100, side: -1 as const }; // A | B
const lowSupply = (l: Layout): Layout => ({ ...l, controls: l.controls.map((c) => (c.id === 'BL' ? { ...c, initial: 'low' } : c)) });
const p = (l: Layout) => equilibrium(l, startRun(l)).p;

describe('v1.3 standalone wall devices', () => {
  it('a wall vent works with zero ducts: open lowers the pressure, closed does not', () => {
    const l0 = base();
    const open = wallDev(l0, 'WV', 'wallvent', WEST, { initial: 'open' });
    const closed = wallDev(l0, 'WV', 'wallvent', WEST, { initial: 'closed' });
    expect(open.net!.edges.some((e) => 'c' in e.a && e.a.c === 'WV')).toBe(false);
    expect(p(open)).toBeLessThan(p(l0));
    expect(p(closed)).toBe(p(l0));
    expect(validateLayout(open).filter((i) => i.target === 'WV')).toEqual([]);
  });

  it('resolves the two spaces from geometry and does not assume the outside', () => {
    const ext = wallDev(base(), 'WV', 'wallvent', WEST);
    const i = wallInfo(ext, ext.controls.find((c) => c.id === 'WV')!);
    expect([i.sides.front, i.sides.back]).toEqual(['A', OUT]);
    expect(i.exterior).toBe(true);
    const inn = wallDev(base(), 'WV', 'wallvent', SHARED, { initial: 'open' });
    const j = wallInfo(inn, inn.controls.find((c) => c.id === 'WV')!);
    expect(new Set([j.sides.front, j.sides.back])).toEqual(new Set(['A', 'B']));
    expect(j.internal).toBe(true);
  });

  it('an internal connection invents no exterior flow', () => {
    const l0 = base();
    const inn = wallDev(l0, 'WV', 'wallvent', SHARED, { initial: 'open' });
    expect(airflows(inn, startRun(inn)).filter((f) => f.from === 'out' || f.to === 'out').map((f) => f.id)).toEqual(airflows(l0, startRun(l0)).filter((f) => f.from === 'out' || f.to === 'out').map((f) => f.id));
    const c = inn.controls.find((x) => x.id === 'WV')!;
    expect(observeWall(inn, c, { ...startRun(inn), simMs: 0 }).flow).toBe('internal');
    // Rooms have their own pressure since v1.7: an internal device works, so it gets no warning.
    expect(validateLayout(inn).filter((i) => i.target === 'WV')).toEqual([]);
  });

  it('a pressure relief opens only above its threshold and needs no duct', () => {
    const l0 = lowSupply(base());
    const r = wallDev(l0, 'RV', 'relief', WEST, { params: { threshold: 0.2, delay: 2, residual: 0, recovery: 'auto', recoveryTime: 6 } });
    expect(p(l0)).toBeGreaterThan(0.2);
    expect(p(r)).toBeLessThanOrEqual(0.2 + 1e-9);
    expect(p(r)).toBeGreaterThan(0.1);
  });

  it('keeps setting, automatic position and observed flow apart; a closed vent shows none', () => {
    const open = wallDev(base(), 'WV', 'wallvent', WEST, { initial: 'open' });
    const c = open.controls.find((x) => x.id === 'WV')!;
    const run = startRun(open);
    const o = observeWall(open, c, { ...run, local: localAir(open, run, 'WV') });
    expect(o.setting).toBe('open'); expect(o.auto).toBeNull(); expect(o.flow).toBe('out');
    const cl = wallDev(base(), 'WV', 'wallvent', WEST, { initial: 'closed' });
    expect(observeWall(cl, cl.controls.find((x) => x.id === 'WV')!, startRun(cl)).flow).toBe('none');
  });

  it('never implies reverse flow from a lack of overpressure, and blocks a reverse direction', () => {
    const l0 = wallDev({ ...base(), controls: base().controls.map((c) => (c.id === 'BL' ? { ...c, initial: 'off' } : c)) }, 'WV', 'wallvent', WEST, { initial: 'open' });
    const run = startRun(l0);
    expect(run.env!.p).toBe(0);
    expect(observeWall(l0, l0.controls.find((x) => x.id === 'WV')!, run).flow).toBe('none');
    // a non-return device with underpressure: the reverse direction is blocked, not 'in'
    const rel = wallDev(base(), 'RV', 'backflow', WEST);
    const c = rel.controls.find((x) => x.id === 'RV')!;
    const under = { ...startRun(rel), env: { p: -0.2, T: 10 } };
    expect(observeWall(rel, c, under).flow).toBe('blocked');
    // inward-only vent with overpressure: blocked
    const inOnly = wallDev(base(), 'WV', 'wallvent', WEST, { initial: 'open', flow: 'in' });
    expect(observeWall(inOnly, inOnly.controls.find((x) => x.id === 'WV')!, startRun(inOnly)).flow).toBe('blocked');
  });

  it('the synthetic event admits inward flow only through a device that allows it', () => {
    const both = wallDev(base(), 'WV', 'wallvent', WEST, { initial: 'open' });
    const r = triggerEvent(both, tick(both, startRun(both), 1000));
    expect(observeWall(both, both.controls.find((x) => x.id === 'WV')!, r).flow).toBe('in');
    const out = wallDev(base(), 'WV', 'wallvent', WEST, { initial: 'open', flow: 'out' });
    const r2 = triggerEvent(out, tick(out, startRun(out), 1000));
    expect(observeWall(out, out.controls.find((x) => x.id === 'WV')!, r2).flow).not.toBe('in');
  });

  it('mirrored placement swaps front and back, keeps it exterior and flips the drawn direction', () => {
    const a = wallDev(base(), 'WV', 'wallvent', WEST, { flow: 'out' });
    const b = wallDev(base(), 'WV', 'wallvent', { ...WEST, side: -1 }, { flow: 'out' });
    const ia = wallInfo(a, a.controls[a.controls.length - 1]), ib = wallInfo(b, b.controls[b.controls.length - 1]);
    expect(ia.exterior && ib.exterior).toBe(true);
    expect([ib.sides.front, ib.sides.back]).toEqual([OUT, 'A']);
    expect(passOf(a, a.controls[a.controls.length - 1])).toBe('f2b');
    expect(passOf(b, b.controls[b.controls.length - 1])).toBe('b2f');
    expect(p(a)).toBe(p(b));
  });

  it('follows a moved wall and is marked unresolved when the wall is deleted', () => {
    let l = wallDev(base(), 'WV', 'wallvent', WEST, { initial: 'open' });
    const moved = syncAnchors({ ...l, rooms: l.rooms.map((r) => (r.id === 'A' ? { ...r, x: 140, w: 260 } : r)) });
    const c = moved.controls.find((x) => x.id === 'WV')!;
    expect(c.x).toBe(140);
    expect(wallInfo(moved, c).exterior).toBe(true);
    const gone = { ...l, rooms: l.rooms.filter((r) => r.id !== 'A') };
    expect(orphans(gone)).toContain('WV');
    const info = wallInfo(gone, gone.controls.find((x) => x.id === 'WV')!);
    expect(info.counted).toBe(false);
    l = gone;
    expect(p(l)).toBeGreaterThanOrEqual(0);
  });

  it('ambiguous sides are not counted until corrected; each opening counts once', () => {
    const l0 = base();
    const overlap = { ...l0, rooms: [...l0.rooms, { id: 'C', name: { fi: 'C', en: 'C' }, x: 100, y: 100, w: 150, h: 200, floor: 'concrete' as const }] };
    const amb = wallDev(overlap, 'WV', 'wallvent', WEST, { initial: 'open' });
    const c = amb.controls.find((x) => x.id === 'WV')!;
    expect(wallInfo(amb, c).problem).toBe('ambiguous');
    expect(p(amb)).toBe(p(overlap));
    const fixed = { ...amb, controls: amb.controls.map((x) => (x.id === 'WV' ? { ...x, sides: { front: 'A' } } : x)) };
    expect(wallInfo(fixed, fixed.controls.find((x) => x.id === 'WV')!).counted).toBe(true);
    const inA = (x: Layout) => roomReadings(x, startRun(x)).find((r) => r.id === 'A')!.pressurePa;
    const once = inA(fixed);
    const twice = inA(wallDev(fixed, 'WV2', 'wallvent', { ...WEST, at: 160 }, { initial: 'open', sides: { front: 'A' } }));
    expect(twice).toBeLessThan(once); // a second physical opening is a second opening
  });

  it('legacy ducted variants stay ducted; an unducted, anchored one becomes a wall opening', () => {
    const l0 = base();
    const ducted = wallDev(l0, 'RV', 'relief', WEST, { conn: 'duct' });
    const exp = JSON.parse(exportJson(ducted)); exp.version = 5; exp.layout.schema = 5;
    exp.layout.controls = exp.layout.controls.map((c: Control) => { if (c.id !== 'RV') return c; const { conn: _c, ...r } = c; void _c; return r; });
    const r1 = importJson(JSON.stringify(exp));
    expect(r1.ok && r1.layout.schema).toBe(10);
    // no edge touches RV.in, it is anchored: now a standalone wall opening
    expect(r1.ok && r1.layout.controls.find((c) => c.id === 'RV')!.conn).toBe('wall');
    // a device that has a duct on its port stays an explicitly ducted legacy variant
    const d = wire(put(wallDev(l0, 'RV2', 'relief', { ...WEST, at: 170 }, { conn: 'duct' }), 'EX', 'exhin', 200, 250), P('EX', 'out'), P('RV2', 'in'));
    const e2 = JSON.parse(exportJson(d)); e2.version = 5; e2.layout.schema = 5;
    e2.layout.controls = e2.layout.controls.map((c: Control) => { const { conn: _c, ...r } = c; void _c; return r; });
    const r2 = importJson(JSON.stringify(e2));
    expect(r2.ok && r2.layout.controls.find((c) => c.id === 'RV2')!.conn).toBe('duct');
  });

  it('round-trips conn, sides and flow through JSON export and import', () => {
    const l = wallDev(base(), 'WV', 'wallvent', WEST, { initial: 'open', flow: 'out', sides: { front: 'A', back: 'out' } });
    const r = importJson(exportJson(l));
    expect(r.ok).toBe(true);
    if (r.ok) { const c = r.layout.controls.find((x) => x.id === 'WV')!; expect(c.conn).toBe('wall'); expect(c.flow).toBe('out'); expect(c.sides).toEqual({ front: 'A', back: 'out' }); }
  });
});

describe('v1.3 M4 plumbing and sanitation', () => {
  const plumb = (trap: 'intact' | 'ineffective' | 'unknown' | undefined, drainOpen = true, water = true) => {
    let l = enableNetwork(blankLayout());
    const add = (k: ControlKind, x: number, y: number) => { const r = addControl(l, k, x, y); l = r.layout; return r.id; };
    const wm = add('wmain', 40, 40), sk = add('sink', 200, 120), so = add('sout', 40, 300), so2 = add('sout', 40, 360), fd = add('floordrain', 300, 260);
    const ep = (c: string, p: string): Endpoint => ({ c, p });
    const join = (m: 'water' | 'sewer', a: Endpoint, b: Endpoint) => { const r = addEdge(l, m, a, b, []); if ('layout' in r) l = r.layout; else throw new Error(String(r.error)); };
    if (water) join('water', ep(wm, 'out'), ep(sk, 'w'));
    if (drainOpen) { join('sewer', ep(sk, 'd'), ep(so, 'in')); join('sewer', ep(fd, 'd'), ep(so2, 'in')); }
    if (trap) l = { ...l, controls: l.controls.map((c) => (c.id === fd || c.id === sk ? { ...c, trap } : c)) };
    return { l, sk, fd };
  };
  const leak = (l: Layout) => { const run = startRun(l, null); return equilibrium(l, run); };
  it('sink and WC have separate water and drain ports; the dry toilet has none', async () => {
    const { CONTROL_KINDS } = await import('./kinds');
    expect(CONTROL_KINDS.sink.ports!.map((p) => p.medium).sort()).toEqual(['sewer', 'water']);
    expect(CONTROL_KINDS.wc.ports!.map((p) => p.medium).sort()).toEqual(['sewer', 'water']);
    expect(CONTROL_KINDS.drytoilet.ports).toBeUndefined();
  });
  it('an intact or unknown trap adds no air path, an ineffective trap with a continuous drain does', async () => {
    const { analyse } = await import('./network');
    const pen = (t?: 'intact' | 'ineffective' | 'unknown') => { const { l } = plumb(t); return analyse(l, startRun(l, null).states, true).penetrations.length; };
    expect(pen('intact')).toBe(0); expect(pen('unknown')).toBe(0); expect(pen(undefined)).toBe(0);
    expect(pen('ineffective')).toBeGreaterThan(0);
  });
  it('an ineffective trap without a drain route leaks nothing, and a water pipe alone never leaks air', async () => {
    const { analyse } = await import('./network');
    const a = plumb('ineffective', false); expect(analyse(a.l, startRun(a.l, null).states, true).penetrations.length).toBe(0);
    const b = plumb(undefined, false, true); expect(analyse(b.l, startRun(b.l, null).states, true).penetrations.length).toBe(0);
    expect(leak(plumb('ineffective').l).p).toBeDefined();
  });
  it('water and drain status are independent', async () => {
    const { analyse } = await import('./network');
    const { l, sk } = plumb('intact', true, false);
    const an = analyse(l, startRun(l, null).states, true);
    expect(an.water[sk]).not.toBe('ok'); expect(an.sewer[sk]).toBe('ok');
  });
  it('trap survives JSON round trip', () => {
    const { l, fd } = plumb('ineffective');
    const r = importJson(exportJson(l)); if (!r.ok) throw new Error(r.error);
    expect(r.layout.controls.find((c) => c.id === fd)!.trap).toBe('ineffective');
  });
});

describe('v1.3 M5 bundled shelters', () => {
  it('all bundled shelters validate without errors and carry schema 9', async () => {
    const { BUNDLED } = await import('../data') as { BUNDLED?: Layout[] };
    const list = BUNDLED ?? [];
    expect(list.length).toBeGreaterThanOrEqual(3);
    for (const l of list) { expect(l.schema).toBe(10); expect(validateLayout(l).filter((i) => i.sev === 'error')).toEqual([]); }
  });
  it('the basement wall vent has no duct and resolves to an exterior wall', async () => {
    const { apartment } = await import('../data/apartment');
    const wv = apartment.controls.find((c) => c.id === 'WV1')!;
    expect(apartment.net!.edges.some((e) => JSON.stringify(e).includes('"WV1"'))).toBe(false);
    expect(wallInfo(apartment, wv).exterior).toBe(true);
  });
  it('the school blower can be cranked with no power and still delivers air', async () => {
    const { school } = await import('../data/school');
    const { powerAvailable } = await import('./physics');
    const { analyse } = await import('./network');
    const run = startRun(school, null);
    const states = { ...run.states, IK1: 'crank', VA1: 'open', PE1: 'closed', SU1: 'inline', PE2: 'half', VG1: 'off', SK1: 'off' };
    const an = analyse(school, states, false);
    expect(powerAvailable(school, { ...run, states, outage: true })).toBe(false);
    expect(an.drivers.IK1.effective).toBe(true);
    expect(analyse(school, { ...states, IK1: 'high' }, false).drivers.IK1.effective).toBe(false);
  });
});

describe('v1.3 solver domain reduction', () => {
  it('gives the same verdict as full enumeration on the bundled shelters', async () => {
    const { BUNDLED } = await import('../data');
    const { satisfiable } = await import('./validate');
    for (const l of BUNDLED) for (const m of l.modes) {
      const p = { t: 'mode', m: m.id } as const;
      const full = satisfiable(l, p, 2_000_000, false);
      expect(satisfiable(l, p)).toBe(full);
    }
  });
  it('reduces the search without hiding an unsatisfiable goal', async () => {
    const { satisfiable } = await import('./validate');
    const l = blankLayout(); const a = addControl(l, 'fanunit', 100, 100);
    const lay = { ...a.layout, controls: a.layout.controls.map((c) => ({ ...c, states: [...c.states, { id: 'x1', label: { fi: 'x', en: 'x' } }, { id: 'x2', label: { fi: 'y', en: 'y' } }] })), modes: [{ id: 'm', name: { fi: 'm', en: 'm' }, requires: { [a.id]: 'nope' } }] };
    expect(satisfiable(lay, { t: 'mode', m: 'm' })).toBe('no');
    expect(satisfiable(lay, { t: 'mode', m: 'm' }, 1)).toBe('no');
  });
});
