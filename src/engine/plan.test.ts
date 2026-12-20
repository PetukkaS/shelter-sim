import { describe, expect, it } from 'vitest';
import { blankLayout, addControl } from './editorOps';
import { exportJson, importJson } from './io';
import { validateLayout } from './validate';
import { mount, orphans, pieces, sharedBoundaries } from './walls';
import {
  calibrate, cellGroups, conflictsOf, fmtArea, fmtVolume, mergeRooms, moveSharedWall, parseDecimal, partitionAt, removeWall, restoreWall,
  roomDims, sharedWith, spaceDims, splitRoom, splitSpace, wallRange,
} from './plan';
import type { Layout, Room } from './types';
import { twoRoomFixture } from '../data/fixtures';
import { mkdirSync, writeFileSync } from 'node:fs';

const room = (id: string, x: number, y: number, w: number, h: number, extra: Partial<Room> = {}): Room => ({ id, name: { fi: id, en: id }, x, y, w, h, floor: 'concrete', ...extra });
/** Acceptance fixture: two 4 x 3 m rooms, 2.5 m high. 0.02 m per unit, so 200 x 150 units. */
const twoRooms = (): Layout => ({ ...blankLayout(), id: 'plan', scale: 0.02, height: 2.5, rooms: [room('a', 100, 100, 200, 150), room('b', 300, 100, 200, 150)] });
const keyAB = 'a|b';

describe('dimensions', () => {
  it('two 4 x 3 m rooms at 2.5 m are 12 m2 and 30 m3 each; merged 24 m2 and 60 m3; split and undo restore the original', () => {
    const l = twoRooms();
    for (const r of l.rooms) { const d = roomDims(l, r); expect(d.area).toBe(12); expect(d.volume).toBe(30); }
    const m = mergeRooms(l, 'a', 'b');
    expect(m.ok).toBe(true); if (!m.ok) return;
    const sp = m.layout.spaces![0];
    expect(spaceDims(m.layout, sp)).toMatchObject({ area: 24, volume: 60 });
    expect(m.layout.rooms).toEqual(l.rooms); // cells untouched
    const back = splitSpace(m.layout, sp.id);
    expect(back.spaces).toBeUndefined();
    expect(back.cuts).toBeUndefined();
    expect(back).toEqual(l);
    expect(pieces(back)).toEqual(pieces(l));
  });
  it('unequal heights sum per cell and report no single height', () => {
    const l = { ...twoRooms(), rooms: [room('a', 100, 100, 200, 150, { height: 2.5 }), room('b', 300, 100, 200, 150, { height: 4 })] };
    const m = mergeRooms(l, 'a', 'b'); if (!m.ok) throw new Error('merge');
    expect(spaceDims(m.layout, m.layout.spaces![0])).toEqual({ area: 24, volume: 30 + 48, height: null });
  });
  it('an uncalibrated plan reports no metric values at all', () => {
    const { scale: _s, height: _h, ...rest } = twoRooms(); void _s; void _h;
    const l = rest as Layout;
    expect(roomDims(l, l.rooms[0])).toEqual({ area: null, volume: null, height: null });
  });
  it('a calibrated plan without a height gives area but no volume', () => {
    const { height: _h, ...rest } = twoRooms(); void _h;
    const l = rest as Layout;
    expect(roomDims(l, l.rooms[0])).toMatchObject({ area: 12, volume: null });
  });
  it('parses Finnish decimal commas and rejects junk', () => {
    expect(parseDecimal('2,5')).toBe(2.5);
    expect(parseDecimal(' 2.5 ')).toBe(2.5);
    expect(parseDecimal('12')).toBe(12);
    for (const bad of ['', 'abc', '2,5,1', '1 000,5x', '-1', '2,', ',5', '1e3']) expect(parseDecimal(bad)).toBeNull();
  });
  it('formats with a decimal comma in Finnish and a point in English, with units', () => {
    expect(fmtArea(12.5, 'fi')).toBe('12,5 m²');
    expect(fmtArea(12.5, 'en')).toBe('12.5 m²');
    expect(fmtVolume(30, 'fi')).toBe('30 m³');
  });
  it('calibration from two points and a real length sets the scale', () => {
    const l = calibrate(blankLayout(), { x: 0, y: 0 }, { x: 200, y: 0 }, 4)!;
    expect(l.scale).toBeCloseTo(0.02, 9);
    expect(calibrate(blankLayout(), { x: 5, y: 5 }, { x: 5, y: 5 }, 4)).toBeNull();
    expect(calibrate(blankLayout(), { x: 0, y: 0 }, { x: 5, y: 5 }, 0)).toBeNull();
  });
});

