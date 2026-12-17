import { beforeEach, describe, expect, it } from 'vitest';
import { school as apartment } from '../data/legacy/school';
import { LEGACY_PROOFS } from '../data/legacy/proofs';
import { play, startRun, meterMoving, tick, STEP_MS } from './engine';
import { challengeFingerprint, layoutFingerprint } from './fingerprint';
import { exportJson, importJson, roundTrips } from './io';
import { LIMITS } from './limits';
import { blankLayout, editableCopy } from './editorOps';
import { getUser, listUser, loadDraft, loadSave, putUser, saveDraft, writeSave } from '../storage';
import type { Layout } from './types';

class MemStore {
  m = new Map<string, string>(); full = false;
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { if (this.full) throw new Error('QuotaExceededError'); this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}
let store: MemStore;
beforeEach(() => { store = new MemStore(); (globalThis as unknown as { localStorage: MemStore }).localStorage = store; });

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const L = (): Layout => clone(apartment);
const won = (l: Layout) => play(l, startRun(l, 'yo'), LEGACY_PROOFS[l.id].yo);

describe('names and shared limits', () => {
  const named = (n: number): Layout => ({ ...editableCopy(L()), name: { fi: 'x'.repeat(n), en: 'x'.repeat(n) } });
  it('80 characters save and reload, 81 are rejected without touching the old save', () => {
    const ok = named(LIMITS.text);
    expect(putUser(ok)).toEqual({ ok: true });
    expect(getUser(ok.id)?.name.fi.length).toBe(80);
    const long = { ...ok, name: { fi: 'y'.repeat(81), en: 'y'.repeat(81) } };
    expect(putUser(long).ok).toBe(false);
    expect(getUser(ok.id)?.name.fi).toBe('x'.repeat(80));
    expect(listUser()[0].name).toBe('x'.repeat(80));
  });
  it('an English name over the limit cannot be silently altered by a save', () => {
    const l = { ...named(10), name: { fi: 'abc', en: 'e'.repeat(81) } };
    expect(roundTrips(l).ok).toBe(false);
    expect(putUser(l).ok).toBe(false);
  });
  it('a full disk reports failure and leaves the old layout readable', () => {
    const a = named(5);
    expect(putUser(a).ok).toBe(true);
    store.full = true;
    const r = putUser({ ...a, name: { fi: 'changed', en: 'changed' } });
    expect(r.ok).toBe(false);
    expect(getUser(a.id)?.name.fi).toBe('x'.repeat(5));
  });
  it('too many rooms is a validation error and is refused by the store', () => {
    const l = named(5);
    l.rooms = Array.from({ length: LIMITS.rooms + 1 }, (_, i) => ({ id: `r${i}`, name: { fi: 'r', en: 'r' }, x: 0, y: 0, w: 50, h: 50, floor: 'concrete' as const }));
    expect(putUser(l).ok).toBe(false);
  });
  it('every limit the editor offers parses back', () => {
    const l = blankLayout();
    l.name = { fi: 'a'.repeat(80), en: 'a'.repeat(80) };
    l.groups = [{ id: 'g1', name: { fi: 'g'.repeat(80), en: 'g'.repeat(80) } }];
    expect(importJson(exportJson(l)).ok).toBe(true);
  });
});

describe('draft storage', () => {
  it('stores in the export envelope and still reads the pre-v0.6 bare layout', () => {
    const l = blankLayout();
    expect(saveDraft(l).ok).toBe(true);
    expect(loadDraft().layout?.id).toBe(l.id);
    store.setItem('shelter-sim:v1:draft', JSON.stringify(l));
    expect(loadDraft().layout?.id).toBe(l.id);
  });
  it('keeps unreadable draft text instead of deleting it', () => {
    store.setItem('shelter-sim:v1:draft', '{"broken":');
    const d = loadDraft();
    expect(d.layout).toBeNull();
    expect(d.recovered).toBe('{"broken":');
    expect(store.getItem('shelter-sim:v1:draft-unreadable')).toBe('{"broken":');
  });
});

describe('save versioning against layout definitions', () => {
  it('round trips a current save', () => {
    const l = L();
    const r = won(l);
    expect(r.status).toBe('won');
    writeSave(l, { mode: 'challenge', free: startRun(l), ch: r, order: ['yo'], idx: 0, refCol: 'ilta' });
    const s = loadSave(l)!;
    expect(s.blob.ch?.status).toBe('won');
    expect(s.blob.mode).toBe('challenge');
    expect(s.blob.refCol).toBe('ilta');
    expect(s.dropped).toEqual([]);
  });
  it('cosmetic edits keep the run: names, positions, artwork and rooms', () => {
    const l = L();
    const r = won(l);
    writeSave(l, { mode: 'challenge', free: startRun(l), ch: r, order: ['yo'], idx: 0, refCol: null });
    const edited = L();
    edited.name = { fi: 'Uusi nimi', en: 'New name' };
    edited.controls[0].x += 40; edited.controls[0].name = { fi: 'Muu', en: 'Other' };
    edited.rooms[0].x += 10; edited.decor.pop();
    edited.modes[0].name = { fi: 'Muu', en: 'Other' };
    expect(layoutFingerprint(edited)).toBe(layoutFingerprint(l));
    const s = loadSave(edited)!;
    expect(s.blob.ch?.status).toBe('won');
    expect(s.blob.ch?.activeMode).toBe('yo');
  });
  it('changing a mode requirement clears the victory, active mode, milestones and meter but keeps valid object states', () => {
    const l = L();
    const r = won(l);
    expect(r.latched.tauko).toBe(true);
    writeSave(l, { mode: 'challenge', free: startRun(l), ch: r, order: ['yo'], idx: 0, refCol: 'yo' });
    const edited = L();
    edited.modes.find((m) => m.id === 'yo')!.requires.LA = 'on'; // same IDs, different rules
    const s = loadSave(edited)!;
    expect(s.dropped).toContain('rules');
    expect(s.blob.ch?.status).toBe('playing');
    expect(s.blob.ch?.activeMode).toBe('paiva'); // restarted challenge starts from its own start mode
    expect(s.blob.ch?.latched).toEqual({});
    expect(s.blob.ch?.meters.calm).toBe(0);
    expect(s.blob.refCol).toBe('yo');
  });
  it('a changed challenge definition restarts only that challenge', () => {
    const l = L();
    const r = won(l);
    writeSave(l, { mode: 'challenge', free: startRun(l), ch: r, order: ['yo'], idx: 0, refCol: null });
    const edited = L();
    edited.challenges[0].meter = { ...edited.challenges[0].meter!, threshold: 60 };
    expect(challengeFingerprint(edited, edited.challenges[0])).not.toBe(challengeFingerprint(l, l.challenges[0]));
    const s = loadSave(edited)!;
    expect(s.blob.ch?.status).toBe('playing');
  });
  it('removing a challenge, a mode or an object clears references to it', () => {
    const l = L();
    writeSave(l, { mode: 'challenge', free: { ...startRun(l), requestedMode: 'yo' }, ch: won(l), order: ['yo', 'ilta'], idx: 1, refCol: 'yo' });
    const edited = L();
    edited.challenges = edited.challenges.filter((c) => c.id !== 'yo');
    edited.modes = edited.modes.filter((m) => m.id !== 'yo');
    edited.controls = edited.controls.filter((c) => c.id !== 'LA');
    for (const m of edited.modes) delete m.requires.LA;
    const s = loadSave(edited)!;
    expect(s.blob.ch).toBeNull();
    expect(s.blob.free.requestedMode).toBeNull();
    expect(s.blob.refCol).toBeNull();
    expect(s.blob.order).toEqual(['ilta', 'paiva']); // challenges absent from the saved order are appended
    expect(s.blob.idx).toBe(1);
    expect(s.blob.free.states.LA).toBeUndefined();
  });
  it('v0.5 saves (no version, no fingerprint) load safely: states kept, victory and meter dropped', () => {
    const l = L();
    const r = won(l);
    // exactly what v0.5 wrote
    store.setItem('shelter-sim:v1:save:' + l.id, JSON.stringify({ mode: 'challenge', free: { ...startRun(l), states: { ...startRun(l).states, LA: 'on' } }, ch: r, order: ['yo', 'ilta', 'paiva'], idx: 0, refCol: 'ilta' }));
    const s = loadSave(l)!;
    expect(s.migrated).toBe(true);
    expect(s.blob.free.states.LA).toBe('on');
    expect(s.blob.ch?.status).toBe('playing');
    expect(s.blob.ch?.meters.calm).toBe(0);
    expect(s.blob.mode).toBe('challenge');
    expect(s.blob.refCol).toBe('ilta');
  });
  it('a layout with no challenges never restores challenge mode', () => {
    const l = L(); l.challenges = [];
    store.setItem('shelter-sim:v1:save:' + l.id, JSON.stringify({ mode: 'challenge', free: startRun(l), ch: null, order: ['yo'], idx: 3, refCol: null }));
    const s = loadSave(l)!;
    expect(s.blob.mode).toBe('free');
    expect(s.blob.ch).toBeNull();
    expect(s.blob.idx).toBe(0);
  });
  it('corrupt saves are ignored, not thrown', () => {
    const l = L();
    for (const bad of ['', 'null', '[]', '{"free":3}', '{"free":{"states":5}}', '{']) { store.setItem('shelter-sim:v1:save:' + l.id, bad); expect(loadSave(l)).toBeNull(); }
  });
});

describe('idle frames', () => {
  it('meterMoving is false when nothing would change, so no state update is needed', () => {
    const l = L();
    const r = startRun(l, 'yo');
    expect(meterMoving(l, r)).toBe(false); // goal not held, meter at 0
    const w = won(l);
    expect(meterMoving(l, { ...w, meters: { calm: 100 } })).toBe(false);
    expect(meterMoving(l, { ...w, meters: { calm: 50 } })).toBe(true);
    expect(tick(l, w, STEP_MS).simMs).toBe(w.simMs + STEP_MS);
  });
});

describe('v0.7.1 storage recovery', () => {
  it('a v0.5 named shelter (bare layout, no envelope) still opens', () => {
    const l = blankLayout();
    store.setItem('shelter-sim:v1:user:' + l.id, JSON.stringify(l));
    expect(getUser(l.id)?.id).toBe(l.id);
  });
  it('an unreadable draft stays in place when the backup cannot be written, and the text is returned', () => {
    store.setItem('shelter-sim:v1:draft', '{broken');
    const orig = store.setItem.bind(store);
    store.setItem = (k: string, v: string) => { if (k.endsWith('draft-unreadable')) throw new Error('quota'); orig(k, v); };
    const d = loadDraft();
    store.setItem = orig;
    expect(d.recovered).toBe('{broken');
    expect(store.getItem('shelter-sim:v1:draft')).toBe('{broken');
  });
});
