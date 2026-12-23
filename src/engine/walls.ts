// Wall geometry. One function turns rooms, free walls, shared-boundary cuts and openings into the wall pieces that are
// drawn, hit-tested and used to anchor wall-mounted objects. Rendering and editing share it, so what you see is what
// you can click.
import { CONTROL_KINDS } from './kinds';
import type { BoundaryCut, Control, Edge, Layout, Room } from './types';

export const WALL_T = 8;

export interface Piece {
  dir: 'h' | 'v';
  /** Fixed coordinate (y for horizontal, x for vertical). */
  c: number;
  a: number; b: number;
  /** The end is a real wall end (room corner or wall end) and is drawn with a square cap; gap ends are butt. */
  extA: boolean; extB: boolean;
}
interface Src { dir: 'h' | 'v'; c: number; a: number; b: number; ref: string; edge?: Edge }

/** Every straight wall source: four edges per room and each axis-aligned free wall. */
export function sources(l: Layout): Src[] {
  const out: Src[] = [];
  for (const r of l.rooms) {
    out.push({ dir: 'h', c: r.y, a: r.x, b: r.x + r.w, ref: r.id, edge: 'n' });
    out.push({ dir: 'h', c: r.y + r.h, a: r.x, b: r.x + r.w, ref: r.id, edge: 's' });
    out.push({ dir: 'v', c: r.x, a: r.y, b: r.y + r.h, ref: r.id, edge: 'w' });
    out.push({ dir: 'v', c: r.x + r.w, a: r.y, b: r.y + r.h, ref: r.id, edge: 'e' });
  }
  for (const w of l.walls) {
    if (w.y1 === w.y2) out.push({ dir: 'h', c: w.y1, a: Math.min(w.x1, w.x2), b: Math.max(w.x1, w.x2), ref: w.id });
    else if (w.x1 === w.x2) out.push({ dir: 'v', c: w.x1, a: Math.min(w.y1, w.y2), b: Math.max(w.y1, w.y2), ref: w.id });
  }
  return out.filter((s) => s.b > s.a);
}

export interface Shared { key: string; rooms: [string, string]; dir: 'h' | 'v'; c: number; a: number; b: number }

/** Boundaries where two rooms have coincident edges, one entry per room pair (the overlapping range only). */
export function sharedBoundaries(l: Layout): Shared[] {
  const out: Shared[] = [];
  for (let i = 0; i < l.rooms.length; i++) for (let j = i + 1; j < l.rooms.length; j++) {
    const A = l.rooms[i], B = l.rooms[j];
    const [p, q] = A.id < B.id ? [A, B] : [B, A];
    const key = `${p.id}|${q.id}`;
    const tryPair = (u: Room, v: Room) => {
      if (u.x + u.w === v.x) { const a = Math.max(u.y, v.y), b = Math.min(u.y + u.h, v.y + v.h); if (b > a) return { dir: 'v' as const, c: v.x, a, b }; }
      if (u.y + u.h === v.y) { const a = Math.max(u.x, v.x), b = Math.min(u.x + u.w, v.x + v.w); if (b > a) return { dir: 'h' as const, c: v.y, a, b }; }
      return null;
    };
    const s = tryPair(A, B) ?? tryPair(B, A);
    if (s) out.push({ key, rooms: [p.id, q.id], ...s });
  }
  return out;
}

const gapsOf = (l: Layout, dir: 'h' | 'v', c: number, withOpenings: boolean): [number, number][] => {
  const gaps: [number, number][] = [];
  const sh = sharedBoundaries(l);
  for (const cut of l.cuts ?? []) {
    const s = sh.find((x) => x.key === [...cut.rooms].sort().join('|'));
    if (!s || s.dir !== dir || s.c !== c) continue;
    const a = Math.max(cut.a, s.a), b = Math.min(cut.b, s.b);
    if (b > a) gaps.push([a, b]);
  }
  if (withOpenings) for (const o of l.openings) {
    if (o.dir === dir && (dir === 'h' ? o.y : o.x) === c) gaps.push([dir === 'h' ? o.x : o.y, (dir === 'h' ? o.x : o.y) + o.len]);
  }
  return gaps;
};

