/**
 * Free openings (Aukko): permanent passages cut in a wall. The rooms on both sides stay separate rooms. Pure geometry
 * shared by the editor's preview, placement, move and resize, so what the preview shows is what gets placed.
 */
import { CONTROL_KINDS } from './kinds';
import { WALL_T, anchorPos, pieces, sources } from './walls';
import type { Layout, Opening } from './types';

/** Screen-space snapping radius for openings and wall-mounted equipment, in pixels. Divide by the zoom. */
export const WALL_SNAP_PX = 36;
export const OPENING_DEFAULT = 60;
export const OPENING_MIN = 20;
export const OPENING_MAX = 400;
/** Wall left between an opening and a corner or a crossing wall. */
export const END_MARGIN = 10;

export interface WallRun { dir: 'h' | 'v'; c: number; a: number; b: number }

/**
 * Continuous stretches of wall an opening may slide along. A wall shared by two rooms is one stretch. Removed wall is
 * not wall, and a stretch ends where another wall meets it, so one opening never joins three spaces.
 */
export function wallRuns(l: Layout): WallRun[] {
  const all = pieces(l, false);
  const out: WallRun[] = [];
  for (const p of all) {
    const cuts = all.filter((q) => q.dir !== p.dir && p.c >= q.a && p.c <= q.b && q.c > p.a && q.c < p.b).map((q) => q.c).sort((x, y) => x - y);
    let a = p.a;
    for (const c of [...new Set(cuts)]) { out.push({ dir: p.dir, c: p.c, a, b: c }); a = c; }
    out.push({ dir: p.dir, c: p.c, a, b: p.b });
  }
  return out;
}

const startOf = (o: Opening) => (o.dir === 'h' ? o.x : o.y);
const lineOf = (o: Opening) => (o.dir === 'h' ? o.y : o.x);

export type OpeningConflict = 'opening' | 'equipment';
/** What an opening over `start..start+len` on this wall line would collide with. */
export function openingConflict(l: Layout, dir: 'h' | 'v', c: number, start: number, len: number, ignoreId?: string): OpeningConflict | null {
  const end = start + len;
  for (const o of l.openings) {
    if (o.id !== ignoreId && o.dir === dir && lineOf(o) === c && start < startOf(o) + o.len && end > startOf(o)) return o.owner ? 'equipment' : 'opening';
  }
  for (const k of l.controls) {
    const spec = CONTROL_KINDS[k.kind];
    const pos = k.anchor ? anchorPos(l, k.anchor) : null;
    if (pos) {
      if (pos.dir !== dir || (dir === 'h' ? pos.y : pos.x) !== c) continue;
      const at = dir === 'h' ? pos.x : pos.y, half = Math.max(spec.aperture ?? 0, spec.w) / 2;
      if (start < at + half && end > at - half) return 'equipment';
    } else {
      const turned = k.rot === 90 || k.rot === 270;
      const w = turned ? spec.h : k.len ?? spec.w, h = turned ? k.len ?? spec.w : spec.h;
      const [along, across, ea, ec] = dir === 'h' ? [k.x, k.y, w / 2, h / 2] : [k.y, k.x, h / 2, w / 2];
      if (start < along + ea && end > along - ea && Math.abs(across - c) < ec + WALL_T / 2) return 'equipment';
    }
  }
  return null;
}

export interface OpeningSnap {
  dir: 'h' | 'v'; x: number; y: number; len: number;
  /** null = the opening can be placed here. */
  conflict: OpeningConflict | null;
}
const fit = (run: WallRun, start: number, len: number) => Math.min(Math.max(Math.round(start / 5) * 5, run.a + END_MARGIN), run.b - END_MARGIN - len);
const snapOf = (l: Layout, run: WallRun, start: number, len: number, ignoreId?: string): OpeningSnap => ({
  dir: run.dir, len, x: run.dir === 'h' ? start : run.c, y: run.dir === 'h' ? run.c : start, conflict: openingConflict(l, run.dir, run.c, start, len, ignoreId),
});

