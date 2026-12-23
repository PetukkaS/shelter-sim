import { describe, expect, it } from 'vitest';
import { BUNDLED } from '../data';
import { apartment } from '../data/apartment';
import { OPENING_DEFAULT, addOpeningAt, followOpenings, openingConflict, resizeOpening, snapOpening, wallRuns } from './aperture';
import { EVENT_S, eventStatus } from './devices';
import { startRun, triggerEvent } from './engine';
import { challengeFingerprint, layoutFingerprint, priorRules } from './fingerprint';
import { exportJson, importJson } from './io';
import { moveSharedWall, removeWall } from './plan';
import { base, room } from '../data/build';
import { loadSave, writeSave } from '../storage';
import type { Layout } from './types';

const two = (): Layout => base({ id: 't', name: { fi: 't', en: 't' }, world: { w: 600, h: 400 }, rooms: [room('a', 'A', 'A', 0, 0, 200, 200), room('b', 'B', 'B', 200, 0, 200, 200)], bundled: false });
const place = (l: Layout, x: number, y: number, len = OPENING_DEFAULT) => { const s = snapOpening(l, { x, y }, len, 30)!; expect(s.conflict).toBeNull(); return addOpeningAt(l, s, 'aukko1'); };

describe('Aukko snapping', () => {
  it('attaches to the nearest wall, turns with it and slides along it', () => {
    const l = two();
    expect(snapOpening(l, { x: 100, y: 8 }, 60, 30)).toMatchObject({ dir: 'h', x: 70, y: 0, conflict: null });
    expect(snapOpening(l, { x: 9, y: 100 }, 60, 30)).toMatchObject({ dir: 'v', x: 0, y: 70 });
    expect(snapOpening(l, { x: 195, y: 4 }, 60, 30)!.y).not.toBeNaN();
    expect(snapOpening(l, { x: 2, y: 195 }, 60, 30)).toMatchObject({ y: 130 }); // held short of the corner
    expect(snapOpening(l, { x: 100, y: 100 }, 60, 30)).toBeNull();
  });
  it('a shared wall gives the same opening from both rooms and both rooms stay separate', () => {
    const l = two();
    const fromA = snapOpening(l, { x: 190, y: 100 }, 60, 30), fromB = snapOpening(l, { x: 210, y: 100 }, 60, 30);
    expect(fromA).toEqual(fromB);
    const next = place(l, 190, 100);
    expect(next.rooms).toHaveLength(2);
    expect(next.cuts).toBeUndefined();
  });
  it('never straddles a wall that meets the run', () => {
    // the north edges of a and b are one line, but the shared wall meets it at x = 200
    expect(wallRuns(two()).filter((r) => r.dir === 'h' && r.c === 0).map((r) => [r.a, r.b])).toEqual([[0, 200], [200, 400]]);
  });
  it('refuses other openings, doors and equipment', () => {
    const l = place(two(), 100, 0);
    expect(snapOpening(l, { x: 110, y: 0 }, 60, 30)!.conflict).toBe('opening');
    const door = apartment.openings.find((o) => o.owner === 'PO1')!;
    expect(openingConflict(apartment, door.dir, door.dir === 'h' ? door.y : door.x, door.dir === 'h' ? door.x : door.y, 20)).toBe('equipment');
    expect(snapOpening(apartment, { x: 550, y: 60 }, 60, 30)!.conflict).toBe('equipment'); // the wall vent WV1
  });
  it('resizes about the centre and refuses a width that collides', () => {
    const l = place(two(), 100, 0);
    expect(resizeOpening(l, 'aukko1', 100)!.openings[0]).toMatchObject({ x: 50, len: 100 });
    expect(resizeOpening(l, 'aukko1', 190)).toBeNull();
  });
  it('follows a moved shared wall, stays when the wall is only removed, and survives export and import', () => {
    const l = place(two(), 200, 100);
    const moved = moveSharedWall(l, 'a|b', 240);
    expect(moved.ok).toBe(true);
    if (moved.ok) expect(followOpenings(l, moved.layout).openings[0]).toMatchObject({ x: 240, y: 70 });
    expect(followOpenings(l, removeWall(l, 'a|b')).openings).toHaveLength(1);
    const gone = { ...l, rooms: [] };
    expect(followOpenings(l, gone).openings).toHaveLength(0);
    const back = importJson(exportJson(l));
    expect(back.ok && back.layout.openings).toEqual(l.openings);
  });
});

describe('WV1 in the bundled modes', () => {
  it('every apartment mode requires the wall vent closed; no other bundled shelter has one', () => {
    for (const m of apartment.modes) expect(m.requires.WV1).toBe('closed');
    for (const l of BUNDLED.filter((b) => b !== apartment)) expect(l.controls.some((c) => c.kind === 'wallvent')).toBe(false);
  });
  it('keeps a v1.6.0 save trusted', () => {
    const mem = new Map<string, string>();
    globalThis.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } } as Storage;
    const old = priorRules(apartment)!;
    const ch = { ...startRun(old, 'sulku'), moves: 3 };
    writeSave(old, { mode: 'challenge', free: { ...startRun(old), activeMode: 'valmius' }, ch, order: ['sulku'], idx: 0, refCol: null, done: ['sulku'] });
    expect(layoutFingerprint(old)).not.toBe(layoutFingerprint(apartment));
    expect(challengeFingerprint(old, old.challenges[0])).not.toBe(challengeFingerprint(apartment, apartment.challenges[0]));
    const s = loadSave(apartment)!;
    expect(s.dropped).toEqual([]);
    expect(s.blob.free.activeMode).toBe('valmius');
    expect(s.blob.ch?.moves).toBe(3);
  });
});

describe('Vastavirtaustesti timeline', () => {
  it('counts down, recovers and can be started again', () => {
    const run = triggerEvent(apartment, startRun(apartment));
    const t0 = run.reverseAt!;
    expect(eventStatus(apartment.controls, t0, null, false).phase).toBe('idle');
    expect(eventStatus(apartment.controls, t0 + 2000, t0, false)).toEqual({ phase: 'active', left: EVENT_S - 2 });
    expect(eventStatus(apartment.controls, t0 + EVENT_S * 1000, t0, true).phase).toBe('recovery');
    expect(eventStatus(apartment.controls, t0 + EVENT_S * 1000, t0, false).phase).toBe('done');
  });
});