/** Merge coincident and overlapping segments on each line into single pieces, then cut out gaps. */
export function pieces(l: Layout, withOpenings = true): Piece[] {
  const byLine = new Map<string, { dir: 'h' | 'v'; c: number; iv: { a: number; b: number }[] }>();
  for (const s of sources(l)) {
    const k = `${s.dir}:${s.c}`;
    const e = byLine.get(k) ?? { dir: s.dir, c: s.c, iv: [] };
    e.iv.push({ a: s.a, b: s.b }); byLine.set(k, e);
  }
  const out: Piece[] = [];
  for (const { dir, c, iv } of byLine.values()) {
    iv.sort((p, q) => p.a - q.a);
    const merged: { a: number; b: number }[] = [];
    for (const v of iv) { const last = merged[merged.length - 1]; if (last && v.a <= last.b) last.b = Math.max(last.b, v.b); else merged.push({ ...v }); }
    let segs = merged.map((m) => ({ a: m.a, b: m.b, extA: true, extB: true }));
    for (const [g0, g1] of gapsOf(l, dir, c, withOpenings).sort((p, q) => p[0] - q[0])) {
      const next: typeof segs = [];
      for (const s of segs) {
        if (g1 <= s.a || g0 >= s.b) { next.push(s); continue; }
        if (g0 > s.a) next.push({ a: s.a, b: g0, extA: s.extA, extB: false });
        if (g1 < s.b) next.push({ a: g1, b: s.b, extA: false, extB: s.extB });
      }
      segs = next;
    }
    for (const s of segs) out.push({ dir, c, ...s });
  }
  return out;
}

/** Is there wall (ignoring openings, honouring shared-wall removal) at this point of a line? */
export function wallAt(l: Layout, dir: 'h' | 'v', c: number, pos: number): boolean {
  return pieces(l, false).some((p) => p.dir === dir && p.c === c && pos >= p.a - 0.5 && pos <= p.b + 0.5);
}

/* ------------------------------------------------------------------------------ anchoring */
export interface WallSnap {
  x: number; y: number; dir: 'h' | 'v';
  /** Position along the wall, from its start. */
  at: number;
  ref: string; edge?: Edge;
  /** Which way the object's inside faces: 1 toward +x/+y, -1 toward -x/-y. */
  side: 1 | -1;
  /** Distance from the pointer, in world units. */
  d: number;
}

/**
 * Nearest wall to a point. `axis` limits the search to horizontal or vertical walls when given. The pointer's side of
 * the wall chooses the facing unless `flip` reverses it. Positions snap to `step` along the wall.
 */
export function snapToWall(l: Layout, p: { x: number; y: number }, opt: { axis?: 'h' | 'v'; tol: number; flip?: boolean; step?: number; half?: number }): WallSnap | null {
  let best: WallSnap | null = null;
  const half = opt.half ?? 0;
  for (const s of sources(l)) {
    if (opt.axis && s.dir !== opt.axis) continue;
    const along = s.dir === 'h' ? p.x : p.y, across = s.dir === 'h' ? p.y : p.x;
    const d = Math.abs(across - s.c);
    if (d > opt.tol) continue;
    let pos = Math.min(Math.max(along, s.a + half), s.b - half);
    if (opt.step) pos = Math.round(pos / opt.step) * opt.step;
    if (pos < s.a + half - 0.5 || pos > s.b - half + 0.5) continue;
    if (!wallAt(l, s.dir, s.c, pos)) continue;
    const dd = Math.hypot(along - pos, d);
    // On the common edge of a room and one drawn inside it, the inner room is the one that touches the wall.
    const inner = best !== null && dd === best.d && best.dir === s.dir && best.edge === s.edge && !!s.edge && isInside(l, s.ref, best.ref);
    if (best && dd >= best.d && !inner) continue;
    const toward = across >= s.c ? 1 : -1;
    // Pointer on the inner side keeps that side; a room edge prefers facing into its own room when the pointer is on the wall line.
    const side = (opt.flip ? -toward : toward) as 1 | -1;
    best = { x: s.dir === 'h' ? pos : s.c, y: s.dir === 'h' ? s.c : pos, dir: s.dir, at: pos - s.a, ref: s.ref, edge: s.edge, side, d: dd };
  }
  return best;
}

