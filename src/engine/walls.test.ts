import { describe, expect, it } from 'vitest';
import { addControl, blankLayout, deleteControl } from './editorOps';
import { exportJson, importJson } from './io';
import { apertureClash, detach, mount, orphans, pieces, removeShared, restoreShared, rotFor, sharedBoundaries, snapToWall, syncAnchors, wallAt } from './walls';
import type { Layout } from './types';

const two = (): Layout => ({
  ...blankLayout(),
  rooms: [
    { id: 'A', name: { fi: 'A', en: 'A' }, x: 0, y: 0, w: 200, h: 200, floor: 'concrete' },
    { id: 'B', name: { fi: 'B', en: 'B' }, x: 200, y: 0, w: 200, h: 200, floor: 'concrete' },
  ],
});
const len = (l: Layout, dir: 'h' | 'v', c: number) => pieces(l).filter((p) => p.dir === dir && p.c === c).reduce((s, p) => s + p.b - p.a, 0);

describe('wall pieces', () => {
  it('coincident room edges are one boundary', () => {
    const l = two();
    expect(sharedBoundaries(l)).toHaveLength(1);
    expect(pieces(l).filter((p) => p.dir === 'v' && p.c === 200)).toHaveLength(1);
  });
  it('removing the shared wall keeps both rooms and only deletes that range', () => {
    const l = removeShared(two(), 'A|B', 'cut1');
    expect(l.rooms).toHaveLength(2);
    expect(len(l, 'v', 200)).toBe(0);
    expect(len(l, 'h', 0)).toBe(400);
    expect(len(l, 'v', 0)).toBe(200);
  });
  it('partial overlap: only the shared part is removed, the rest stays', () => {
    const l = two(); l.rooms[1] = { ...l.rooms[1], y: 100, h: 200 };
    const s = sharedBoundaries(l)[0];
    expect([s.a, s.b]).toEqual([100, 200]);
    const cut = removeShared(l, 'A|B', 'cut1');
    expect(len(cut, 'v', 200)).toBe(200); // A's lower-free part 0..100 and B's part 200..300
  });
  it('restoring brings the wall back and openings that were already there stay', () => {
    let l = two(); l = { ...l, openings: [{ id: 'o1', x: 200, y: 80, len: 40, dir: 'v' }] };
    expect(len(l, 'v', 200)).toBe(160);
    const cut = removeShared(l, 'A|B', 'c1');
    expect(len(cut, 'v', 200)).toBe(0);
    const back = restoreShared(cut, 'A|B');
    expect(len(back, 'v', 200)).toBe(160);
    expect(back.openings).toHaveLength(1);
  });
  it('the cut follows when both rooms are resized (keyed by room pair)', () => {
    const cut = removeShared(two(), 'A|B', 'c1');
    const grown: Layout = { ...cut, rooms: [{ ...cut.rooms[0], w: 260 }, { ...cut.rooms[1], x: 260, w: 140 }] };
    expect(len(grown, 'v', 260)).toBe(0);
    expect(len(grown, 'v', 200)).toBe(0);
    const tall: Layout = { ...cut, rooms: [{ ...cut.rooms[0], h: 300 }, { ...cut.rooms[1], h: 300 }] };
    expect(len(tall, 'v', 200)).toBe(0);
  });
  it('openings are gaps, not painted rectangles', () => {
    const l = { ...two(), openings: [{ id: 'o', x: 50, y: 0, len: 60, dir: 'h' as const }] };
    expect(len(l, 'h', 0)).toBe(400 - 60);
    expect(wallAt(l, 'h', 0, 80)).toBe(true); // base wall still there for anchoring
  });
});

