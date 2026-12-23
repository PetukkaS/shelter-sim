// Plan operations (v1.5): rectangular cells, logical rooms (spaces) made of cells, partition splits, shared-wall
// moves, conflict preview and physical dimensions. Pure functions on Layout. No React, no DOM.
//
// Model. A room is still one axis-aligned rectangle (a "cell"). Two cells that touch share a boundary (walls.ts).
// Removing that boundary keeps both cells. A *space* is a named logical room that groups cells whose shared
// boundaries are removed. A merge therefore changes only `cuts` and `spaces`, and a split restores the wall.
import { orphans, sharedBoundaries, removeShared, restoreShared, syncAnchors } from './walls';
import type { Shared } from './walls';
import type { Layout, Room, Space } from './types';

export const MIN_CELL = 40;
/** Game dimensions of the bundled maps (see docs/SIMULATION.md). A world unit is 2 cm; rooms are 2.5 m high unless stated. */
export const BUNDLED_SCALE = 0.02;
export const BUNDLED_HEIGHT = 2.5;

/* ---------------------------------------------------------------------------------------------- dimensions */
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
export const isCalibrated = (l: Layout): boolean => typeof l.scale === 'number' && l.scale > 0;
/** Metres per world unit, or null while the plan is uncalibrated. */
export const metresPerUnit = (l: Layout): number | null => (isCalibrated(l) ? (l.scale as number) : null);
export const roomHeightOf = (l: Layout, r: Room): number | null => r.height ?? l.height ?? null;
export interface Dims { area: number | null; volume: number | null; height: number | null }
const none: Dims = { area: null, volume: null, height: null };

/** Is room `b` drawn wholly inside room `a`? */
export const containsRoom = (a: Room, b: Room): boolean => a !== b && b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h && b.w * b.h < a.w * a.h;
/** Floor of a room in square world units, without the rooms drawn inside it. */
export function floorUnits(l: Layout, r: Room): number {
  const inner = l.rooms.filter((q) => containsRoom(r, q));
  if (!inner.length) return r.w * r.h;
  const line = (vs: number[]) => [...new Set(vs)].sort((a, b) => a - b);
  const xs = line(inner.flatMap((q) => [q.x, q.x + q.w])), ys = line(inner.flatMap((q) => [q.y, q.y + q.h]));
  let taken = 0;
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
    const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
    if (inner.some((q) => x > q.x && x < q.x + q.w && y > q.y && y < q.y + q.h)) taken += (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]);
  }
  return r.w * r.h - taken;
}

export function roomDims(l: Layout, r: Room): Dims {
  const s = metresPerUnit(l); if (s === null) return none;
  const area = r6(floorUnits(l, r) * s * s);
  const h = roomHeightOf(l, r);
  return { area, height: h, volume: h === null ? null : r6(area * h) };
}
/** Area and volume of a logical room. The volume sums each cell with its own height. */
export function spaceDims(l: Layout, sp: Space): Dims {
  const cells = sp.cells.map((id) => l.rooms.find((r) => r.id === id)).filter((r): r is Room => !!r);
  const ds = cells.map((r) => roomDims(l, r));
  if (!ds.length || ds.some((d) => d.area === null)) return none;
  const area = r6(ds.reduce((a, d) => a + (d.area as number), 0));
  const vol = ds.some((d) => d.volume === null) ? null : r6(ds.reduce((a, d) => a + (d.volume as number), 0));
  const hs = new Set(ds.map((d) => d.height));
  return { area, volume: vol, height: hs.size === 1 ? ds[0].height : null };
}
/** Dimensions of a cell as the player sees it: its logical room when merged, else the cell itself. */
export const spaceOf = (l: Layout, roomId: string): Space | undefined => (l.spaces ?? []).find((s) => s.cells.includes(roomId));
export function visibleDims(l: Layout, r: Room): { name: string; dims: Dims; merged: boolean } {
  const sp = spaceOf(l, r.id);
  return sp ? { name: sp.id, dims: spaceDims(l, sp), merged: true } : { name: r.id, dims: roomDims(l, r), merged: false };
}

