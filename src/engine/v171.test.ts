import { describe, expect, it } from 'vitest';
import { BUNDLED } from '../data';
import { room } from '../data/build';
import { addOpeningAt, snapOpening } from './aperture';
import { airflows, roomReadings, topology } from './atmosphere';
import { addControl, blankLayout, editableCopy } from './editorOps';
import { startRun, tick } from './engine';
import { exportJson, importJson, roundTrips } from './io';
import { divideRooms, settleEdit } from './partition';
import { mergeRooms, moveSharedWall, partitionAt, roomDims, splitRoom, splitSpace } from './plan';
import { validateLayout } from './validate';
import { mount, snapToWall } from './walls';
import { deviceVolumes, zoneGraph } from './zones';
import type { Control, ControlKind, Layout, Room, Run, Wall } from './types';

/* The same calls the editor makes: snap, add, mount, settle. */
const plan = (rooms: Room[], walls: Wall[] = []): Layout => ({ ...blankLayout(), id: 't', scale: 0.02, height: 2.5, leakage: 0, rooms, walls });
const edit = (l: Layout, f: (l: Layout) => Layout): Layout => settleEdit(l, f(l));
const place = (l: Layout, x: number, y: number, kind: ControlKind = 'relief'): { l: Layout; id: string } => {
  const s = snapToWall(l, { x, y }, { tol: 36, step: 5, half: 0 })!;
  const r = addControl(l, kind, s.x, s.y);
  return { l: settleEdit(l, mount(r.layout, r.id, s)), id: r.id };
};
const dev = (l: Layout, id: string): Control => l.controls.find((c) => c.id === id)!;
const joins = (l: Layout, id: string) => { const v = deviceVolumes(l, dev(l, id)); return [v.connects, ...[v.front?.id, v.back?.id].sort()]; };
const warnings = (l: Layout, id: string) => validateLayout(l).filter((i) => i.target === id).map((i) => i.msg.fi);
const SAME = /sama tila/;
const drawWall = (l: Layout, x1: number, y1: number, x2: number, y2: number, id = 'seina1') => edit(l, (q) => ({ ...q, walls: [...q.walls, { id, x1, y1, x2, y2 }] }));
const A = room('a', 'A', 'A', 0, 0, 200, 200), B = room('b', 'B', 'B', 200, 0, 200, 200), BIG = room('a', 'A', 'A', 0, 0, 400, 300);
/** Air passes from one room to the other through the device alone. */
const passes = (l: Layout, id: string, from: string, to: string) => {
  const c = dev(l, id), v = deviceVolumes(l, c), turned = v.front!.id === from ? l : edit(l, (q) => mount(q, id, { ...c.anchor!, side: -c.anchor!.side as 1 | -1 }));
  let r: Run = startRun(turned); r = { ...r, air: { p: { ...r.air!.p, [from]: 150 } } };
  const f = airflows(turned, r).find((k) => k.id === id)!;
  expect(f).toMatchObject({ from, to }); expect(f.lps).toBeGreaterThan(1);
  const later = roomReadings(turned, tick(turned, r, 20_000));
  expect(later.find((q) => q.id === to)!.pressurePa).toBeGreaterThan(5);
};

