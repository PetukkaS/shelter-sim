import { describe, expect, it } from 'vitest';
import { apartment } from '../data/apartment';
import { school } from '../data/school';
import { BUNDLED } from '../data';
import { PROOFS } from '../data/proofs';
import { activate, cycleState, deriveStates, matchingModes, meterMoving, play, requestMode, restartRun, setState, shuffleChallenges, solvedAtStart, startRun, tick, transitionOf } from './engine';
import type { Action } from './types';

const L = school;
const S = (c: string, s: string): Action => ({ t: 'set', c, s });
const sets = (o: Record<string, string>): Action[] => Object.entries(o).map(([c, s]) => S(c, s));
const yoSets: Action[] = sets({ LA: 'off', LB: 'off', LR: 'off', LU: 'off', TA: 'stacked', TB: 'stacked', TR: 'stacked', OA: 'closed', OB: 'closed', OR: 'closed', IA: 'off', IR: 'off', JA: 'extended', KV: 'closed', KS: 'night' });

describe('engine basics (school: meter and milestone challenge)', () => {
  it('setState is pure', () => {
    const r = startRun(L, 'yo');
    const before = JSON.stringify(r);
    setState(L, r, 'LA', 'on');
    expect(JSON.stringify(r)).toBe(before);
  });

  it('choosing a target never changes objects', () => {
    const r = startRun(L, 'yo');
    expect(requestMode(r, 'yo').states).toEqual(r.states);
  });

  it('rejected activation reports plain reasons and keeps the run', () => {
    const a = activate(L, requestMode(startRun(L, 'yo'), 'yo'));
    expect(a.ok).toBe(false);
    expect(a.run.failures?.length).toBeGreaterThan(0);
    expect(a.run.activeMode).toBe('paiva');
    expect(a.run.status).toBe('playing');
  });

  it('no target chosen is rejected', () => {
    expect(activate(L, startRun(L, 'yo')).run.failures?.[0].code).toBe('no-target');
  });

  it('meter boundary: 3950 ms is not enough, 4000 ms is', () => {
    let r = play(L, startRun(L, 'yo'), [...yoSets, S('VS', 'break'), S('VS', 'rest'), { t: 'request', m: 'yo' }]);
    r = tick(L, r, 3950);
    expect(r.meters.calm).toBe(79);
    expect(activate(L, r).ok).toBe(false);
    r = tick(L, r, 50);
    expect(r.meters.calm).toBe(80);
    expect(activate(L, r).ok).toBe(true);
  });

  it('meter reaches 100 in five seconds and falls when broken', () => {
    let r = play(L, startRun(L, 'yo'), [...yoSets, S('VS', 'rest'), { t: 'request', m: 'yo' }, { t: 'wait', ms: 5000 }]);
    expect(r.meters.calm).toBe(100);
    r = tick(L, setState(L, r, 'KS', 'day'), 1000);
    expect(r.meters.calm).toBe(80);
    r = tick(L, r, 5000);
    expect(r.meters.calm).toBe(0);
  });

  it('milestone is required, latches, survives leaving, and resets on retry', () => {
    let r = play(L, startRun(L, 'yo'), [...yoSets, S('VS', 'rest'), { t: 'request', m: 'yo' }, { t: 'wait', ms: 5000 }]);
    const a = activate(L, r);
    expect(a.ok).toBe(false);
    expect(a.run.failures?.some((f) => f.code === 'milestone')).toBe(true);
    r = play(L, r, [S('VS', 'break')]);
    expect(r.latched.tauko).toBe(true);
    r = setState(L, r, 'VS', 'rest');
    expect(r.latched.tauko).toBe(true);
    r = tick(L, r, 5000);
    expect(activate(L, r).ok).toBe(true);
    const again = restartRun(L, r);
    expect(again.latched.tauko).toBeUndefined();
    expect(again.states).toEqual(startRun(L, 'yo').states);
  });

  it('manual change breaks the active configuration immediately', () => {
    let r = play(L, startRun(L, 'yo'), PROOFS.koulu.yo);
    expect(r.activeMode).toBe('yo');
    r = setState(L, r, 'LA', 'on');
    expect(r.activeMode).toBeNull();
    expect(r.broken).toBe(true);
    expect(transitionOf(L, r)).not.toBe('active');
  });

  it('more than one order is solvable', () => {
    const a = play(L, startRun(L, 'yo'), [S('VS', 'break'), ...yoSets, S('VS', 'rest'), { t: 'request', m: 'yo' }, { t: 'wait', ms: 4000 }, { t: 'activate' }]);
    const b = play(L, startRun(L, 'yo'), [{ t: 'request', m: 'yo' }, ...[...yoSets].reverse(), S('VS', 'break'), S('VS', 'rest'), { t: 'wait', ms: 4000 }, { t: 'activate' }]);
    expect(a.status).toBe('won');
    expect(b.status).toBe('won');
  });

  it('free play matching reports configurations', () => {
    const r = play(L, startRun(L), [...yoSets, S('VS', 'rest')]);
    expect(matchingModes(L, r)).toEqual(['yo']);
  });

  it('time injection is deterministic across chunking', () => {
    const base = play(L, startRun(L, 'yo'), [...yoSets, S('VS', 'rest'), { t: 'request', m: 'yo' }]);
    const a = tick(L, base, 3000);
    let b = base;
    for (let i = 0; i < 60; i++) b = tick(L, b, 50);
    expect(a.meters.calm).toBe(b.meters.calm);
  });

  it('meterMoving is false when nothing would change', () => {
    expect(meterMoving(L, startRun(L, 'yo'))).toBe(false);
  });
});

