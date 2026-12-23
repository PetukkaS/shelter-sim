/**
 * Enclosed parts of a room. A free wall (Seinä) or a room drawn inside another one can divide a room into parts that no
 * longer touch. Every part is an air volume of its own, so the plan has to hold it as a room of its own. `divideRooms`
 * finds such rooms and splits them into rectangular cells. Pure geometry, no React, no DOM.
 */
import { followOpenings } from './aperture';
import { growWorld } from './editorOps';
import { LIMITS } from './limits';
import { followNet } from './netOps';
import { allIds, cellGroups, containsRoom, nextId, pairKey, syncSpaces } from './plan';
import { WALL_T, anchorPos, pieces, sharedBoundaries, sources, syncAnchors } from './walls';
import { roomsAt } from './wallconn';
import type { Anchor, BoundaryCut, Control, Layout, Room, Wall } from './types';

/** A wall that ends this close to another wall closes the gap: the drawn walls touch. */
const CLOSES = WALL_T;
/** Smallest side of a generated cell, world units (the file format accepts no less). */
const MIN_SIDE = 10;

interface Rect { x: number; y: number; w: number; h: number }
interface Seg { dir: 'h' | 'v'; c: number; a: number; b: number }
const segOf = (w: Wall): Seg | null => (w.x1 === w.x2 ? { dir: 'v', c: w.x1, a: Math.min(w.y1, w.y2), b: Math.max(w.y1, w.y2) }
  : w.y1 === w.y2 ? { dir: 'h', c: w.y1, a: Math.min(w.x1, w.x2), b: Math.max(w.x1, w.x2) } : null);

/** The parts of a room that walls and inner rooms keep apart, each as rectangles. One part = nothing to split. */
function partsOf(l: Layout, r: Room): Rect[][] {
  const x1 = r.x + r.w, y1 = r.y + r.h;
  const segs = l.walls.map(segOf).filter((s): s is Seg => !!s && (s.dir === 'v' ? s.c > r.x && s.c < x1 && s.b > r.y && s.a < y1 : s.c > r.y && s.c < y1 && s.b > r.x && s.a < x1));
  const inner = l.rooms.filter((q) => containsRoom(r, q));
  if (!segs.length && !inner.length) return [];
  const line = (lo: number, hi: number, vs: number[]) => [...new Set([lo, hi, ...vs.filter((v) => v > lo && v < hi)])].sort((a, b) => a - b);
  const xs = line(r.x, x1, [...segs.flatMap((s) => (s.dir === 'v' ? [s.c] : [s.a, s.b])), ...inner.flatMap((q) => [q.x, q.x + q.w])]);
  const ys = line(r.y, y1, [...segs.flatMap((s) => (s.dir === 'h' ? [s.c] : [s.a, s.b])), ...inner.flatMap((q) => [q.y, q.y + q.h])]);
  const nx = xs.length - 1, ny = ys.length - 1;
  const mx = (i: number) => (xs[i] + xs[i + 1]) / 2, my = (j: number) => (ys[j] + ys[j + 1]) / 2;
  const free = (i: number, j: number) => !inner.some((q) => mx(i) > q.x && mx(i) < q.x + q.w && my(j) > q.y && my(j) < q.y + q.h);
  const wall = (dir: 'h' | 'v', c: number, at: number) => segs.some((s) => s.dir === dir && s.c === c && at > s.a - CLOSES && at < s.b + CLOSES);
  const part = Array.from({ length: ny }, () => new Array<number>(nx).fill(-1));
  let n = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (part[j][i] >= 0 || !free(i, j)) continue;
    const queue: [number, number][] = [[i, j]]; part[j][i] = n;
    while (queue.length) {
      const [a, b] = queue.pop()!;
      const go = (p: number, q: number, shut: boolean) => { if (p >= 0 && q >= 0 && p < nx && q < ny && !shut && part[q][p] < 0 && free(p, q)) { part[q][p] = n; queue.push([p, q]); } };
      go(a - 1, b, wall('v', xs[a], my(b))); go(a + 1, b, wall('v', xs[a + 1], my(b)));
      go(a, b - 1, wall('h', ys[b], mx(a))); go(a, b + 1, wall('h', ys[b + 1], mx(a)));
    }
    n++;
  }
  if (n < 2) return [];
  // Horizontal runs of one part, stacked while they keep the same width.
  const out: Rect[][] = Array.from({ length: n }, () => []);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = part[j][i]; if (k < 0 || (i > 0 && part[j][i - 1] === k)) continue;
    let e = i; while (e + 1 < nx && part[j][e + 1] === k) e++;
    const x = xs[i], w = xs[e + 1] - xs[i], y = ys[j], h = ys[j + 1] - ys[j];
    const above = out[k].find((q) => q.x === x && q.w === w && q.y + q.h === y);
    if (above) above.h += h; else out[k].push({ x, y, w, h });
  }
  return out;
}