describe('v1.7.1: wall devices join the two volumes beside them', () => {
  it('shared wall: two rooms, no duct, no warning, and air passes', () => {
    const { l, id } = place(plan([A, B]), 197, 100);
    expect(joins(l, id)).toEqual(['internal', 'a', 'b']); expect(warnings(l, id)).toEqual([]);
    expect(l.net!.edges).toEqual([]);
    passes(l, id, 'a', 'b'); passes(l, id, 'b', 'a');
  });
  it('exterior wall: one room and the outside', () => {
    const { l, id } = place(plan([A, B]), 5, 100);
    expect(joins(l, id)).toEqual(['exterior', 'a', 'out']); expect(warnings(l, id)).toEqual([]);
  });
  it('reported fault: a wall drawn across a room gives each side its own volume', () => {
    const l0 = drawWall(plan([BIG]), 150, 0, 150, 300);
    expect(l0.rooms.map((r) => [r.id, r.x, r.w])).toEqual([['a', 0, 150], ['huone1', 150, 250]]);
    expect(l0.walls).toEqual([]); // it is now the shared wall
    const { l, id } = place(l0, 147, 100);
    expect(joins(l, id)).toEqual(['internal', 'a', 'huone1']); expect(warnings(l, id)).toEqual([]);
    passes(l, id, 'a', 'huone1');
  });
  it('a device mounted on the free wall first is carried over when the wall gets to divide', () => {
    const l0 = drawWall(plan([BIG]), 150, 0, 150, 200);
    const p = place(l0, 147, 100);
    expect(deviceVolumes(p.l, dev(p.l, p.id)).connects).toBe('same-space');
    expect(warnings(p.l, p.id).some((m) => SAME.test(m))).toBe(true); // legitimate: air passes round the end of the wall
    const l = edit(p.l, (q) => ({ ...q, walls: q.walls.map((w) => ({ ...w, y2: 300 })) }));
    expect(joins(l, p.id)).toEqual(['internal', 'a', 'huone1']); expect(warnings(l, p.id)).toEqual([]);
    expect([dev(l, p.id).x, dev(l, p.id).y]).toEqual([150, 100]);
  });
  it('walls that close off a corner make an L-shaped room and a small one', () => {
    const l = drawWall(drawWall(plan([BIG]), 100, 0, 100, 120), 0, 120, 100, 120, 'seina2');
    const g = zoneGraph(l);
    expect(g.zones).toHaveLength(2);
    expect(g.zones.map((z) => z.area).sort((x, y) => x! - y!)).toEqual([4.8, 43.2]);
    const p = place(l, 97, 60);
    expect(deviceVolumes(p.l, dev(p.l, p.id)).connects).toBe('internal');
    expect(validateLayout(p.l).filter((i) => i.sev === 'error')).toEqual([]);
    expect(roundTrips(p.l)).toEqual({ ok: true });
  });
  it('a room drawn inside another one is a volume of its own, in any order', () => {
    const inner = room('b', 'B', 'B', 200, 0, 100, 100);
    for (const rooms of [[BIG, inner], [inner, BIG]]) {
      const { l, id } = place(plan(rooms), 203, 50);
      expect(joins(l, id)).toEqual(['internal', 'a', 'b']); expect(warnings(l, id)).toEqual([]);
      expect(roomDims(l, BIG).area).toBeCloseTo((400 * 300 - 100 * 100) * 0.0004, 9);
      const t = topology(l), i = (z: string) => t.index.get(z)!;
      expect(t.nodes[i('a')].volume + t.nodes[i('b')].volume).toBeCloseTo(48 * 2.5, 6);
      expect([t.exterior[i('a')], t.exterior[i('b')]]).toEqual([(1400 - 100) * 0.02, 100 * 0.02]);
      passes(l, id, 'a', 'b');
      expect(joins(...Object.values(place(l, 250, 3)) as [Layout, string])).toEqual(['exterior', 'b', 'out']);
    }
  });
  it('an inner room that spans the outer one divides it in two', () => {
    const l = edit(plan([BIG]), (q) => ({ ...q, rooms: [...q.rooms, room('b', 'B', 'B', 150, 0, 100, 300)] }));
    expect(zoneGraph(l).zones.map((z) => z.area)).toEqual([18, 18, 12]);
  });
  it('rooms that overlap slightly keep the edge owner on its own side', () => {
    const l0 = plan([room('b', 'B', 'B', 180, 0, 200, 200), A]);
    const { l, id } = place(l0, 201, 100);
    expect(joins(l, id)).toEqual(['internal', 'a', 'b']);
  });
  it('exactly at a wall joint the two rooms behind it are told apart from the outside', () => {
    const l0 = plan([A, room('b', 'B', 'B', 200, 0, 200, 100), room('c', 'C', 'C', 200, 100, 200, 100)]);
    const at = place(l0, 197, 100), beside = place(l0, 197, 90);
    expect(deviceVolumes(at.l, dev(at.l, at.id)).connects).toBe('ambiguous');
    expect(joins(beside.l, beside.id)).toEqual(['internal', 'a', 'b']);
  });
});

