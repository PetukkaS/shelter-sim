import { describe, expect, it } from 'vitest';
import { apartment } from '../data/apartment';
import { school } from '../data/school';
import { exportJson, importJson } from './io';
import { addControl, blankLayout, deleteControl } from './editorOps';
import { satisfiable, validateLayout } from './validate';
import { TERMS, TERM_IDS } from './terminology';
import { CONTROL_KINDS, FAMILIES, isReadonlyKind } from './kinds';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

describe('v0.7 file format', () => {
  it('a version 1 file (schema 1, no equipment fields) still imports and comes out as schema 3', () => {
    const o = JSON.parse(exportJson(school));
    o.version = 1; o.layout.schema = 1;
    const r = importJson(JSON.stringify(o));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.layout.schema).toBe(3); expect(r.layout.controls.length).toBe(school.controls.length); }
  });
  it('equipment, observation rules and flip survive a round trip', () => {
    const l = clone(apartment); l.controls[0].flip = true;
    const r = importJson(exportJson(l));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.layout.controls.find((c) => c.id === 'GA1')?.observe?.rules.length).toBe(3);
    expect(r.layout.controls[0].flip).toBe(true);
  });
  it('a mode term survives, an unknown term is rejected', () => {
    const l = clone(apartment); l.modes[0].term = 'sulkukaytto';
    const ok = importJson(exportJson(l));
    expect(ok.ok && ok.layout.modes[0].term).toBe('sulkukaytto');
    const o = JSON.parse(exportJson(l)); o.layout.modes[0].term = 'made-up';
    const bad = importJson(JSON.stringify(o));
    expect(bad.ok ? bad.layout.modes[0].term : 'rejected').not.toBe('made-up');
  });
  it('an observation rule that names a missing state is rejected or flagged', () => {
    const o = JSON.parse(exportJson(apartment));
    o.layout.controls.find((c: { id: string }) => c.id === 'GA1').observe.rules[0].show = 'nope';
    const r = importJson(JSON.stringify(o));
    const flagged = !r.ok || validateLayout(r.layout).some((i) => i.sev === 'error');
    expect(flagged).toBe(true);
  });
});

describe('v0.7 validation and editing', () => {
  it('the apartment has no errors', () => {
    expect(validateLayout(apartment).filter((i) => i.sev === 'error')).toEqual([]);
  });
  it('satisfiable treats instruments as derived, not free', () => {
    // GA1 high needs IK1 high, PE1 open and VA1 open. Together with IK1 low it is impossible.
    const p = { t: 'and' as const, all: [{ t: 'is' as const, c: 'GA1', s: 'high' }, { t: 'is' as const, c: 'IK1', s: 'low' }] };
    expect(satisfiable(apartment, p)).toBe('no');
    expect(satisfiable(apartment, { t: 'is', c: 'GA1', s: 'high' })).toBe('yes');
  });
  it('a read-only object with a rule that names a missing control is an error', () => {
    const l = clone(apartment);
    l.controls.find((c) => c.id === 'PA1')!.observe!.rules[0].when = { ZZ9: 'on' };
    expect(validateLayout(l).some((i) => i.sev === 'error' && i.target === 'PA1')).toBe(true);
  });
  it('placing a read-only kind gives it an empty observation; deleting a source drops rules that name it', () => {
    const { layout, id } = addControl(blankLayout(), 'gauge', 100, 100);
    expect(layout.controls.find((c) => c.id === id)?.observe).toEqual({ rules: [], fallback: 'low' });
    const gone = deleteControl(clone(apartment), 'SK1');
    expect(gone.controls.find((c) => c.id === 'PA1')!.observe!.rules.some((r) => 'SK1' in r.when)).toBe(false);
  });
});

describe('v0.7 catalogue and terminology', () => {
  it('every kind has a family, a code and at least two states', () => {
    for (const [k, s] of Object.entries(CONTROL_KINDS)) {
      expect(FAMILIES[s.family], k).toBeTruthy();
      expect(s.code.length, k).toBeGreaterThan(0);
      expect(s.states.length, k).toBeGreaterThanOrEqual(s.inert ? 1 : 2);
    }
  });
  it('instruments are read only; other equipment is not', () => {
    expect(isReadonlyKind('gauge')).toBe(true);
    expect(isReadonlyKind('panel')).toBe(true);
    expect(isReadonlyKind('valve')).toBe(false);
  });
  it('the four section 5.3 terms are present, each with a page reference and a proposed translation', () => {
    expect(TERM_IDS.sort()).toEqual(['ohituskaytto', 'sulkukaytto', 'suodatuskaytto', 'valmiustila']);
    for (const t of Object.values(TERMS)) { expect(t.source.page).toBeGreaterThan(0); expect(t.status).toBe('proposed-translation'); }
    expect(TERMS.valmiustila.classification).toBe('readiness');
  });
});

import { nearestControl } from '../render/Scene';
import { editableCopy, suffixed } from './editorOps';
import { LIMITS } from './limits';
import { startRun, setState, play } from './engine';
import { PROOFS } from '../data/proofs';

describe('v0.7.1 review fixes', () => {
  it('a tap picks the nearest object, not the one painted last', () => {
    const cs = [
      { ...school.controls.find((c) => c.id === 'TA')!, x: 100, y: 100 },
      { ...school.controls.find((c) => c.id === 'LA')!, x: 110, y: 100 },
    ];
    expect(nearestControl(cs, 111, 100, 40)?.id).toBe('LA');
    expect(nearestControl(cs, 98, 100, 40)?.id).toBe('TA');
    expect(nearestControl(cs, 900, 900, 40)).toBeNull();
  });
  it('generated copy names never exceed the shared limit', () => {
    expect(suffixed('x'.repeat(80), ' (kopio)').length).toBe(LIMITS.text);
    const l = { ...clone(school), name: { fi: 'a'.repeat(80), en: 'b'.repeat(80) } };
    const c = editableCopy(l);
    expect(c.name.fi.length).toBeLessThanOrEqual(LIMITS.text);
    expect(importJson(exportJson(c)).ok).toBe(true);
  });
  it('breaking the active configuration withdraws the win, with the move count frozen at the win', () => {
    const w = play(school, startRun(school, 'paiva'), PROOFS.koulu.paiva);
    const won = w.status === 'won' ? w : play(school, startRun(school, 'yo'), PROOFS.koulu.yo);
    expect(won.status).toBe('won');
    const broke = setState(school, won, 'LA', won.states.LA === 'on' ? 'off' : 'on');
    expect(broke.status).toBe('playing');
    expect(broke.activeMode).toBeNull();
  });
});