/** Finnish decimal input: accepts "2,5" and "2.5". Returns null for anything else (no thousands separators, no units). */
export function parseDecimal(s: string): number | null {
  const t = s.trim().replace(/\s+/g, '');
  if (!/^\d+([.,]\d+)?$/.test(t)) return null;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
export function fmtNum(n: number, lang: 'fi' | 'en', digits = 1): string {
  const s = (Math.round(n * 10 ** digits) / 10 ** digits).toFixed(digits).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return lang === 'fi' ? s.replace('.', ',') : s;
}
export const fmtArea = (n: number, lang: 'fi' | 'en') => `${fmtNum(n, lang)} m²`;
export const fmtVolume = (n: number, lang: 'fi' | 'en') => `${fmtNum(n, lang)} m³`;
export const fmtLen = (n: number, lang: 'fi' | 'en') => `${fmtNum(n, lang, 2)} m`;

/** Calibration: two points of the plan and the real distance between them in metres. */
export function calibrate(l: Layout, a: { x: number; y: number }, b: { x: number; y: number }, metres: number): Layout | null {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  if (!(d > 0) || !(metres > 0)) return null;
  return { ...l, scale: r6(metres / d) };
}

/** Wall length of a segment in metres, or null while uncalibrated. */
export const lengthM = (l: Layout, units: number): number | null => { const s = metresPerUnit(l); return s === null ? null : r6(units * s); };

/* ---------------------------------------------------------------------------------------------- spaces */
export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
/** Is this boundary removed over its whole length? (A partial removal does not join the two cells.) */
export function fullyCut(l: Layout, s: Shared): boolean {
  return (l.cuts ?? []).some((c) => pairKey(c.rooms[0], c.rooms[1]) === s.key && c.a <= s.a && c.b >= s.b);
}
/** Pairs of cells joined by a removed boundary. */
export function joinedPairs(l: Layout): [string, string][] {
  return sharedBoundaries(l).filter((s) => fullyCut(l, s)).map((s) => s.rooms);
}
/** Connected components of cells over removed boundaries. Every cell appears in exactly one. */
export function cellGroups(l: Layout): string[][] {
  const parent = new Map(l.rooms.map((r) => [r.id, r.id]));
  const find = (x: string): string => { let p = parent.get(x) as string; while (p !== parent.get(p)) p = parent.get(p) as string; parent.set(x, p); return p; };
  for (const [a, b] of joinedPairs(l)) parent.set(find(a), find(b));
  const groups = new Map<string, string[]>();
  for (const r of l.rooms) { const k = find(r.id); groups.set(k, [...(groups.get(k) ?? []), r.id]); }
  return [...groups.values()];
}

/** Drop spaces that lost cells or whose cells are no longer joined. A space that falls apart keeps the largest part. Pure. */
export function syncSpaces(l: Layout): Layout {
  if (!l.spaces?.length) return l;
  const groups = cellGroups(l);
  const group = new Map<string, number>();
  groups.forEach((g, i) => g.forEach((id) => group.set(id, i)));
  const next: Space[] = [];
  for (const sp of l.spaces) {
    const cells = sp.cells.filter((id) => group.has(id));
    const byGroup = new Map<number, string[]>();
    for (const id of cells) byGroup.set(group.get(id) as number, [...(byGroup.get(group.get(id) as number) ?? []), id]);
    const parts = [...byGroup.values()].filter((p) => p.length >= 2).sort((a, b) => b.length - a.length);
    if (parts[0]) next.push({ ...sp, cells: parts[0] });
  }
  const same = next.length === l.spaces.length && next.every((s, i) => s.cells.join() === l.spaces?.[i].cells.join() && s.id === l.spaces?.[i].id);
  if (same) return l;
  return { ...l, ...(next.length ? { spaces: next } : { spaces: undefined }) };
}

export type PlanError = 'no-shared' | 'same-space' | 'missing' | 'too-small' | 'overlap' | 'not-spanning' | 'blocked';
export type Result<T> = ({ ok: true; layout: Layout } & T) | { ok: false; error: PlanError };

export const nextId = (used: Set<string>, base: string): string => { let n = 1; while (used.has(`${base}${n}`)) n++; return `${base}${n}`; };
export const allIds = (l: Layout): Set<string> => new Set([...l.rooms, ...l.walls, ...l.openings, ...l.decor, ...l.controls, ...(l.spaces ?? []), ...(l.cuts ?? [])].map((x) => x.id));

/** Remove the wall between two cells. The cells stay separate rooms. */
export function removeWall(l: Layout, key: string): Layout {
  const id = nextId(allIds(l), 'leikkaus');
  return removeShared(l, key, id);
}
/** Put the wall back. A space that depended on it is dissolved or reduced. */
export function restoreWall(l: Layout, key: string): Layout {
  return syncSpaces(restoreShared(l, key));
}

/** Merge two touching cells into one logical room (a space). Removes the shared wall and groups the cells. */
export function mergeRooms(l: Layout, a: string, b: string, name?: { fi: string; en: string }): Result<{ spaceId: string }> {
  const A = l.rooms.find((r) => r.id === a), B = l.rooms.find((r) => r.id === b);
  if (!A || !B) return { ok: false, error: 'missing' };
  const sb = sharedBoundaries(l).find((s) => s.key === pairKey(a, b));
  if (!sb) return { ok: false, error: 'no-shared' };
  const sa = spaceOf(l, a), sbp = spaceOf(l, b);
  if (sa && sa === sbp && fullyCut(l, sb)) return { ok: false, error: 'same-space' };
  let next = fullyCut(l, sb) ? l : removeWall(l, pairKey(a, b));
  const keep = sa ?? sbp;
  const spaces = (next.spaces ?? []).filter((s) => s !== sa && s !== sbp);
  const cells = [...new Set([...(sa?.cells ?? [a]), ...(sbp?.cells ?? [b]), a, b])];
  const id = keep?.id ?? nextId(allIds(next), 'tila');
  const nm = name ?? keep?.name ?? { fi: `${A.name.fi} + ${B.name.fi}`, en: `${A.name.en} + ${B.name.en}` };
  next = { ...next, spaces: [...spaces, { id, name: nm, cells }] };
  return { ok: true, layout: next, spaceId: id };
}
/** Undo a merge: restore every removed wall inside the space and drop the space. */
export function splitSpace(l: Layout, spaceId: string): Layout {
  const sp = (l.spaces ?? []).find((s) => s.id === spaceId); if (!sp) return l;
  let next = l;
  for (const s of sharedBoundaries(l)) if (sp.cells.includes(s.rooms[0]) && sp.cells.includes(s.rooms[1])) next = restoreShared(next, s.key);
  const spaces = (next.spaces ?? []).filter((s) => s.id !== spaceId);
  return syncSpaces({ ...next, spaces: spaces.length ? spaces : undefined });
}

/* ---------------------------------------------------------------------------------------------- overlap and conflicts */
export const overlaps = (a: Room, b: Room): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export function overlappingRooms(l: Layout): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i < l.rooms.length; i++) for (let j = i + 1; j < l.rooms.length; j++) if (overlaps(l.rooms[i], l.rooms[j])) out.push([l.rooms[i].id, l.rooms[j].id]);
  return out;
}