describe('v1.7.1: topology through editor operations', () => {
  const start = () => place(plan([A, B]), 197, 50);
  it('partition tool', () => {
    const l0 = plan([BIG]), r = splitRoom(l0, partitionAt(l0, { x: 150, y: 100 }, 'v')!);
    if (!r.ok) throw new Error(r.error);
    const { l, id } = place(settleEdit(l0, r.layout), 150, 100);
    expect(joins(l, id)).toEqual(['internal', 'a', r.newId].sort((x, y) => (x === 'internal' ? -1 : y === 'internal' ? 1 : x < y ? -1 : 1)));
  });
  it('an opening keeps two rooms; the device beside it still joins them', () => {
    const { l: l0, id } = start();
    const l = edit(l0, (q) => addOpeningAt(q, snapOpening(q, { x: 200, y: 140 }, 60, 36)!, 'aukko1'));
    expect(zoneGraph(l).zones.map((z) => z.id)).toEqual(['a', 'b']); expect(joins(l, id)).toEqual(['internal', 'a', 'b']);
    // an opening in a drawn wall does not undo the division either
    const w = drawWall(plan([BIG]), 150, 0, 150, 300), o = edit(w, (q) => addOpeningAt(q, snapOpening(q, { x: 150, y: 150 }, 60, 36)!, 'aukko1'));
    expect(zoneGraph(o).zones).toHaveLength(2); expect(zoneGraph(o).links).toHaveLength(1);
  });
  it('merging makes one volume, also round a third room, and splitting restores two', () => {
    // a | b above, c below both: merge a-c and b-c, the wall a|b stays
    const l0 = plan([A, B, room('c', 'C', 'C', 0, 200, 400, 100)]);
    const p = place(l0, 197, 100);
    const m = mergeRooms(p.l, 'a', 'c'); if (!m.ok) throw new Error(m.error);
    const one = settleEdit(p.l, m.layout); expect(joins(one, p.id)[0]).toBe('internal');
    const n = mergeRooms(one, 'b', 'c'); if (!n.ok) throw new Error(n.error);
    const all = settleEdit(one, n.layout);
    expect(zoneGraph(all).zones).toHaveLength(1);
    expect(deviceVolumes(all, dev(all, p.id)).connects).toBe('same-space');
    expect(warnings(all, p.id).some((x) => SAME.test(x))).toBe(true);
    expect(topology(all).links.some((k) => k.id === p.id)).toBe(false);
    const back = settleEdit(all, splitSpace(all, n.spaceId));
    expect(joins(back, p.id)).toEqual(['internal', 'a', 'b']); expect(warnings(back, p.id)).toEqual([]);
  });
  it('moving, turning and resizing', () => {
    const { l: l0, id } = start();
    const moved = moveSharedWall(l0, 'a|b', 240); if (!moved.ok) throw new Error(moved.error);
    const l1 = settleEdit(l0, moved.layout); expect(dev(l1, id).x).toBe(240); expect(joins(l1, id)).toEqual(['internal', 'a', 'b']);
    const c = dev(l1, id), l2 = edit(l1, (q) => mount(q, id, { ...c.anchor!, side: -c.anchor!.side as 1 | -1 }));
    expect(deviceVolumes(l2, dev(l2, id)).front!.id).toBe(deviceVolumes(l1, c).back!.id);
    const l3 = edit(l2, (q) => ({ ...q, rooms: q.rooms.map((r) => ({ ...r, y: 60 })) }));
    expect(dev(l3, id).y).toBe(110); expect(joins(l3, id)).toEqual(['internal', 'a', 'b']);
    const s = snapToWall(l3, { x: 3, y: 160 }, { tol: 36, step: 5 })!;
    expect(joins(edit(l3, (q) => mount(q, id, s)), id)).toEqual(['exterior', 'a', 'out']);
  });
  it('corrected sides turn with the device and do not follow it to another wall', () => {
    const { l: l0, id } = start();
    const l1 = edit(l0, (q) => ({ ...q, controls: q.controls.map((c) => (c.id === id ? { ...c, sides: { front: 'a', back: 'b' } } : c)) })), c = dev(l1, id);
    expect(dev(mount(l1, id, { ...c.anchor!, side: -c.anchor!.side as 1 | -1 }), id).sides).toEqual({ front: 'b', back: 'a' });
    const l2 = mount(l1, id, snapToWall(l1, { x: 100, y: 3 }, { tol: 36 })!);
    expect(dev(l2, id).sides).toBeUndefined(); expect(joins(l2, id)).toEqual(['exterior', 'a', 'out']);
  });
  it('export, import and a second settle change nothing', () => {
    const { l, id } = place(drawWall(plan([BIG]), 150, 0, 150, 300), 147, 100);
    const r = importJson(exportJson(l)); if (!r.ok) throw new Error(r.error);
    expect(joins(r.layout, id)).toEqual(joins(l, id));
    expect(topology(r.layout).links.map((k) => [k.id, k.a, k.b])).toEqual(topology(l).links.map((k) => [k.id, k.a, k.b]));
    expect(settleEdit(l, l)).toBe(l);
  });
  it('the bundled shelters are not touched', () => {
    for (const b of BUNDLED) { const l = editableCopy(b); expect(divideRooms(l)).toBe(l); }
  });
});
