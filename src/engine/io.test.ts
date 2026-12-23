import { describe, expect, it } from 'vitest';
import { BUNDLED } from '../data';
import { PROOFS } from '../data/proofs';
import { addControl, addOpening, blankLayout, deleteControl, duplicateItem, editableCopy, renameControl } from './editorOps';
import { play, startRun } from './engine';
import { exportJson, importJson, parseLayout } from './io';
import type { Layout } from './types';
import { satisfiable, validateChallenge, validateLayout } from './validate';

describe('JSON round trip', () => {
  for (const l of BUNDLED) {
    it(`${l.id} exports and re-imports identically and still wins its proofs`, () => {
      const r = importJson(exportJson(l));
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const { bundled, ...orig } = l;
      void bundled;
      expect(JSON.parse(JSON.stringify(r.layout))).toEqual(JSON.parse(JSON.stringify(orig)));
      for (const c of r.layout.challenges) {
        const run = play(r.layout, startRun(r.layout, c.id), PROOFS[l.id][c.id]);
        expect(run.status).toBe('won');
      }
    });
    it(`${l.id} has no validation errors`, () => {
      expect(validateLayout(l).filter((i) => i.sev === 'error')).toEqual([]);
    });
  }
});

describe('safe rejection of invalid input', () => {
  const good = JSON.parse(exportJson(BUNDLED[0]));
  const mut = (f: (x: typeof good) => void) => { const c = JSON.parse(JSON.stringify(good)); f(c); return JSON.stringify(c); };
  const cases: [string, string][] = [
    ['not json', 'nope'],
    ['wrong format', JSON.stringify({ format: 'other', version: 1, layout: {} })],
    ['future version', mut((x) => { x.version = 10; })],
    ['unknown control kind', mut((x) => { x.layout.controls[0].kind = 'script'; })],
    ['bad id characters', mut((x) => { x.layout.controls[0].id = '<img onerror=1>'; })],
    ['non-finite coordinates', mut((x) => { x.layout.controls[0].x = 'NaN'; })],
    ['executable-looking predicate', mut((x) => { x.layout.challenges[0].extra = { t: 'eval', code: 'alert(1)' }; })],
    ['too many rooms', mut((x) => { x.layout.rooms = Array.from({ length: 100 }, (_, i) => ({ ...x.layout.rooms[0], id: `r${i}` })); })],
    ['missing world', mut((x) => { delete x.layout.world; })],
  ];
  for (const [name, text] of cases) it(`rejects: ${name}`, () => { expect(importJson(text).ok).toBe(false); });
  it('drops unknown extra fields instead of keeping them', () => {
    const r = importJson(mut((x) => { x.layout.controls[0].onclick = 'alert(1)'; x.layout.evil = true; }));
    expect(r.ok).toBe(true);
    if (r.ok) { expect('onclick' in r.layout.controls[0]).toBe(false); expect('evil' in r.layout).toBe(false); }
  });
  it('parseLayout throws on garbage', () => { expect(() => parseLayout(5)).toThrow(); });
});

describe('editor operations and validation', () => {
  it('blank layout is valid apart from missing rooms', () => {
    const l = blankLayout();
    expect(validateLayout(l).some((i) => i.sev === 'error')).toBe(true);
  });
  it('duplicate of a bundled example is a separate editable layout', () => {
    const c = editableCopy(BUNDLED[0]);
    expect(c.id).not.toBe(BUNDLED[0].id);
    expect(c.bundled).toBeUndefined();
    c.controls[0].x = 1;
    expect(BUNDLED[0].controls[0].x).not.toBe(1);
  });
  const build = (): Layout => {
    let l = blankLayout();
    l.rooms.push({ id: 'h1', name: { fi: 'A', en: 'A' }, x: 100, y: 100, w: 300, h: 200, floor: 'concrete' });
    for (let i = 0; i < 3; i++) l = addControl(l, 'switch', 150 + i * 60, 150).layout;
    l.modes = [{ id: 'a', name: { fi: 'A', en: 'A' }, requires: { KT1: 'on', KT2: 'off' } }, { id: 'b', name: { fi: 'B', en: 'B' }, requires: { KT1: 'off', KT3: 'on' } }];
    return l;
  };
  it('assigns stable unique ids', () => {
    const l = build();
    expect(l.controls.map((c) => c.id)).toEqual(['KT1', 'KT2', 'KT3']);
    expect(validateLayout(l).filter((i) => i.sev === 'error')).toEqual([]);
  });
  it('flags missing references, invalid states and duplicate ids', () => {
    const l = build();
    l.modes[0].requires.GHOST = 'on';
    l.modes[1].requires.KT1 = 'sideways';
    l.controls[2].id = 'KT1';
    const msgs = validateLayout(l).map((i) => i.msg.en).join('|');
    expect(msgs).toMatch(/missing control GHOST/);
    expect(msgs).toMatch(/cannot be in state "sideways"/);
    expect(msgs).toMatch(/already used/);
  });
  it('detects impossible constraints and already-solved starts', () => {
    const l = build();
    const impossible = { id: 'x', title: { fi: 'x', en: 'x' }, start: {}, startMode: null, target: 'a', extra: { t: 'is' as const, c: 'KT1', s: 'off' } };
    l.challenges = [impossible];
    expect(validateChallenge(l, impossible).some((i) => /contradict/.test(i.msg.en))).toBe(true);
    const solved = { id: 'y', title: { fi: 'y', en: 'y' }, start: { KT1: 'on', KT2: 'off' }, startMode: null, target: 'a' };
    expect(validateChallenge(l, solved).some((i) => /already solved/.test(i.msg.en))).toBe(true);
    const fine = { id: 'z', title: { fi: 'z', en: 'z' }, start: { KT1: 'on', KT2: 'on' }, startMode: 'b', target: 'a' };
    expect(validateChallenge(l, fine)).toEqual([]);
    expect(satisfiable(l, { t: 'mode', m: 'a' })).toBe('yes');
    expect(satisfiable(l, { t: 'mode', m: 'a' }, 1)).toBe('unknown');
  });
  it('rename and delete keep mechanical references consistent', () => {
    let l = build();
    l = renameControl(l, 'KT1', 'MAIN');
    expect(l.modes[0].requires.MAIN).toBe('on');
    l = deleteControl(l, 'MAIN');
    expect(l.modes[0].requires.MAIN).toBeUndefined();
    expect(l.controls.length).toBe(2);
  });
  it('duplicates and adds openings on room edges', () => {
    const l = build();
    expect(duplicateItem(l, 'control', 'KT1')?.layout.controls.length).toBe(4);
    const o = addOpening(l, 250, 101, 10);
    expect(o?.layout.openings.length).toBe(1);
    expect(addOpening(l, 250, 200, 10)).toBeNull();
  });
});