export interface Conflicts {
  /** Wall-mounted objects that would lose their wall. */
  orphans: string[];
  /** Pairs of rooms that would overlap. */
  overlaps: [string, string][];
  /** Rooms that would become too small. */
  tooSmall: string[];
  /** Objects that would end up outside every room. */
  outside: string[];
}
export const noConflicts = (c: Conflicts): boolean => !c.orphans.length && !c.overlaps.length && !c.tooSmall.length && !c.outside.length;

/** What a proposed layout would break compared with the current one. Used for the conflict preview before a commit. */
export function conflictsOf(before: Layout, after: Layout): Conflicts {
  const had = new Set(orphans(before));
  const synced = syncAnchors(after);
  const had2 = new Set(overlappingRooms(before).map((p) => p.join('|')));
  const inside = (l: Layout, x: number, y: number) => l.rooms.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  const outBefore = new Set(before.controls.filter((c) => !inside(before, c.x, c.y)).map((c) => c.id));
  return {
    orphans: orphans(synced).filter((id) => !had.has(id)),
    overlaps: overlappingRooms(synced).filter((p) => !had2.has(p.join('|'))),
    tooSmall: synced.rooms.filter((r) => r.w < MIN_CELL || r.h < MIN_CELL).map((r) => r.id),
    outside: synced.controls.filter((c) => !inside(synced, c.x, c.y) && !outBefore.has(c.id)).map((c) => c.id),
  };
}

/* ---------------------------------------------------------------------------------------------- partition split */
export interface Partition { room: string; dir: 'h' | 'v'; /** world coordinate of the new wall (y for 'h', x for 'v') */ at: number }

