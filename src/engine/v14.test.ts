import { describe, expect, it } from 'vitest';
import { reliefFixture } from '../data/fixtures';
import { apartment } from '../data/apartment';
import { school } from '../data/school';
import { hall } from '../data/hall';
import { CLOSABLE_STATES, closableKind, deviceState, isClosable, manualClosed, withClosable } from './devices';
import { equilibrium } from './physics';
import { play, startRun, setState, tick } from './engine';
import { mkdirSync, writeFileSync } from 'node:fs';
import { exportJson, importJson, roundTrips } from './io';
import { validateLayout } from './validate';
import { observeWall } from './wallconn';
import { referenceMatrix } from './lines';
import { accessibleName, isGenericName, labelFor, nameParts } from './names';
import type { Layout } from './types';

const FILTERED = [{ t: 'set', c: 'IK1', s: 'high' }, { t: 'set', c: 'PE1', s: 'closed' }, { t: 'set', c: 'SU1', s: 'inline' }, { t: 'set', c: 'PE2', s: 'half' }, { t: 'wait', ms: 40000 }] as const;
const settle = (l: Layout, extra: { c: string; s: string }[] = []) => play(l, startRun(l), [...extra.map((a) => ({ t: 'set' as const, ...a })), ...FILTERED.map((a) => ({ ...a }))]);

describe('v1.4 manual closure of relief devices', () => {
  const l = reliefFixture();
  it('offers Automaattinen and Suljettu on the closable variant only', () => {
    const rv1 = l.controls.find((c) => c.id === 'RV1')!, rv2 = l.controls.find((c) => c.id === 'RV2')!;
    expect(isClosable(rv1)).toBe(true);
    expect(rv1.states).toEqual(CLOSABLE_STATES);
    expect(rv1.initial).toBe('auto');
    expect(isClosable(rv2)).toBe(false);
    expect(rv2.states.map((s) => s.id)).toEqual(['armed']);
    expect(closableKind('wallvent')).toBe(false);
    expect(withClosable(apartment.controls.find((c) => c.id === 'IK1')!, true).closable).toBeUndefined(); // unsupported kinds are unchanged
  });
  it('keeps the manual setting, the automatic position and the effective passage apart', () => {
    const rv1 = l.controls.find((c) => c.id === 'RV1')!;
    const open = deviceState(rv1, 0.6, 0, null, false);
    expect(open.fraction).toBe(1); expect(open.manual).toBe(false);
    const shut = deviceState(rv1, 0.6, 0, null, true);
    expect(shut.fraction).toBe(0); expect(shut.manual).toBe(true); expect(shut.autoFraction).toBe(1); expect(shut.phase).toBe('closed');
    // below the threshold the automatic position is closed anyway: the two causes stay distinguishable
    expect(deviceState(rv1, 0.1, 0, null, false).autoFraction).toBe(0);
  });
  it('Suljettu removes the passage and Automaattinen recomputes from current conditions', () => {
    const only: Layout = { ...l, controls: l.controls.filter((c) => c.id !== 'RV2') };
    const auto = settle(only), closed = settle(only, [{ c: 'RV1', s: 'closed' }]);
    expect(auto.env!.p).toBeCloseTo(0.4, 2); // the open relief device holds the pressure at its threshold
    expect(closed.env!.p).toBeGreaterThan(0.44); // closed: nothing relieves it
    const back = play(only, closed, [{ t: 'set', c: 'RV1', s: 'auto' }, { t: 'wait', ms: 40000 }]);
    expect(back.env!.p).toBeCloseTo(auto.env!.p, 3);
    // a low-pressure condition makes the automatic position closed on its own, and the two causes stay distinguishable
    const idle = play(only, startRun(only), []);
    expect(deviceState(only.controls.find((c) => c.id === 'RV1')!, idle.env!.p, 0, null, false).autoFraction).toBe(0);
  });
  it('closing one relief device does not shut an unrelated one', () => {
    const run = settle(l, [{ c: 'RV1', s: 'closed' }]);
    expect(run.env!.p).toBeCloseTo(0.4, 2); // RV2 (fixed, automatic) still holds the pressure
    expect(run.states.RV2).toBe('armed'); expect(run.states.PO1).toBe('closed'); expect(run.states.VV1).toBe(startRun(l).states.VV1);
    const bothClosedBase = equilibrium({ ...l, controls: l.controls.filter((c) => c.kind !== 'relief') }, { states: run.states });
    expect(bothClosedBase.p).toBeGreaterThan(0.44);
  });
  it('a fixed variant is not affected by a stray closed state', () => {
    const rv2 = l.controls.find((c) => c.id === 'RV2')!;
    expect(manualClosed(rv2, { RV2: 'closed' })).toBe(false);
  });
  it('the standalone wall device reports the manual setting in its observation', () => {
    const r = play(l, startRun(l), [{ t: 'set', c: 'RV1', s: 'closed' }]);
    const o = observeWall(l, l.controls.find((c) => c.id === 'RV1')!, { states: r.states, env: r.env, simMs: r.simMs });
    expect(o.fraction).toBe(0);
    expect(o.auto?.manual).toBe(true);
  });
  it('appears in the line card matrix and a mode can require it', () => {
    const withLine: Layout = { ...l, lines: [{ ...l.lines![0], members: [...l.lines![0].members, { c: 'RV1', tag: 'A15' }] }], modes: l.modes.map((m, i) => (i === 0 ? { ...m, requires: { ...m.requires, RV1: 'closed' } } : m)) };
    const row = referenceMatrix(withLine)[0].rows.find((r) => r.id === 'RV1')!;
    expect(row.cells[0].required?.fi).toBe('Suljettu');
    expect(validateLayout(withLine).filter((i) => i.sev === 'error')).toEqual([]);
  });
  it('survives a JSON round trip with its capability and setting, and legacy devices keep their defaults', () => {
    expect(roundTrips(l)).toEqual({ ok: true });
    const r = importJson(exportJson(l));
    expect(r.ok && r.layout.controls.find((c) => c.id === 'RV1')!.closable).toBe(true);
    expect(r.ok && r.layout.controls.find((c) => c.id === 'RV2')!.closable).toBeUndefined();
    const legacy = JSON.parse(exportJson(l)); legacy.version = 6; legacy.layout.schema = 6; delete legacy.layout.controls.find((c: { id: string }) => c.id === 'RV1').closable;
    const old = importJson(JSON.stringify(legacy));
    expect(old.ok).toBe(true);
    if (old.ok) expect(old.layout.controls.find((c) => c.id === 'RV1')!.closable).toBeUndefined();
  });
  it('a closable device with the wrong states is a validation error', () => {
    const bad: Layout = { ...l, controls: l.controls.map((c) => (c.id === 'RV1' ? { ...c, states: [{ id: 'armed', label: { fi: 'Valmis', en: 'Armed' } }], initial: 'armed' } : c)) };
    expect(validateLayout(bad).some((i) => i.sev === 'error' && i.target === 'RV1')).toBe(true);
  });
  it('setting the closure moves the run by one deliberate action and is reversible', () => {
    const r0 = startRun(l);
    const r1 = setState(l, r0, 'RV1', 'closed');
    expect(r1.moves).toBe(r0.moves + 1);
    expect(setState(l, r1, 'RV1', 'auto').states.RV1).toBe('auto');
    expect(tick(l, r1, 1000).states.RV1).toBe('closed'); // time does not change a manual setting
  });
});