const isInside = (l: Layout, a: string, b: string): boolean => { const p = l.rooms.find((r) => r.id === a), q = l.rooms.find((r) => r.id === b); return !!p && !!q && p.x >= q.x && p.y >= q.y && p.x + p.w <= q.x + q.w && p.y + p.h <= q.y + q.h && p.w * p.h < q.w * q.h; };

/** Object rotation for a wall of this direction and facing (the leaf of a door swings toward its inside). */
export const rotFor = (dir: 'h' | 'v', side: 1 | -1): 0 | 90 | 180 | 270 => (dir === 'h' ? (side === 1 ? 180 : 0) : (side === 1 ? 90 : 270));

/** Aperture width of a wall-mounted kind (0: no opening in the wall). */
export const apertureOf = (c: Control): number => CONTROL_KINDS[c.kind].aperture ?? 0;

/** World position of an anchor, or null when its wall no longer exists. */
export function anchorPos(l: Layout, a: NonNullable<Control['anchor']>): { x: number; y: number; dir: 'h' | 'v' } | null {
  const r = l.rooms.find((x) => x.id === a.ref);
  if (r && a.edge) {
    const len = a.edge === 'n' || a.edge === 's' ? r.w : r.h;
    const at = Math.min(Math.max(a.at, 0), len);
    if (a.edge === 'n') return { x: r.x + at, y: r.y, dir: 'h' };
    if (a.edge === 's') return { x: r.x + at, y: r.y + r.h, dir: 'h' };
    if (a.edge === 'w') return { x: r.x, y: r.y + at, dir: 'v' };
    return { x: r.x + r.w, y: r.y + at, dir: 'v' };
  }
  const w = l.walls.find((x) => x.id === a.ref);
  if (w) {
    if (w.y1 === w.y2) return { x: Math.min(w.x1, w.x2) + a.at, y: w.y1, dir: 'h' };
    if (w.x1 === w.x2) return { x: w.x1, y: Math.min(w.y1, w.y2) + a.at, dir: 'v' };
  }
  return null;
}

/** Re-derive position, rotation and owned opening of every anchored object from its wall. Pure. */
export function syncAnchors(l: Layout): Layout {
  if (!l.controls.some((c) => c.anchor)) return l;
  let changed = false;
  let openings = l.openings;
  const controls = l.controls.map((c) => {
    if (!c.anchor) return c;
    const pos = anchorPos(l, c.anchor);
    if (!pos) return c;
    const rot = rotFor(pos.dir, c.anchor.side);
    const ap = apertureOf(c);
    const x = Math.round(pos.x), y = Math.round(pos.y);
    if (ap > 0) {
      const o = { id: ownedId(c.id), x: pos.dir === 'h' ? Math.round(pos.x - ap / 2) : x, y: pos.dir === 'h' ? y : Math.round(pos.y - ap / 2), len: ap, dir: pos.dir, owner: c.id };
      const old = openings.find((q) => q.owner === c.id);
      if (!old || old.x !== o.x || old.y !== o.y || old.len !== o.len || old.dir !== o.dir) {
        openings = old ? openings.map((q) => (q.owner === c.id ? { ...o, id: q.id } : q)) : [...openings, o];
        changed = true;
      }
    }
    if (c.x === x && c.y === y && c.rot === rot) return c;
    changed = true;
    return { ...c, x, y, rot };
  });
  return changed ? { ...l, controls, openings } : l;
}
export const ownedId = (cid: string) => `op-${cid}`;