/** Where would a partition through `p` go? The wall spans the whole cell, so the result is always two rectangles. */
export function partitionAt(l: Layout, p: { x: number; y: number }, dir: 'h' | 'v', snap = 10): Partition | null {
  const r = l.rooms.find((q) => p.x > q.x && p.x < q.x + q.w && p.y > q.y && p.y < q.y + q.h); if (!r) return null;
  const raw = dir === 'h' ? p.y : p.x;
  const at = Math.round(raw / snap) * snap;
  const lo = dir === 'h' ? r.y : r.x, hi = dir === 'h' ? r.y + r.h : r.x + r.w;
  if (at - lo < MIN_CELL || hi - at < MIN_CELL) return null;
  return { room: r.id, dir, at };
}

/**
 * Split a cell with a partition. The original id stays with the north or west part; the new cell takes the other.
 * Anchors, side corrections and removed boundaries are remapped by geometry, so wall-mounted objects keep their wall.
 */
export function splitRoom(l: Layout, part: Partition, newName?: { fi: string; en: string }): Result<{ newId: string }> {
  const r = l.rooms.find((q) => q.id === part.room); if (!r) return { ok: false, error: 'missing' };
  const { dir, at } = part;
  const lo = dir === 'h' ? r.y : r.x, hi = dir === 'h' ? r.y + r.h : r.x + r.w;
  if (at - lo < MIN_CELL || hi - at < MIN_CELL) return { ok: false, error: 'too-small' };
  const newId = nextId(allIds(l), 'huone');
  const first: Room = dir === 'h' ? { ...r, h: at - r.y } : { ...r, w: at - r.x };
  const { occupants: _o, ...bare } = r; void _o; // the people stay in the part that keeps the id
  const second: Room = dir === 'h'
    ? { ...bare, id: newId, name: newName ?? { fi: `${r.name.fi} 2`, en: `${r.name.en} 2` }, y: at, h: r.y + r.h - at }
    : { ...bare, id: newId, name: newName ?? { fi: `${r.name.fi} 2`, en: `${r.name.en} 2` }, x: at, w: r.x + r.w - at };
  const rooms = l.rooms.flatMap((q) => (q.id === r.id ? [first, second] : [q]));

  // Anchors on the split cell's edges: move those that now belong to the second cell, shifting `at`.
  const controls = l.controls.map((c) => {
    const a = c.anchor; if (!a || a.ref !== r.id || !a.edge) return c;
    const along = dir === 'v' ? (a.edge === 'n' || a.edge === 's') : (a.edge === 'w' || a.edge === 'e');
    if (along) {
      const cut = at - lo;
      return a.at >= cut ? { ...c, anchor: { ...a, ref: newId, at: a.at - cut } } : c;
    }
    // the edge perpendicular to the partition: 'w'/'n' stay with the first cell, 'e'/'s' go to the second
    const toSecond = dir === 'v' ? a.edge === 'e' : a.edge === 's';
    return toSecond ? { ...c, anchor: { ...a, ref: newId } } : c;
  }).map((c) => {
    const s = c.sides; if (!s || (s.front !== r.id && s.back !== r.id)) return c;
    const inSecond = dir === 'h' ? c.y > at : c.x > at;
    const fix = (v?: string) => (v === r.id && inSecond ? newId : v);
    return { ...c, sides: { ...(s.front !== undefined ? { front: fix(s.front) as string } : {}), ...(s.back !== undefined ? { back: fix(s.back) as string } : {}) } };
  });

  // Removed boundaries that involved the cell: re-derive for each new cell against the same partner.
  let tmp: Layout = { ...l, rooms, controls };
  const oldCuts = l.cuts ?? [];
  const kept = oldCuts.filter((c) => !c.rooms.includes(r.id));
  const re: typeof oldCuts = [];
  const sh = sharedBoundaries({ ...tmp, cuts: undefined });
  for (const c of oldCuts.filter((q) => q.rooms.includes(r.id))) {
    const partner = c.rooms[0] === r.id ? c.rooms[1] : c.rooms[0];
    for (const cell of [first.id, second.id]) {
      const s = sh.find((x) => x.key === pairKey(cell, partner));
      if (s) re.push({ id: nextId(new Set([...allIds(tmp), ...kept.map((k) => k.id), ...re.map((k) => k.id)]), 'leikkaus'), rooms: [cell, partner] as [string, string], a: c.a, b: c.b });
    }
  }
  tmp = { ...tmp, cuts: [...kept, ...re] };
  if (!tmp.cuts?.length) tmp = { ...tmp, cuts: undefined };
  // A space containing the split cell now contains both parts. They are joined only if the player removes the partition.
  const spaces = (tmp.spaces ?? []).map((s) => (s.cells.includes(r.id) ? { ...s, cells: [...s.cells, newId] } : s));
  tmp = { ...tmp, ...(spaces.length ? { spaces } : {}) };
  tmp = syncAnchors(syncSpaces(tmp));
  return { ok: true, layout: tmp, newId };
}