const onEdge = (cell: Room, s: { dir: 'h' | 'v'; c: number }, at: number, edge?: Anchor['edge']): Pick<Anchor, 'ref' | 'edge' | 'at'> | null => {
  for (const q of sources({ rooms: [cell], walls: [] } as unknown as Layout)) if (q.dir === s.dir && q.c === s.c && at >= q.a && at <= q.b && (!edge || q.edge === edge)) return { ref: cell.id, edge: q.edge, at: at - q.a };
  return null;
};

function divide(l: Layout, r: Room, parts: Rect[][]): Layout | null {
  if (parts.flat().some((q) => q.w < MIN_SIDE || q.h < MIN_SIDE) || l.rooms.length - 1 + parts.flat().length > LIMITS.rooms) return null;
  const used = allIds(l);
  const fresh = (prefix: string) => { const id = nextId(used, prefix); used.add(id); return id; };
  // The first part keeps the room's identity; the others are named after it.
  const { occupants, ...bare } = r;
  const cells: Room[][] = parts.map((p, k) => p.map((q, i) => ({ ...bare, ...q, ...(k === 0 && i === 0 && occupants !== undefined ? { occupants } : {}), id: k === 0 && i === 0 ? r.id : fresh('huone'), name: k === 0 ? r.name : { fi: `${r.name.fi} ${k + 1}`.slice(-LIMITS.text), en: `${r.name.en} ${k + 1}`.slice(-LIMITS.text) } })));
  const all = cells.flat();
  let next: Layout = { ...l, rooms: l.rooms.flatMap((q) => (q.id === r.id ? all : [q])) };
  const touching = sharedBoundaries(next);
  const cuts: BoundaryCut[] = [];
  for (const c of l.cuts ?? []) {
    if (!c.rooms.includes(r.id)) { cuts.push(c); continue; }
    const partner = c.rooms[0] === r.id ? c.rooms[1] : c.rooms[0];
    for (const q of all) if (touching.some((s) => s.key === pairKey(q.id, partner))) cuts.push({ ...c, id: fresh('leikkaus'), rooms: [q.id, partner] });
  }
  for (const p of cells) for (const s of touching) if (p.some((q) => q.id === s.rooms[0]) && p.some((q) => q.id === s.rooms[1])) cuts.push({ id: fresh('leikkaus'), rooms: s.rooms, a: -5000, b: 20000 });
  if (cuts.length > LIMITS.cuts) return null;
  const spaces = (l.spaces ?? []).map((s) => (s.cells.includes(r.id) ? { ...s, cells: [...new Set([...s.cells, ...all.map((q) => q.id)])] } : s));
  next = syncSpaces({ ...next, cuts: cuts.length ? cuts : undefined, spaces: spaces.length ? spaces : undefined });
  for (const p of cells) {
    if (p.length < 2 || next.spaces?.some((s) => s.cells.includes(p[0].id))) continue;
    const group = cellGroups(next).find((g) => g.includes(p[0].id))!;
    next = { ...next, spaces: [...(next.spaces ?? []), { id: fresh('tila'), name: p[0].name, cells: group }] };
  }

  const move = (c: Control): Control => {
    const pos = c.anchor?.ref === r.id && c.anchor.edge ? anchorPos(l, c.anchor) : null;
    if (!c.anchor || !pos) return c;
    const s = { dir: pos.dir, c: pos.dir === 'h' ? pos.y : pos.x }, at = pos.dir === 'h' ? pos.x : pos.y;
    for (const q of all) { const to = onEdge(q, s, at, c.anchor.edge); if (to) return { ...c, anchor: { ...c.anchor, ...to } }; }
    return c;
  };
  return { ...next, controls: next.controls.map(move) };
}