/** Wall-mounted objects whose wall is gone (deleted wall or room, removed shared boundary). */
export function orphans(l: Layout): string[] {
  const out: string[] = [];
  for (const c of l.controls) {
    if (!c.anchor) continue;
    const pos = anchorPos(l, c.anchor);
    if (!pos || !wallAt(l, pos.dir, pos.dir === 'h' ? pos.y : pos.x, pos.dir === 'h' ? pos.x : pos.y)) out.push(c.id);
  }
  return out;
}

/** Explicit detach: the object stays where it is, flagged unresolved, and its owned opening is removed with the wall. */
export function detach(l: Layout, ids: string[]): Layout {
  const set = new Set(ids);
  return {
    ...l,
    controls: l.controls.map((c) => { if (!set.has(c.id)) return c; const { anchor: _a, ...r } = c; return { ...r, unresolved: true }; }),
    openings: l.openings.filter((o) => !(o.owner && set.has(o.owner))),
  };
}

/** Corrected sides belong to one wall and one facing: turning the object swaps them, another wall starts afresh. */
function carrySides(c: Control, to: Pick<WallSnap, 'ref' | 'edge' | 'side'>): Control {
  if (!c.sides || !c.anchor || (c.anchor.ref === to.ref && c.anchor.edge === to.edge && c.anchor.side === to.side)) return c;
  const { sides, ...rest } = c;
  if (c.anchor.ref !== to.ref || c.anchor.edge !== to.edge) return rest;
  return { ...rest, sides: { ...(sides.back !== undefined ? { front: sides.back } : {}), ...(sides.front !== undefined ? { back: sides.front } : {}) } };
}

/** Anchor a control to a wall snap and give it its opening. One undoable result. */
export function mount(l: Layout, cid: string, snap: Pick<WallSnap, 'ref' | 'edge' | 'at' | 'side'>): Layout {
  const controls = l.controls.map((c) => { if (c.id !== cid) return c; const { unresolved: _u, ...r } = carrySides(c, snap); return { ...r, anchor: { ref: snap.ref, ...(snap.edge ? { edge: snap.edge } : {}), at: snap.at, side: snap.side } }; });
  return syncAnchors({ ...l, controls });
}

/** Would an opening of `len` centred at this point overlap another opening (ignoring one owner)? */
export function apertureClash(l: Layout, dir: 'h' | 'v', x: number, y: number, len: number, ignoreOwner?: string): boolean {
  const c = dir === 'h' ? y : x, p = dir === 'h' ? x : y;
  const a0 = p - len / 2, a1 = p + len / 2;
  return l.openings.some((o) => {
    if (o.owner && o.owner === ignoreOwner) return false;
    if (o.dir !== dir || (dir === 'h' ? o.y : o.x) !== c) return false;
    const o0 = dir === 'h' ? o.x : o.y;
    return a0 < o0 + o.len && a1 > o0;
  });
}

export type { BoundaryCut };
/** Remove the whole shared boundary of two rooms (both rooms, names and areas stay). Returns the layout unchanged when nothing is shared. */
export function removeShared(l: Layout, key: string, id: string): Layout {
  const s = sharedBoundaries(l).find((x) => x.key === key);
  if (!s) return l;
  const cuts = (l.cuts ?? []).filter((c) => [...c.rooms].sort().join('|') !== key);
  // The whole shared range is removed, however long it becomes later: the range is clipped to the current boundary.
  return { ...l, cuts: [...cuts, { id, rooms: s.rooms, a: -5000, b: 20000 }] };
}
export function restoreShared(l: Layout, key: string): Layout {
  const cuts = (l.cuts ?? []).filter((c) => [...c.rooms].sort().join('|') !== key);
  return { ...l, ...(cuts.length ? { cuts } : { cuts: undefined }) };
}
export const sharedCut = (l: Layout, key: string): boolean => (l.cuts ?? []).some((c) => [...c.rooms].sort().join('|') === key);
