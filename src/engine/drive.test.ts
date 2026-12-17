import { describe, expect, it } from 'vitest';
import { blowerStates, damperFactor, damperStates, driveMode, driverRuns, PRESETS, speedOf, withDrive, withSteps, actionLabel, bladeAngle } from './drive';
import { addControl, blankLayout } from './editorOps';
import { exportJson, importJson } from './io';
import { reconcileRun } from '../storage';
import { startRun } from './engine';

describe('v1.3 M2 drive and damper', () => {
  it('crank runs without power, electric settings do not, and power loss never engages the crank', () => {
    expect(driverRuns('crank', false)).toBe(true);
    expect(driverRuns('high', false)).toBe(false);
    expect(driverRuns('high', true)).toBe(true);
    expect(driverRuns('manual', true)).toBe(false); // selected but nobody cranking
    expect(driveMode('manual')).toEqual({ mode: 'manual', cranking: false });
    expect(driveMode('crank').cranking).toBe(true);
  });
  it('speeds are ordered and the crank is slower than every electric step', () => {
    expect(speedOf('low')).toBeLessThan(speedOf('mid'));
    expect(speedOf('mid')).toBeLessThan(speedOf('high'));
    expect(speedOf('crank')).toBeLessThan(speedOf('low'));
  });
  it('a blower is a single state list: switching drive replaces output, never adds', () => {
    const ids = blowerStates({ electric: true, manual: true, speeds: 3 }).map((s) => s.id);
    expect(ids).toEqual(['off', 'low', 'mid', 'high', 'manual', 'crank']);
    expect(new Set(ids).size).toBe(ids.length);
    expect(blowerStates({ electric: false, manual: true, speeds: 1 }).map((s) => s.id)).toEqual(['off', 'manual', 'crank']);
  });
  it('action wording is Aloita veivaus / Lopeta veivaus', () => {
    const l = blankLayout(); const r = addControl(l, 'fanunit', 100, 100);
    const c = withDrive(r.layout.controls.find((x) => x.id === r.id)!, { electric: true, manual: true, speeds: 3 });
    expect(actionLabel(c, 'crank', 'manual')?.fi).toBe('Aloita veivaus');
    expect(actionLabel(c, 'manual', 'crank')?.fi).toBe('Lopeta veivaus');
  });
  it('damper passage is monotonic and not proportional to the blade angle', () => {
    const ids = ['closed', 'quarter', 'half', 'threeq', 'open'];
    const f = ids.map(damperFactor);
    expect(f[0]).toBe(0); expect(f[4]).toBe(1);
    for (let i = 1; i < f.length; i++) expect(f[i]).toBeGreaterThan(f[i - 1]);
    expect(damperFactor('quarter')).not.toBeCloseTo(bladeAngle('quarter') / 90, 2);
    expect(damperFactor('half')).toBe(0.5); // legacy half unchanged
    expect(damperStates(5).map((s) => s.id)).toEqual(ids);
    expect(damperStates(3).map((s) => s.id)).toEqual(['closed', 'half', 'open']);
  });
  it('presets produce valid state lists with an existing initial state', () => {
    for (const p of PRESETS) expect(p.patch.states.some((s) => s.id === p.patch.initial)).toBe(true);
    const l = blankLayout(); const r = addControl(l, 'damper', 100, 100);
    const d = withSteps(r.layout.controls.find((x) => x.id === r.id)!, 5);
    expect(d.states).toHaveLength(5);
  });
  it('drive and steps survive JSON export and import', () => {
    let l = blankLayout(); const a = addControl(l, 'fanunit', 100, 100); l = a.layout;
    l = { ...l, controls: l.controls.map((c) => (c.id === a.id ? withDrive(c, { electric: true, manual: true, speeds: 3 }) : c)) };
    const r = importJson(exportJson(l));
    if (!r.ok) throw new Error(r.error);
    const c = r.layout.controls.find((x) => x.id === a.id)!;
    expect(c.drive).toEqual({ electric: true, manual: true, speeds: 3 });
    expect(c.states.map((s) => s.id)).toContain('crank');
  });
  it('a restored session never resumes cranking by itself', () => {
    let l = blankLayout(); const a = addControl(l, 'fanunit', 100, 100); l = a.layout;
    l = { ...l, controls: l.controls.map((c) => (c.id === a.id ? withDrive(c, { electric: true, manual: true, speeds: 3 }) : c)) };
    const run = startRun(l, null);
    const back = reconcileRun(l, { ...run, states: { ...run.states, [a.id]: 'crank' } }, true)!;
    expect(back.states[a.id]).toBe('manual');
  });
});
