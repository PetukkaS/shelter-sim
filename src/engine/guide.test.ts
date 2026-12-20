import { describe, expect, it } from 'vitest';
import { apartment } from '../data/apartment';
import { PROOFS } from '../data/proofs';
import { GUIDE_STEPS, applyCheckpoint, evalGuide, fillText, guideLayoutOf, scenarioIssues, stepById, truthDiffers } from './guide';
import type { GuideFact } from './guide';
import { cycleState, play, setOutage, setState, startRun } from './engine';
import { layoutFingerprint } from './fingerprint';

const L = guideLayoutOf(apartment);
const ctx = (run = startRun(L), facts: GuideFact[] = [], base = { states: run.states, moves: run.moves }, refCol: string | null = null) => ({ layout: L, run, facts, base, refCol });

describe('Opastus scenario', () => {
  it('is a copy of the real apartment with its current ids and plays against it', () => {
    expect(scenarioIssues(L)).toEqual([]);
    expect(L.controls.map((c) => c.id)).toEqual(apartment.controls.map((c) => c.id));
    expect(L.id).not.toBe(apartment.id);
    expect(layoutFingerprint(L)).toBe(layoutFingerprint(apartment)); // same rules, so the same solvable challenges
  });
  it('has the eight stages in order with stable ids', () => {
    expect(GUIDE_STEPS.map((s) => s.stage)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(new Set(GUIDE_STEPS.map((s) => s.id)).size).toBe(8);
  });
  it('is data only: a step carries no function', () => {
    const walk = (x: unknown): void => { if (typeof x === 'function') throw new Error('function in scenario'); if (x && typeof x === 'object') Object.values(x).forEach(walk); };
    expect(() => walk(GUIDE_STEPS)).not.toThrow();
  });
  it('fills tags and names from the layout', () => {
    const t = fillText(L, stepById('card')!.text);
    expect(t.fi).toContain('A5'); expect(t.fi).toContain('IK1');
    expect(fillText(L, stepById('explore')!.text).fi).toContain('Varapoistumisluukku');
  });
  it('step 1 needs the right object, not any object', () => {
    const s = stepById('explore')!;
    expect(evalGuide(s.done, ctx(undefined, [{ k: 'inspect', c: 'PO1' }]))).toBe(false);
    expect(evalGuide(s.done, ctx(undefined, [{ k: 'inspect', c: 'PL1' }]))).toBe(true);
  });
  it('step 2 needs both the information and the view switch', () => {
    const s = stepById('devices')!;
    expect(evalGuide(s.done, ctx(undefined, [{ k: 'info', c: 'PL1' }]))).toBe(false);
    expect(evalGuide(s.done, ctx(undefined, [{ k: 'info', c: 'PL1' }, { k: 'view', v: 'piirustus' }]))).toBe(true);
  });
  it('step 4 needs a reference column and the same object located in row and drawing', () => {
    const s = stepById('card')!;
    expect(evalGuide(s.done, ctx(undefined, [{ k: 'locate', c: 'IK1' }], undefined, null))).toBe(false);
    expect(evalGuide(s.done, ctx(undefined, [{ k: 'locate', c: 'PO1' }], undefined, 'ohitus'))).toBe(false);
    expect(evalGuide(s.done, ctx(undefined, [{ k: 'locate', c: 'IK1' }], undefined, 'ohitus'))).toBe(true);
  });
  it('step 3 needs the line of that cabinet', () => {
    const s = stepById('cabinet')!;
    expect(evalGuide(s.done, ctx(undefined, [{ k: 'cabinet', c: 'LK1', line: 'B' }]))).toBe(false);
    expect(evalGuide(s.done, ctx(undefined, [{ k: 'cabinet', c: 'LK1', line: 'A' }]))).toBe(true);
  });
  it('step 5 judges the comparison from the engine and refuses an applied reference', () => {
    const s = stepById('compare')!;
    const r0 = applyCheckpoint(L, s.checkpoint);
    expect(truthDiffers(L, r0, 'IK1', 'sulku')).toBe(true); // readiness: blower low, closed operation: off
    const base = { states: r0.states, moves: r0.moves };
    const facts = (v: 'same' | 'differs'): GuideFact[] => [{ k: 'answer', v }];
    expect(evalGuide(s.done, { layout: L, run: r0, facts: facts('same'), base, refCol: 'sulku' })).toBe(false);
    expect(evalGuide(s.done, { layout: L, run: r0, facts: facts('differs'), base, refCol: 'sulku' })).toBe(true);
    expect(evalGuide(s.done, { layout: L, run: r0, facts: facts('differs'), base, refCol: 'ohitus' })).toBe(false); // the column named by the step
    expect(evalGuide(s.done, { layout: L, run: r0, facts: facts('differs'), base, refCol: null })).toBe(false);
    const applied = setState(L, r0, 'IK1', 'off'); // applying the reference changes the comparison and the baseline test fails
    expect(evalGuide(s.done, { layout: L, run: applied, facts: facts('differs'), base, refCol: 'sulku' })).toBe(false);
  });
  it('step 6 records the engine change and an observation that really differs', () => {
    const s = stepById('gauges')!;
    const r0 = applyCheckpoint(L, s.checkpoint);
    const base = { states: r0.states, moves: r0.moves };
    expect(evalGuide(s.done, { layout: L, run: r0, facts: [{ k: 'inspect', c: 'GA1', s: r0.states.GA1 }], base })).toBe(false);
    const r1 = cycleState(L, r0, 'IK1');
    expect(r1.moves).toBe(r0.moves + 1);
    expect(r1.states.GA1).not.toBe(r0.states.GA1);
    expect(evalGuide(s.done, { layout: L, run: r1, facts: [{ k: 'inspect', c: 'GA1', s: r1.states.GA1 }], base })).toBe(true);
    // looking without a change, or changing without looking, is not enough
    expect(evalGuide(s.done, { layout: L, run: r1, facts: [], base })).toBe(false);
    expect(evalGuide(s.done, { layout: L, run: r1, facts: [{ k: 'inspect', c: 'GA1', s: r0.states.GA1 }], base })).toBe(false);
  });
  it('step 7 needs the outage, a lamp action and an object inspected in the dark', () => {
    const s = stepById('blackout')!;
    const r0 = applyCheckpoint(L, s.checkpoint);
    const dark = setOutage(r0, true);
    const f: GuideFact[] = [{ k: 'lamp' }, { k: 'inspect', c: 'LK1', dark: true }];
    expect(evalGuide(s.done, ctx(r0, f))).toBe(false);
    expect(evalGuide(s.done, ctx(dark, [{ k: 'inspect', c: 'LK1', dark: true }]))).toBe(false);
    expect(evalGuide(s.done, ctx(dark, f))).toBe(true);
    expect(evalGuide(s.done, ctx(dark, [{ k: 'aim' }, { k: 'inspect', c: 'LK1', dark: true }]))).toBe(true); // keyboard or touch equivalent
  });
  it('step 8 completes only through real activation and victory, from a known solvable start', () => {
    const s = stepById('try')!;
    const start = applyCheckpoint(L, s.checkpoint);
    expect(start.challengeId).toBe('sulku');
    expect(evalGuide(s.done, ctx(start))).toBe(false);
    const won = play(L, start, PROOFS.kerrostalo.sulku);
    expect(won.status).toBe('won');
    expect(evalGuide(s.done, ctx(won))).toBe(true);
  });
  it('every checkpoint is coherent and restoring one is idempotent', () => {
    for (const s of GUIDE_STEPS) {
      const a = applyCheckpoint(L, s.checkpoint), b = applyCheckpoint(L, s.checkpoint);
      expect(a).toEqual(b);
      expect(a.status).toBe('playing');
      expect(!!a.outage).toBe(!!s.checkpoint.outage);
    }
  });
  it('a changed layout is detected by the fingerprint, so progress can be restarted', () => {
    const changed = { ...apartment, controls: apartment.controls.filter((c) => c.id !== 'GA1') };
    expect(layoutFingerprint(changed)).not.toBe(layoutFingerprint(apartment));
    expect(scenarioIssues(guideLayoutOf(changed))).not.toEqual([]);
  });
});