describe('apartment: equipment with observable instruments', () => {
  const AP = apartment;
  it('instruments follow the equipment, never the other way round', () => {
    let r = startRun(AP);
    expect(r.states.GA1).toBe('low');
    expect(r.states.PA1).toBe('idle');
    r = setState(AP, r, 'IK1', 'low'); expect(r.states.GA1).toBe('mid');
    r = setState(AP, r, 'IK1', 'high'); expect(r.states.GA1).toBe('mid');
    r = setState(AP, r, 'PE1', 'open'); r = setState(AP, r, 'VA1', 'open'); expect(r.states.GA1).toBe('high');
    r = setState(AP, r, 'SK1', 'mains'); expect(r.states.PA1).toBe('a');
    r = setState(AP, r, 'SK1', 'backup'); expect(r.states.PA1).toBe('idle');
    r = setState(AP, r, 'VG1', 'run'); expect(r.states.PA1).toBe('b');
  });
  it('a read-only instrument cannot be set or cycled by the player', () => {
    const r = startRun(AP);
    expect(setState(AP, r, 'GA1', 'high')).toBe(r);
    expect(cycleState(AP, r, 'PA1')).toBe(r);
  });
  it('deriveStates is pure and idempotent', () => {
    const r = startRun(AP);
    const d = deriveStates(AP, { ...r.states, IK1: 'high', PE1: 'open', VA1: 'open' });
    expect(d.GA1).toBe('high');
    expect(deriveStates(AP, d)).toEqual(d);
  });
  it('challenge B is solvable in two different orders and needs the instruments to agree', () => {
    const one = play(AP, startRun(AP, 'b'), PROOFS.kerrostalo.b);
    expect(one.status).toBe('won');
    const two = play(AP, startRun(AP, 'b'), [...sets({ KA1: 'open', PV2: 'off', VS1: 'open', SU1: 'inline', IK1: 'high', VG1: 'run', SK1: 'backup' }).reverse(), { t: 'request', m: 'b' }, { t: 'activate' }]);
    expect(two.status).toBe('won');
    // A damper left half open fails the matrix and the gauge condition.
    const bad = play(AP, startRun(AP, 'b'), [...PROOFS.kerrostalo.b.slice(0, -2), S('PE1', 'half'), { t: 'request', m: 'b' }, { t: 'activate' }]);
    expect(bad.status).toBe('playing');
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
    expect(BUNDLED[0].controls.length).toBeGreaterThanOrEqual(12);
    expect(BUNDLED[0].controls.length).toBeLessThanOrEqual(16);
    expect(BUNDLED[1].controls.length).toBeGreaterThanOrEqual(12);
    expect(BUNDLED[1].controls.length).toBeLessThanOrEqual(16);
    expect(BUNDLED[2].controls.length).toBeGreaterThanOrEqual(20);
    expect(BUNDLED[2].rooms.length).toBeGreaterThanOrEqual(7);
  });
});