describe('wall mounting', () => {
  const door = (l: Layout) => { const r = addControl(l, 'door', 0, 0, 0); return { l: r.layout, id: r.id }; };
  it('snaps to a wall, keeps the pointer side and picks rotation from the facing', () => {
    const l = two();
    const s1 = snapToWall(l, { x: 100, y: 10 }, { tol: 20, step: 5, half: 30 })!;
    expect([s1.dir, s1.y, s1.side, s1.ref, s1.edge]).toEqual(['h', 0, 1, 'A', 'n']);
    expect(rotFor(s1.dir, s1.side)).toBe(180);
    const s2 = snapToWall(l, { x: 100, y: -10 }, { tol: 20, step: 5, half: 30 })!;
    expect(s2.side).toBe(-1);
    expect(snapToWall(l, { x: 100, y: 10 }, { tol: 20, flip: true })!.side).toBe(-1);
    expect(snapToWall(l, { x: 100, y: 100 }, { tol: 20 })).toBeNull();
  });
  it('mounting creates an owned opening; moving the room moves both', () => {
    let { l, id } = door(two());
    l = mount(l, id, { ref: 'A', edge: 'n', at: 100, side: 1 });
    expect(l.openings.filter((o) => o.owner === id)).toHaveLength(1);
    expect(len(l, 'h', 0)).toBe(400 - 60);
    l = syncAnchors({ ...l, rooms: l.rooms.map((r) => (r.id === 'A' ? { ...r, y: 50, h: 150 } : r)) });
    const d = l.controls.find((c) => c.id === id)!;
    expect(d.y).toBe(50);
    expect(l.openings.find((o) => o.owner === id)!.y).toBe(50);
  });
  it('resizing both adjoining rooms keeps a door on the shared boundary attached to its room edge', () => {
    let { l, id } = door(two());
    l = mount(l, id, { ref: 'A', edge: 'e', at: 100, side: 1 });
    l = syncAnchors({ ...l, rooms: [{ ...l.rooms[0], w: 260 }, { ...l.rooms[1], x: 260, w: 140 }] });
    expect(l.controls.find((c) => c.id === id)!.x).toBe(260);
    expect(orphans(l)).toEqual([]);
  });
  it('rejects overlapping apertures but allows the same owner to move', () => {
    let { l, id } = door(two());
    l = mount(l, id, { ref: 'A', edge: 'n', at: 100, side: 1 });
    expect(apertureClash(l, 'h', 110, 0, 60)).toBe(true);
    expect(apertureClash(l, 'h', 110, 0, 60, id)).toBe(false);
    expect(apertureClash(l, 'h', 190, 0, 60)).toBe(false);
  });
  it('removing the shared wall orphans a door on it; detach keeps it unresolved and restores the wall', () => {
    let { l, id } = door(two());
    l = mount(l, id, { ref: 'A', edge: 'e', at: 100, side: 1 });
    const cut = removeShared(l, 'A|B', 'c1');
    expect(orphans(cut)).toEqual([id]);
    const det = detach(cut, [id]);
    expect(det.controls.find((c) => c.id === id)).toMatchObject({ unresolved: true });
    expect(det.controls.find((c) => c.id === id)!.anchor).toBeUndefined();
    expect(det.openings.some((o) => o.owner === id)).toBe(false);
  });
  it('deleting a mounted door restores the old wall; unowned openings are untouched', () => {
    let { l, id } = door({ ...two(), openings: [{ id: 'free', x: 300, y: 0, len: 40, dir: 'h' }] });
    l = mount(l, id, { ref: 'A', edge: 'n', at: 100, side: 1 });
    const before = len(l, 'h', 0);
    l = deleteControl(l, id);
    expect(len(l, 'h', 0)).toBe(before + 60);
    expect(l.openings.map((o) => o.id)).toEqual(['free']);
  });
  it('deleting the room orphans its doors', () => {
    let { l, id } = door(two());
    l = mount(l, id, { ref: 'A', edge: 'n', at: 100, side: 1 });
    expect(orphans({ ...l, rooms: l.rooms.filter((r) => r.id !== 'A') })).toEqual([id]);
  });
  it('anchors, cuts and owned openings survive export and import; free doors carry no group', () => {
    let { l, id } = door(two());
    l = mount(l, id, { ref: 'A', edge: 'n', at: 100, side: -1 });
    l = removeShared(l, 'A|B', 'c1');
    const r = importJson(exportJson(l));
    expect(r.ok).toBe(true);
    if (r.ok) {
      const d = r.layout.controls.find((c) => c.id === id)!;
      expect(d.anchor).toEqual({ ref: 'A', edge: 'n', at: 100, side: -1 });
      expect(d.group).toBeUndefined();
      expect(r.layout.groups).toHaveLength(0);
      expect(r.layout.cuts).toHaveLength(1);
      expect(r.layout.openings.find((o) => o.owner === id)).toBeTruthy();
    }
  });
});
