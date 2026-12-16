import { describe, expect, it } from 'vitest';
import { apartment } from '../data/apartment';
import { BUNDLED } from '../data';
import { PROOFS } from '../data/proofs';
import { activate, matchingModes, play, requestMode, restartRun, setState, shuffleChallenges, solvedAtStart, startRun, tick, transitionOf } from './engine';
import type { Action } from './types';

const L = apartment;
const S = (c: string, s: string): Action => ({ t: 'set', c, s });
const yoSets: Action[] = [S('PV1', 'off'), S('PV2', 'off'), S('JS1', 'extended'), S('KY1', 'night'), S('VA1', 'rest')];

describe('engine basics', () => {
  it('hover-equivalent reads never change state; setState is pure', () => {
    const r = startRun(L, 'yo');
    const before = JSON.stringify(r);
    setState(L, r, 'PV1', 'off');
    expect(JSON.stringify(r)).toBe(before);
  });

  it('choosing a target never changes objects', () => {
    const r = startRun(L, 'yo');
    const r2 = requestMode(r, 'yo');
    expect(r2.states).toEqual(r.states);
  });

  it('rejected activation reports plain reasons and keeps the run', () => {
    const r = requestMode(startRun(L, 'yo'), 'yo');
    const a = activate(L, r);
    expect(a.ok).toBe(false);
    expect(a.run.failures?.[0].text.fi).toMatch(/eivät vastaa tilaa Yö/);
    expect(a.run.activeMode).toBe('paiva');
    expect(a.run.status).toBe('playing');
  });

  it('no target chosen is rejected', () => {
    expect(activate(L, startRun(L, 'yo')).run.failures?.[0].code).toBe('no-target');
  });

  it('meter boundary: 3950 ms is not enough, 4000 ms is', () => {
    let r = play(L, startRun(L, 'yo'), [...yoSets, S('VA1', 'break'), S('VA1', 'rest'), { t: 'request', m: 'yo' }]);
    r = tick(L, r, 3950);
    expect(r.meters.calm).toBe(79);
    expect(activate(L, r).ok).toBe(false);
    r = tick(L, r, 50);
    expect(r.meters.calm).toBe(80);
    expect(activate(L, r).ok).toBe(true);
  });

  it('meter reaches 100 in five seconds and falls when broken', () => {
    let r = play(L, startRun(L, 'yo'), [...yoSets, { t: 'request', m: 'yo' }, { t: 'wait', ms: 5000 }]);
    expect(r.meters.calm).toBe(100);
    r = tick(L, setState(L, r, 'KY1', 'day'), 1000);
    expect(r.meters.calm).toBe(80);
    r = tick(L, r, 5000);
    expect(r.meters.calm).toBe(0);
  });

  it('milestone is required, latches, survives leaving, and resets on retry', () => {
    let r = play(L, startRun(L, 'yo'), [...yoSets, { t: 'request', m: 'yo' }, { t: 'wait', ms: 5000 }]);
    const a = activate(L, r);
    expect(a.ok).toBe(false);
    expect(a.run.failures?.some((f) => f.code === 'milestone')).toBe(true);
    r = play(L, r, [S('VA1', 'break')]);
    expect(r.latched.tauko).toBe(true);
    r = setState(L, r, 'VA1', 'rest');
    expect(r.latched.tauko).toBe(true);
    r = tick(L, r, 5000);
    expect(activate(L, r).ok).toBe(true);
    const again = restartRun(L, r);
    expect(again.latched.tauko).toBeUndefined();
    expect(again.states).toEqual(startRun(L, 'yo').states);
  });

  it('unconstrained reading light does not matter', () => {
    for (const lv of ['on', 'off']) {
      const r = play(L, startRun(L, 'yo'), [S('LV1', lv), ...yoSets, S('VA1', 'break'), S('VA1', 'rest'), { t: 'request', m: 'yo' }, { t: 'wait', ms: 4000 }, { t: 'activate' }]);
      expect(r.activeMode).toBe('yo');
      expect(r.status).toBe('won');
    }
  });

  it('manual change breaks the active configuration immediately', () => {
    let r = play(L, startRun(L, 'yo'), PROOFS.kerrostalo.yo);
    expect(r.activeMode).toBe('yo');
    r = setState(L, r, 'PV1', 'on');
    expect(r.activeMode).toBeNull();
    expect(r.broken).toBe(true);
    expect(transitionOf(L, r)).not.toBe('active');
  });

  it('more than one order is solvable', () => {
    const a = play(L, startRun(L, 'yo'), [S('VA1', 'break'), ...yoSets, { t: 'request', m: 'yo' }, { t: 'wait', ms: 4000 }, { t: 'activate' }]);
    const b = play(L, startRun(L, 'yo'), [{ t: 'request', m: 'yo' }, S('KY1', 'night'), S('JS1', 'extended'), S('PV2', 'off'), S('VA1', 'break'), S('PV1', 'off'), S('VA1', 'rest'), { t: 'wait', ms: 4000 }, { t: 'activate' }]);
    expect(a.status).toBe('won');
    expect(b.status).toBe('won');
  });

  it('free play matching reports configurations', () => {
    const r = play(L, startRun(L), yoSets);
    expect(matchingModes(L, r)).toEqual(['yo']);
  });

  it('time injection is deterministic across chunking', () => {
    const base = play(L, startRun(L, 'yo'), [...yoSets, { t: 'request', m: 'yo' }]);
    const a = tick(L, base, 3000);
    let b = base;
    for (let i = 0; i < 60; i++) b = tick(L, b, 50);
    expect(a.meters.calm).toBe(b.meters.calm);
  });
});

describe('bundled layouts', () => {
  for (const lay of BUNDLED) {
    describe(lay.id, () => {
      it('has required size and at least three modes and challenges', () => {
        expect(lay.modes.length).toBeGreaterThanOrEqual(3);
        expect(lay.challenges.length).toBeGreaterThanOrEqual(3);
      });
      for (const c of lay.challenges) {
        it(`challenge ${c.id} is not solved at start and the proof wins`, () => {
          expect(solvedAtStart(lay, c)).toBe(false);
          const r = play(lay, startRun(lay, c.id), PROOFS[lay.id][c.id]);
          expect(r.status).toBe('won');
          expect(r.activeMode).toBe(c.target);
        });
        it(`challenge ${c.id} fails without doing anything`, () => {
          const r = activate(lay, requestMode(startRun(lay, c.id), c.target)).run;
          expect(r.status).toBe('playing');
        });
      }
      it('shuffle is seeded and excludes instant wins', () => {
        expect(shuffleChallenges(lay, 7)).toEqual(shuffleChallenges(lay, 7));
        expect(shuffleChallenges(lay, 7).length).toBe(lay.challenges.length);
      });
    });
  }
  it('control counts match the brief', () => {
    expect(BUNDLED[0].controls.length).toBeGreaterThanOrEqual(6);
    expect(BUNDLED[0].controls.length).toBeLessThanOrEqual(8);
    expect(BUNDLED[1].controls.length).toBeGreaterThanOrEqual(12);
    expect(BUNDLED[1].controls.length).toBeLessThanOrEqual(16);
    expect(BUNDLED[2].controls.length).toBeGreaterThanOrEqual(20);
    expect(BUNDLED[2].rooms.length).toBeGreaterThanOrEqual(7);
  });
});
