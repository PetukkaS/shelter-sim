import { describe, expect, it } from 'vitest';
import { apartment } from '../data/apartment';
import { GUIDE_STEPS, NO_FLAGS, advanceFlags, guideLayoutOf, guideStep, outstanding, scenarioIssues, startGuideRun } from './guide';
import type { GuideFlags } from './guide';
import { activate, requestMode, setState } from './engine';
import { layoutFingerprint } from './fingerprint';
import type { Run } from './types';

const L = guideLayoutOf(apartment);
const to = (run: Run, mode: string, only?: string[]) => outstanding(L, run, mode).filter((m) => !only || only.includes(m.c)).reduce((r, m) => setState(L, r, m.c, m.required), run);
const press = (run: Run, mode: string) => activate(L, requestMode(run, mode)).run;
const at = (run: Run, f: GuideFlags, refCol: string | null = null) => { const n = advanceFlags(f, run, refCol); return { f: n, step: guideStep(L, run, n) }; };

describe('Opastus exercise', () => {
  it('plays on a copy of the real apartment, using only equipment on the LK1 card', () => {
    expect(scenarioIssues(L)).toEqual([]);
    expect(layoutFingerprint(L)).toBe(layoutFingerprint(apartment));
    expect(GUIDE_STEPS).toEqual(['cabinet', 'column', 'set', 'activate', 'return-set', 'return-activate']);
  });
  it('goes readiness, sealed, readiness', () => {
    let run = startGuideRun(L);
    expect(run.activeMode).toBe('valmius');
    let s = at(run, NO_FLAGS);
    expect(s.step).toBe('cabinet');
    s = at(run, { ...s.f, cabinet: true });
    expect(s.step).toBe('column');
    s = at(run, s.f, 'ohitus');
    expect(s.step).toBe('column');
    s = at(run, s.f, 'sulku');
    expect(s.step).toBe('set');
    // the doors and the wall vent are already right, so they are never asked for
    expect(outstanding(L, run, 'sulku').map((m) => m.c)).toEqual(['VA1', 'IK1', 'PE1', 'PE2', 'VV1', 'VJ1']);
    run = to(run, 'sulku');
    s = at(run, s.f);
    expect(s.step).toBe('activate');
    run = press(run, 'sulku');
    s = at(run, s.f);
    expect(s.step).toBe('return-set');
    run = to(run, 'valmius');
    s = at(run, s.f);
    expect(s.step).toBe('return-activate');
    run = press(run, 'valmius');
    expect(at(run, s.f).step).toBe('done');
  });
  it('recognises actions in any order and skips what is already satisfied', () => {
    let run = startGuideRun(L);
    for (const id of outstanding(L, run, 'sulku').map((m) => m.c).reverse()) run = to(run, 'sulku', [id]);
    expect(at(run, NO_FLAGS).step).toBe('activate'); // configured before ever opening the card
    run = press(run, 'sulku');
    expect(at(run, NO_FLAGS).step).toBe('return-set');
  });
  it('does not count a rejected activation or a mode that was never entered', () => {
    const start = startGuideRun(L);
    expect(at(press(start, 'sulku'), NO_FLAGS).f.entered).toBe(false);
    expect(at(start, NO_FLAGS).f.returned).toBe(false);
  });
  it('reports a layout it cannot be played on', () => {
    expect(scenarioIssues(guideLayoutOf({ ...apartment, controls: apartment.controls.filter((c) => c.id !== 'VA1') }))).not.toEqual([]);
  });
});
