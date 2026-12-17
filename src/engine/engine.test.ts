import { describe, expect, it } from 'vitest';
import { apartment } from '../data/apartment';
import { school } from '../data/legacy/school';
import { BUNDLED } from '../data';
import { PROOFS } from '../data/proofs';
import { LEGACY_PROOFS } from '../data/legacy/proofs';
import { activate, diagnose, cycleState, deriveStates, matchingModes, meterMoving, play, requestMode, restartRun, setState, shuffleChallenges, solvedAtStart, startRun, tick, transitionOf, powerState, setOutage } from './engine';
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
    expect(diagnose(L, r, 'yo').milestones.length).toBeGreaterThan(0); // internal only: activation text stays generic
    expect(a.run.failures?.every((f) => f.detail.length === 0)).toBe(true);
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
    let r = play(L, startRun(L, 'yo'), LEGACY_PROOFS.koulu.yo);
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
    expect(r.states.GA1).toBe('mid'); // readiness: fan low
    expect(r.states.PA1).toBe('a'); // mains
    r = setState(AP, r, 'IK1', 'off'); expect(r.states.GA1).toBe('low');
    r = setState(AP, r, 'IK1', 'high'); expect(r.states.GA1).toBe('high');
    r = setState(AP, r, 'PE1', 'closed'); expect(r.states.GA1).toBe('mid');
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
  it('the blackout challenge is solvable in two orders and needs both lines', () => {
    const pf = PROOFS.kerrostalo.sahkokatko;
    const sets2 = pf.filter((a) => a.t === 'set');
    const rest = pf.filter((a) => a.t !== 'set');
    expect(play(AP, startRun(AP, 'sahkokatko'), pf).status).toBe('won');
    expect(play(AP, startRun(AP, 'sahkokatko'), [...sets2.reverse(), ...rest]).status).toBe('won');
    // near miss: backup power never started
    const miss = pf.filter((a) => !(a.t === 'set' && a.c === 'VG1'));
    expect(play(AP, startRun(AP, 'sahkokatko'), miss).status).toBe('playing');
  });
  it('every apartment challenge has a winning path and each needed step matters', () => {
    for (const c of AP.challenges) {
      const pf = PROOFS.kerrostalo[c.id];
      expect(play(AP, startRun(AP, c.id), pf).status, c.id).toBe('won');
      const need = pf.filter((a) => a.t === 'set' && startRun(AP, c.id).states[a.c] !== a.s);
      for (const drop of need) {
        const miss = pf.filter((a) => a !== drop);
        expect(play(AP, startRun(AP, c.id), miss).status, `${c.id} without ${drop.t === 'set' ? drop.c : ''}`).toBe('playing');
      }
    }
  });
  it('the blackout starts at the authored time and survives reconcile', () => {
    let r = startRun(AP, 'sahkokatko');
    expect(r.outage).toBeFalsy();
    r = tick(AP, r, 9000); expect(r.outage).toBeFalsy();
    r = tick(AP, r, 1500); expect(r.outage).toBe(true);
    expect(powerState(AP, r)).toBe('outage');
    r = setState(AP, r, 'VG1', 'run'); expect(powerState(AP, r)).toBe('partial');
    expect(powerState(AP, setOutage(r, false))).toBe('normal');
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
  it('all bundled layouts: four ministry-named columns, lines, technical objectives, no lamp or furniture puzzles', () => {
    for (const l of BUNDLED) {
      expect(l.modes.map((m) => m.term)).toEqual(['valmiustila', 'ohituskaytto', 'sulkukaytto', 'suodatuskaytto']);
      expect((l.lines ?? []).length, l.id).toBeGreaterThanOrEqual(1);
      expect(l.challenges.length, l.id).toBeGreaterThanOrEqual(3);
      for (const k of ['lamp', 'desklamp', 'reading', 'cupboard', 'chairs', 'sign', 'selector', 'bin', 'divider', 'boards']) expect(l.controls.some((c) => c.kind === k), `${l.id} ${k}`).toBe(false);
      expect(l.challenges.some((c) => c.meter), l.id).toBe(false);
      expect(l.challenges.some((c) => c.blackoutAt !== undefined), l.id).toBe(true);
    }
  });
  it('line counts per example: apartment 1, school 3, rock shelter 4 lines, one cabinet each', () => {
    expect(BUNDLED.map((l) => l.lines!.length)).toEqual([1, 3, 4]);
    for (const l of BUNDLED) expect(new Set(l.lines!.map((ln) => ln.cabinet)).size, l.id).toBe(l.lines!.length);
    for (const l of BUNDLED) for (const ln of l.lines!) expect(l.controls.find((c) => c.id === ln.cabinet)?.kind).toBe('linjakaappi');
  });
  it('every mode-required object of every bundled shelter is on a line card', () => {
    for (const l of BUNDLED) {
      const on = new Set(l.lines!.flatMap((ln) => ln.members.map((m) => m.c)));
      for (const m of l.modes) for (const cid of Object.keys(m.requires)) expect(on.has(cid), `${l.id} ${cid}`).toBe(true);
    }
  });
  it('each bundled challenge needs every route step (a near miss never wins)', () => {
    for (const l of BUNDLED) for (const c of l.challenges) {
      const pf = PROOFS[l.id][c.id];
      const need = pf.filter((a) => a.t === 'set' && startRun(l, c.id).states[a.c] !== a.s);
      for (const drop of need) expect(play(l, startRun(l, c.id), pf.filter((a) => a !== drop)).status, `${l.id}/${c.id} without ${drop.t === 'set' ? drop.c : ''}`).toBe('playing');
    }
  });
  it('multi-line challenge in every example: its conditions touch at least two lines', () => {
    for (const l of BUNDLED) {
      const ch = l.challenges.find((c) => c.id === 'sahkokatko')!;
      const m = l.modes.find((x) => x.id === ch.target)!;
      const ids = [...Object.keys(m.requires), 'SK1', 'VG1'];
      const touched = new Set(l.lines!.filter((ln) => ln.members.some((mm) => ids.includes(mm.c))).map((ln) => ln.id));
      expect(touched.size, l.id).toBeGreaterThanOrEqual(Math.min(2, l.lines!.length));
    }
  });
});