/**
 * Give every enclosed part of a room its own room. Returns the same object when nothing is divided. The wall that divides
 * becomes the shared wall of the new rooms, and what was mounted on it stays where it is.
 */
export function divideRooms(l: Layout): Layout {
  let next = l;
  for (const r of l.rooms) {
    const parts = partsOf(l, r);
    if (parts.length > 1) next = divide(next, r, parts) ?? next;
  }
  if (next === l) return l;
  // A free wall that now lies wholly on room edges says nothing more than they do.
  const drop = next.walls.filter((w) => {
    const s = segOf(w); if (!s || !l.rooms.some((r) => (s.dir === 'v' ? s.c > r.x && s.c < r.x + r.w && s.b > r.y && s.a < r.y + r.h : s.c > r.y && s.c < r.y + r.h && s.b > r.x && s.a < r.x + r.w))) return false;
    return pieces({ ...next, walls: next.walls.filter((q) => q !== w) }, false).some((p) => p.dir === s.dir && p.c === s.c && p.a <= s.a && p.b >= s.b);
  });
  const gone = new Set(drop.map((w) => w.id)), old = next;
  const ids = new Set(old.rooms.map((r) => r.id)), kept = new Set(l.rooms.filter((r) => old.rooms.includes(r)).map((r) => r.id));
  const controls = old.controls.map((c0) => {
    let c = c0;
    if (c.anchor && gone.has(c.anchor.ref)) {
      const pos = anchorPos(old, c.anchor)!, s = { dir: pos.dir, c: pos.dir === 'h' ? pos.y : pos.x }, at = pos.dir === 'h' ? pos.x : pos.y;
      for (const q of old.rooms) { const to = onEdge(q, s, at); if (to) { c = { ...c, anchor: { ...c.anchor!, ...to } }; break; } }
    }
    // A correction that names a divided room is taken from the part that now lies on that side.
    if (c.sides && [c.sides.front, c.sides.back].some((v) => v !== undefined && v !== 'out' && ids.has(v) && !kept.has(v))) {
      const pos = c.anchor && anchorPos(old, c.anchor);
      const fix = (v: string | undefined, k: number) => {
        if (v === undefined || v === 'out' || kept.has(v) || !pos) return v;
        const d = 10 * k * c.anchor!.side; return roomsAt(old, pos.x + (pos.dir === 'v' ? d : 0), pos.y + (pos.dir === 'h' ? d : 0))[0];
      };
      const front = fix(c.sides.front, 1), back = fix(c.sides.back, -1), { sides: _s, ...rest } = c; void _s;
      c = front === undefined && back === undefined ? rest : { ...rest, sides: { ...(front !== undefined ? { front } : {}), ...(back !== undefined ? { back } : {}) } };
    }
    return c;
  });
  return syncAnchors({ ...old, walls: old.walls.filter((w) => !gone.has(w.id)), controls });
}

/** What the editor stores after an edit: openings, ducts, wall-mounted objects, merged rooms and enclosed parts all follow it. */
export function settleEdit(before: Layout, next: Layout): Layout {
  return growWorld(divideRooms(syncSpaces(syncAnchors(followNet(before, followOpenings(before, next))))));
}