describe('merge and split', () => {
  it('removing the wall keeps two rooms; merging adds one logical room; the wall piece is gone', () => {
    const l = twoRooms();
    expect(sharedBoundaries(l)).toHaveLength(1);
    const before = pieces(l).filter((p) => p.dir === 'v' && p.c === 300).length;
    expect(before).toBe(1);
    const cut = removeWall(l, keyAB);
    expect(pieces(cut).filter((p) => p.dir === 'v' && p.c === 300)).toHaveLength(0);
    expect(cut.rooms).toHaveLength(2);
    expect(cut.spaces).toBeUndefined();
    const m = mergeRooms(l, 'a', 'b'); if (!m.ok) throw new Error('merge');
    expect(cellGroups(m.layout).map((g) => g.length).sort()).toEqual([2]);
    expect(validateLayout(m.layout).filter((i) => i.sev === 'error')).toEqual([]);
  });
  it('restoring a wall dissolves the space that depended on it', () => {
    const m = mergeRooms(twoRooms(), 'a', 'b'); if (!m.ok) throw new Error('merge');
    const r = restoreWall(m.layout, keyAB);
    expect(r.spaces).toBeUndefined();
    expect(pieces(r).filter((p) => p.dir === 'v' && p.c === 300)).toHaveLength(1);
  });
  it('rooms that do not touch cannot be merged; a second merge of the same pair is refused', () => {
    const far = { ...twoRooms(), rooms: [room('a', 100, 100, 200, 150), room('b', 400, 100, 200, 150)] };
    expect(mergeRooms(far, 'a', 'b')).toEqual({ ok: false, error: 'no-shared' });
    const m = mergeRooms(twoRooms(), 'a', 'b'); if (!m.ok) throw new Error('merge');
    expect(mergeRooms(m.layout, 'a', 'b')).toEqual({ ok: false, error: 'same-space' });
  });
  it('an L-shaped room: three cells in one space with the sum of their areas', () => {
    const l: Layout = { ...twoRooms(), rooms: [room('a', 100, 100, 200, 150), room('b', 300, 100, 200, 150), room('c', 100, 250, 200, 150)] };
    const m1 = mergeRooms(l, 'a', 'b'); if (!m1.ok) throw new Error('m1');
    const m2 = mergeRooms(m1.layout, 'a', 'c'); if (!m2.ok) throw new Error('m2');
    expect(m2.layout.spaces).toHaveLength(1);
    expect(m2.layout.spaces![0].cells.sort()).toEqual(['a', 'b', 'c']);
    expect(spaceDims(m2.layout, m2.layout.spaces![0])).toMatchObject({ area: 36, volume: 90 });
    // restoring one wall leaves the remaining joined pair as the space
    const r = restoreWall(m2.layout, 'a|c');
    expect(r.spaces![0].cells.sort()).toEqual(['a', 'b']);
  });
  it('a T-junction: a wide cell above two cells; merging the top with one keeps the other separate', () => {
    const l: Layout = { ...twoRooms(), rooms: [room('top', 100, 100, 400, 150), room('l', 100, 250, 200, 150), room('r', 300, 250, 200, 150)] };
    const keys = sharedBoundaries(l).map((s) => s.key).sort();
    expect(keys).toEqual(['l|r', 'l|top', 'r|top']);
    const m = mergeRooms(l, 'top', 'l'); if (!m.ok) throw new Error('merge');
    expect(m.layout.spaces![0].cells.sort()).toEqual(['l', 'top']);
    expect(cellGroups(m.layout).map((g) => g.length).sort()).toEqual([1, 2]);
  });
});