/* ---------------------------------------------------------------------------------------------- move a shared wall */
/**
 * Move the shared wall between cells. Every cell whose edge lies on the same line within the wall's range moves with
 * it: cells on the low side grow or shrink, cells on the high side shrink or grow. Returns the proposed layout and
 * leaves the conflict decision to `conflictsOf`.
 */
export function moveSharedWall(l: Layout, key: string, pos: number): Result<{ moved: string[] }> {
  const s = sharedBoundaries(l).find((x) => x.key === key); if (!s) return { ok: false, error: 'no-shared' };
  const moved: string[] = [];
  const rooms = l.rooms.map((r) => {
    const lowEdge = s.dir === 'v' ? r.x + r.w : r.y + r.h;
    const highEdge = s.dir === 'v' ? r.x : r.y;
    const lo = s.dir === 'v' ? r.y : r.x, hi = s.dir === 'v' ? r.y + r.h : r.x + r.w;
    if (hi <= s.a || lo >= s.b) return r;
    if (lowEdge === s.c) {
      moved.push(r.id);
      return s.dir === 'v' ? { ...r, w: pos - r.x } : { ...r, h: pos - r.y };
    }
    if (highEdge === s.c) {
      moved.push(r.id);
      return s.dir === 'v' ? { ...r, x: pos, w: r.x + r.w - pos } : { ...r, y: pos, h: r.y + r.h - pos };
    }
    return r;
  });
  if (rooms.some((r) => r.w < MIN_CELL || r.h < MIN_CELL)) return { ok: false, error: 'too-small' };
  const next: Layout = { ...l, rooms };
  if (overlappingRooms(next).length > overlappingRooms(l).length) return { ok: false, error: 'overlap' };
  return { ok: true, layout: syncAnchors(next), moved };
}
/** Limits for dragging a shared wall: the smallest and largest coordinate that keeps every moved cell at least MIN_CELL. */
export function wallRange(l: Layout, key: string): { min: number; max: number } | null {
  const s = sharedBoundaries(l).find((x) => x.key === key); if (!s) return null;
  let min = -Infinity, max = Infinity;
  for (const r of l.rooms) {
    const lo = s.dir === 'v' ? r.y : r.x, hi = s.dir === 'v' ? r.y + r.h : r.x + r.w;
    if (hi <= s.a || lo >= s.b) continue;
    const lowEdge = s.dir === 'v' ? r.x + r.w : r.y + r.h, highEdge = s.dir === 'v' ? r.x : r.y;
    if (lowEdge === s.c) min = Math.max(min, (s.dir === 'v' ? r.x : r.y) + MIN_CELL);
    if (highEdge === s.c) max = Math.min(max, (s.dir === 'v' ? r.x + r.w : r.y + r.h) - MIN_CELL);
  }
  return Number.isFinite(min) && Number.isFinite(max) && max >= min ? { min, max } : null;
}

/* ---------------------------------------------------------------------------------------------- adjacent drawing */
/** Segments a rectangle would share with existing cells (for the snap preview while drawing an adjacent room). */
export function sharedWith(l: Layout, rect: { x: number; y: number; w: number; h: number }): { dir: 'h' | 'v'; c: number; a: number; b: number; with: string }[] {
  const probe: Room = { id: '_probe', name: { fi: '', en: '' }, floor: 'concrete', x: rect.x, y: rect.y, w: rect.w, h: rect.h };
  return sharedBoundaries({ ...l, rooms: [...l.rooms, probe] }).filter((s) => s.rooms.includes('_probe'))
    .map((s) => ({ dir: s.dir, c: s.c, a: s.a, b: s.b, with: s.rooms[0] === '_probe' ? s.rooms[1] : s.rooms[0] }));
}