describe('v1.4 equipment names', () => {
  const all = [apartment, school, hall].flatMap((l) => l.controls.map((c) => ({ l, c })));
  it('every object has a short and a full name in both languages', () => {
    for (const { c } of all) for (const lang of ['fi', 'en'] as const) {
      const n = nameParts(c, lang);
      expect(n.short.length).toBeGreaterThan(0); expect(n.full.length).toBeGreaterThan(0);
      expect(accessibleName(c, lang)).toContain(c.id);
    }
  });
  it('generic names are expanded and specific ones are kept', () => {
    const door = school.controls.find((c) => c.id === 'O1')!;
    expect(isGenericName(door)).toBe(true);
    expect(nameParts(door, 'fi').full).toBe('Huoneovi (tilojen välinen ovi) 1');
    expect(nameParts(door, 'en').full).toContain('Room door');
    const pl = apartment.controls.find((c) => c.id === 'PL1')!;
    expect(labelFor(pl, 'full', 'fi')).toBe('PL1 · Varapoistumisluukku');
    expect(labelFor(pl, 'ids', 'fi')).toBe('PL1');
    expect(labelFor(pl, 'none', 'fi')).toBeNull();
    expect(labelFor(pl, 'short', 'en')!.startsWith('PL1 · ')).toBe(true);
  });
  it('the accessible name never depends on the visible mode', () => {
    const pl = apartment.controls.find((c) => c.id === 'PL1')!;
    expect(accessibleName(pl, 'fi')).toBe('PL1 Varapoistumisluukku');
  });
});

describe('browser fixtures', () => {
  it('exports the relief fixture for the browser checks when asked', () => {
    const to = process.env.DUMP_FIXTURES;
    if (!to) return;
    mkdirSync(to.replace(/[^/]*$/, '') || '.', { recursive: true });
    writeFileSync(to, JSON.stringify({ relief: JSON.parse(exportJson(reliefFixture())) }));
  });
});