describe('partition split', () => {
  it('a partition splits a cell into two rectangles that keep the area; the original id keeps the north or west part', () => {
    const l = twoRooms();
    const part = partitionAt(l, { x: 160, y: 150 }, 'v')!;
    expect(part).toEqual({ room: 'a', dir: 'v', at: 160 });
    const r = splitRoom(l, part); if (!r.ok) throw new Error('split');
    const [first, second] = [r.layout.rooms.find((x) => x.id === 'a')!, r.layout.rooms.find((x) => x.id === r.newId)!];
    expect(first).toMatchObject({ x: 100, w: 60 }); expect(second).toMatchObject({ x: 160, w: 140 });
    expect(roomDims(r.layout, first).area! + roomDims(r.layout, second).area!).toBeCloseTo(12, 6);
    expect(sharedBoundaries(r.layout).map((s) => s.key)).toContain(`a|${r.newId}`);
    // the new wall is drawn; the old outline is unchanged
    expect(pieces(r.layout).some((p) => p.dir === 'v' && p.c === 160)).toBe(true);
  });
  it('refuses a partition that would leave a sliver', () => {
    expect(partitionAt(twoRooms(), { x: 110, y: 150 }, 'v')).toBeNull();
    expect(splitRoom(twoRooms(), { room: 'a', dir: 'v', at: 110 })).toEqual({ ok: false, error: 'too-small' });
  });
  it('wall-mounted objects follow the part of the wall they sit on', () => {
    let l = twoRooms();
    const w1 = addControl(l, 'wallvent', 0, 0); l = mount(w1.layout, w1.id, { ref: 'a', edge: 'n', at: 30, side: 1 });
    const w2 = addControl(l, 'wallvent', 0, 0); l = mount(w2.layout, w2.id, { ref: 'a', edge: 'n', at: 150, side: 1 });
    const w3 = addControl(l, 'wallvent', 0, 0); l = mount(w3.layout, w3.id, { ref: 'a', edge: 'e', at: 70, side: -1 });
    const r = splitRoom(l, { room: 'a', dir: 'v', at: 160 }); if (!r.ok) throw new Error('split');
    const by = (id: string) => r.layout.controls.find((c) => c.id === id)!;
    expect(by(w1.id).anchor).toMatchObject({ ref: 'a', at: 30 });
    expect(by(w2.id).anchor).toMatchObject({ ref: r.newId, at: 150 - 60 });
    expect(by(w3.id).anchor).toMatchObject({ ref: r.newId, edge: 'e' });
    expect(orphans(r.layout)).toEqual([]);
    // positions are unchanged in the world
    for (const id of [w1.id, w2.id, w3.id]) expect({ x: by(id).x, y: by(id).y }).toEqual({ x: l.controls.find((c) => c.id === id)!.x, y: l.controls.find((c) => c.id === id)!.y });
  });
  it('a removed boundary with a neighbour follows the geometry onto both new cells', () => {
    const l = removeWall(twoRooms(), keyAB);
    const r = splitRoom(l, { room: 'a', dir: 'h', at: 175 }); if (!r.ok) throw new Error('split');
    expect(r.layout.cuts!.map((c) => [...c.rooms].sort().join('|')).sort()).toEqual(['a|b', [r.newId, 'b'].sort().join('|')].sort());
    expect(pieces(r.layout).filter((p) => p.dir === 'v' && p.c === 300)).toHaveLength(0);
  });
});

describe('move a shared wall', () => {
  it('moving the wall resizes both rooms and keeps the total', () => {
    const l = twoRooms();
    const r = moveSharedWall(l, keyAB, 340); if (!r.ok) throw new Error('move');
    const a = r.layout.rooms[0], b = r.layout.rooms[1];
    expect(a.w).toBe(240); expect(b.x).toBe(340); expect(b.w).toBe(160);
    expect(a.w + b.w).toBe(400);
    expect(sharedBoundaries(r.layout)[0].c).toBe(340);
  });
  it('refuses a move that would leave a cell too small, and reports the legal range', () => {
    expect(moveSharedWall(twoRooms(), keyAB, 120)).toEqual({ ok: false, error: 'too-small' });
    expect(wallRange(twoRooms(), keyAB)).toEqual({ min: 140, max: 460 });
  });
  it('wall-mounted objects on the moved wall move with it; objects on other walls stay', () => {
    let l = twoRooms();
    const d = addControl(l, 'wallvent', 0, 0); l = mount(d.layout, d.id, { ref: 'a', edge: 'e', at: 70, side: -1 });
    const r = moveSharedWall(l, keyAB, 340); if (!r.ok) throw new Error('move');
    const c = r.layout.controls.find((x) => x.id === d.id)!;
    expect(c.x).toBe(340);
    expect(orphans(r.layout)).toEqual([]);
  });
  it('a wall with several rooms on one side moves them all (T-junction)', () => {
    const l: Layout = { ...twoRooms(), rooms: [room('top', 100, 100, 400, 150), room('l', 100, 250, 200, 150), room('r', 300, 250, 200, 150)] };
    const r = moveSharedWall(l, 'l|r', 340); if (!r.ok) throw new Error('move');
    expect(r.moved.sort()).toEqual(['l', 'r']);
    expect(r.layout.rooms.find((x) => x.id === 'top')).toEqual(l.rooms[0]);
  });
});