/** The nearest wall that can hold the opening, with the opening slid along it under the pointer. */
export function snapOpening(l: Layout, p: { x: number; y: number }, len: number, tol: number, ignoreId?: string): OpeningSnap | null {
  let best: { d: number; run: WallRun } | null = null;
  for (const run of wallRuns(l)) {
    if (run.b - run.a < len + 2 * END_MARGIN) continue;
    const along = run.dir === 'h' ? p.x : p.y, across = run.dir === 'h' ? p.y : p.x;
    const d = Math.hypot(along - Math.min(Math.max(along, run.a), run.b), across - run.c);
    if (d <= tol && (!best || d < best.d)) best = { d, run };
  }
  if (!best) return null;
  const along = best.run.dir === 'h' ? p.x : p.y;
  return snapOf(l, best.run, fit(best.run, along - len / 2, len), len, ignoreId);
}

export function addOpeningAt(l: Layout, s: OpeningSnap, id: string): Layout {
  return { ...l, openings: [...l.openings, { id, x: s.x, y: s.y, len: s.len, dir: s.dir }] };
}
export function placeOpening(l: Layout, id: string, s: OpeningSnap): Layout {
  return { ...l, openings: l.openings.map((o) => (o.id === id ? { ...o, x: s.x, y: s.y, len: s.len, dir: s.dir } : o)) };
}

/** Set an opening's start and width on its own wall. null when the wall is too short or something is in the way. */
export function spanOpening(l: Layout, id: string, start: number, len: number): Layout | null {
  const o = l.openings.find((q) => q.id === id); if (!o || o.owner) return null;
  if (len < OPENING_MIN || len > OPENING_MAX) return null;
  const mid = startOf(o) + o.len / 2;
  const run = wallRuns(l).find((r) => r.dir === o.dir && r.c === lineOf(o) && mid >= r.a && mid <= r.b);
  if (!run || run.b - run.a < len + 2 * END_MARGIN) return null;
  const s = snapOf(l, run, Math.min(Math.max(start, run.a + END_MARGIN), run.b - END_MARGIN - len), len, id);
  return s.conflict ? null : placeOpening(l, id, s);
}
/** Change the width about the centre, sliding along the wall if an end would pass a corner. */
export function resizeOpening(l: Layout, id: string, len: number): Layout | null {
  const o = l.openings.find((q) => q.id === id);
  return o ? spanOpening(l, id, startOf(o) + (o.len - len) / 2, len) : null;
}

const covered = (l: Layout, o: Opening) => sources(l).some((s) => s.dir === o.dir && s.c === lineOf(o) && s.a <= startOf(o) && s.b >= startOf(o) + o.len);

/**
 * Keep free openings on their walls through a geometry edit: they move with a moved or resized room edge, and one
 * whose wall no longer exists anywhere is removed (undo restores it). Openings the edit itself moved are left alone.
 */
export function followOpenings(before: Layout, after: Layout): Layout {
  if (before.id !== after.id || before.rooms === after.rooms && before.walls === after.walls) return after;
  let changed = false;
  const openings: Opening[] = [];
  for (const o of after.openings) {
    const was = before.openings.find((q) => q.id === o.id);
    if (o.owner || !was || was.x !== o.x || was.y !== o.y || was.len !== o.len || !covered(before, was)) { openings.push(o); continue; }
    let next = o;
    for (const s of sources(before)) {
      if (s.dir !== o.dir || s.c !== lineOf(o) || s.a > startOf(o) || s.b < startOf(o) + o.len || !s.edge) continue;
      const t = sources(after).find((q) => q.ref === s.ref && q.edge === s.edge);
      if (!t || (t.c === s.c && t.a === s.a && t.b === s.b)) continue;
      const shift = t.b - t.a === s.b - s.a ? t.a - s.a : 0;
      const len = Math.min(o.len, t.b - t.a);
      const start = Math.min(Math.max(startOf(o) + shift, t.a), t.b - len);
      next = o.dir === 'h' ? { ...o, x: start, y: t.c, len } : { ...o, x: t.c, y: start, len };
      break;
    }
    if (next !== o) changed = true;
    if (covered(after, next)) openings.push(next); else changed = true;
  }
  return changed ? { ...after, openings } : after;
}