describe('conflicts and obstruction', () => {
  it('deleting a wall that carries a door names the door instead of silently losing it', () => {
    let l = twoRooms();
    const d = addControl(l, 'door', 0, 0); l = mount(d.layout, d.id, { ref: 'a', edge: 'e', at: 70, side: -1 });
    expect(orphans(l)).toEqual([]);
    const cut = removeWall(l, keyAB);
    const c = conflictsOf(l, cut);
    expect(c.orphans).toEqual([d.id]);
    expect(conflictsOf(l, restoreWall(cut, keyAB)).orphans).toEqual([]);
  });
  it('relocating the door to another wall clears the conflict', () => {
    let l = twoRooms();
    const d = addControl(l, 'door', 0, 0); l = mount(d.layout, d.id, { ref: 'a', edge: 'e', at: 70, side: -1 });
    const cut = removeWall(l, keyAB);
    const moved = mount(cut, d.id, { ref: 'a', edge: 's', at: 100, side: -1 });
    expect(orphans(moved)).toEqual([]);
    expect(conflictsOf(l, moved).orphans).toEqual([]);
  });
  it('reports overlap and undersized rooms from a proposed change', () => {
    const l = twoRooms();
    const over = { ...l, rooms: [l.rooms[0], { ...l.rooms[1], x: 250 }] };
    expect(conflictsOf(l, over).overlaps).toEqual([['a', 'b']]);
    const small = { ...l, rooms: [{ ...l.rooms[0], w: 20 }, l.rooms[1]] };
    expect(conflictsOf(l, small).tooSmall).toEqual(['a']);
  });
});

describe('adjacent drawing', () => {
  it('previews the segment a new rectangle would share, per neighbour', () => {
    const l = twoRooms();
    const s = sharedWith(l, { x: 500, y: 150, w: 100, h: 200 });
    expect(s).toEqual([{ dir: 'v', c: 500, a: 150, b: 250, with: 'b' }]);
    expect(sharedWith(l, { x: 600, y: 150, w: 100, h: 200 })).toEqual([]);
  });
});

describe('persistence', () => {
  it('scale, heights, spaces and dimensions survive a JSON round trip and an unmerge after reload', () => {
    const m = mergeRooms({ ...twoRooms(), rooms: [room('a', 100, 100, 200, 150, { height: 3 }), room('b', 300, 100, 200, 150)] }, 'a', 'b'); if (!m.ok) throw new Error('merge');
    const l = { ...m.layout, openings: [{ id: 'o1', x: 120, y: 100, len: 50, dir: 'h' as const, h: 2.1, sill: 0 }] };
    const r = importJson(exportJson(l));
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.layout.scale).toBe(0.02); expect(r.layout.height).toBe(2.5); expect(r.layout.rooms[0].height).toBe(3);
    expect(r.layout.spaces).toEqual(l.spaces); expect(r.layout.openings[0]).toMatchObject({ h: 2.1, sill: 0 });
    const back = splitSpace(r.layout, r.layout.spaces![0].id);
    expect(back.cuts).toBeUndefined(); expect(back.spaces).toBeUndefined();
  });
  it('rejects a non-positive scale and a space that names a missing cell', () => {
    const l = twoRooms();
    const bad = JSON.parse(exportJson(l)); bad.layout.scale = -1;
    expect(importJson(JSON.stringify(bad)).ok).toBe(false);
    const ghost = validateLayout({ ...l, spaces: [{ id: 'tila1', name: { fi: 'x', en: 'x' }, cells: ['a', 'zzz'] }] });
    expect(ghost.some((i) => i.sev === 'error')).toBe(true);
  });
});

describe('bundled maps', () => {
  it('carry documented game dimensions and report plausible room sizes', async () => {
    const { BUNDLED } = await import('../data');
    for (const l of BUNDLED) {
      expect(l.scale, l.id).toBe(0.02);
      expect(l.height).toBeGreaterThanOrEqual(2.5);
      for (const r of l.rooms) { const d = roomDims(l, r); expect(d.area, `${l.id}/${r.id}`).toBeGreaterThan(2); expect(d.volume!).toBeLessThan(5000); }
      expect(validateLayout(l).filter((i) => i.sev === 'error')).toEqual([]);
    }
  });
});

describe('fixtures for the browser checks', () => {
  it('exports the two-room fixture when DUMP_FIXTURES2 is set', () => {
    expect(roomDims(twoRoomFixture(), twoRoomFixture().rooms[0])).toMatchObject({ area: 12, volume: 30 });
    const to = process.env.DUMP_FIXTURES2;
    if (!to) return;
    mkdirSync(to.replace(/[^/]*$/, '') || '.', { recursive: true });
    writeFileSync(to, JSON.stringify({ two: JSON.parse(exportJson(twoRoomFixture())) }));
  });
});
