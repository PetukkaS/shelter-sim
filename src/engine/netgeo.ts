// Geometry of the connected network: where ports are in the world, where edges run, and orthogonal routing.
// Pure functions of the layout. Nothing here looks at run state and nothing is inferred from graphics.
import { CONTROL_KINDS } from './kinds';
import type { Control, Endpoint, Layout, Medium, NetEdge, PortDef } from './types';

export interface Pt { x: number; y: number }
export interface PortPos extends Pt { dir: 0 | 90 | 180 | 270; medium: Medium }

const rad = (d: number) => (d * Math.PI) / 180;
const norm = (d: number): 0 | 90 | 180 | 270 => ((((Math.round(d / 90) * 90) % 360) + 360) % 360) as 0 | 90 | 180 | 270;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Port in world space. Mirroring (flip) is applied first, then the rotation of the object. */
export function portWorld(c: Control, p: PortDef): PortPos {
  const fx = c.flip ? -p.x : p.x;
  const dir0 = c.flip ? norm(180 - p.dir) : p.dir;
  const cs = Math.cos(rad(c.rot)), sn = Math.sin(rad(c.rot));
  return { x: r2(c.x + fx * cs - p.y * sn), y: r2(c.y + fx * sn + p.y * cs), dir: norm(dir0 + c.rot), medium: p.medium };
}
export const portsWorld = (c: Control): { port: PortDef; at: PortPos }[] => (CONTROL_KINDS[c.kind].ports ?? []).map((port) => ({ port, at: portWorld(c, port) }));

export const isPortEnd = (e: Endpoint): e is { c: string; p: string } => 'c' in e;
export const isJunctionEnd = (e: Endpoint): e is { j: string } => 'j' in e;
export const isFreeEnd = (e: Endpoint): e is { x: number; y: number } => 'x' in e;

/** World position of an endpoint, or null when it refers to something that no longer exists. */
export function endpointPos(l: Layout, e: Endpoint): PortPos | null {
  if (isPortEnd(e)) {
    const c = l.controls.find((x) => x.id === e.c);
    const pd = c ? CONTROL_KINDS[c.kind].ports?.find((q) => q.id === e.p) : undefined;
    return c && pd ? portWorld(c, pd) : null;
  }
  if (isJunctionEnd(e)) {
    const j = l.net?.junctions.find((x) => x.id === e.j);
    return j ? { x: j.x, y: j.y, dir: 0, medium: j.medium } : null;
  }
  return { x: e.x, y: e.y, dir: 0, medium: 'air' };
}

/** Full polyline of an edge. A missing endpoint falls back to the nearest bend so that old edges still draw. */
export function edgePoints(l: Layout, e: NetEdge): Pt[] {
  const a = endpointPos(l, e.a), b = endpointPos(l, e.b);
  const mid = e.bends.map((q) => ({ x: q.x, y: q.y }));
  const pa = a ?? mid[0] ?? b, pb = b ?? mid[mid.length - 1] ?? a;
  if (!pa || !pb) return mid;
  return [{ x: pa.x, y: pa.y }, ...mid, { x: pb.x, y: pb.y }];
}
export const pathD = (pts: Pt[]): string => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('');

export const dirVec = (d: number): Pt => ({ x: Math.round(Math.cos(rad(d))), y: Math.round(Math.sin(rad(d))) });

/** Remove repeated points and collinear middles. Keeps first and last. */
export function simplify(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) { const q = out[out.length - 1]; if (!q || q.x !== p.x || q.y !== p.y) out.push({ x: p.x, y: p.y }); }
  for (let i = 1; i < out.length - 1;) {
    const a = out[i - 1], b = out[i], c = out[i + 1];
    if ((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y)) out.splice(i, 1); else i++;
  }
  return out;
}

/** Turn a polyline into an orthogonal one: every diagonal step gets an elbow. Horizontal first. */
export function orthogonal(pts: Pt[], firstDir?: number): Pt[] {
  if (pts.length < 2) return pts;
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = out[out.length - 1], b = pts[i];
    if (a.x !== b.x && a.y !== b.y) {
      const vertFirst = i === 1 && firstDir !== undefined ? firstDir === 90 || firstDir === 270 : false;
      out.push(vertFirst ? { x: a.x, y: b.y } : { x: b.x, y: a.y });
    }
    out.push(b);
  }
  return out;
}

/**
 * Route between two positions with an exit stub along each port's direction. Returns the BENDS only (not the end
 * points). `via` are manual waypoints that the route must pass in order.
 */
export function route(a: PortPos | Pt, b: PortPos | Pt | null, via: Pt[] = [], stub = 14): Pt[] {
  const pa = a as PortPos, pb = b as PortPos | null;
  const pts: Pt[] = [{ x: a.x, y: a.y }];
  const aDir = 'dir' in a && pa.medium ? pa.dir : undefined;
  if (aDir !== undefined) { const v = dirVec(aDir); pts.push({ x: a.x + v.x * stub, y: a.y + v.y * stub }); }
  for (const w of via) pts.push({ x: w.x, y: w.y });
  if (pb) {
    if (pb.dir !== undefined && 'medium' in pb && pb.medium) { const v = dirVec(pb.dir); pts.push({ x: pb.x + v.x * stub, y: pb.y + v.y * stub }); }
    pts.push({ x: pb.x, y: pb.y });
  }
  const last = pts.length - 1;
  const o = orthogonal(pts.slice(0, last + 1), aDir);
  const s = simplify(o);
  return s.slice(1, s.length - (pb ? 1 : 0));
}

/**
 * Keep an edge orthogonal after one of its ends moved by (dx, dy). The bend next to the moved end follows on the
 * axis that keeps the first segment straight, so manual bends survive. A direct run gets an elbow when needed.
 */
export function rubberBand(l: Layout, e: NetEdge, end: 'a' | 'b', dx: number, dy: number, old: Pt[]): NetEdge {
  if (!dx && !dy) return e;
  const bends = e.bends.map((q) => ({ ...q }));
  if (bends.length) {
    const i = end === 'a' ? 0 : bends.length - 1;
    const anchor = end === 'a' ? old[0] : old[old.length - 1];
    const bend = bends[i];
    const horizontal = Math.abs(bend.y - anchor.y) < 0.5;
    const vertical = Math.abs(bend.x - anchor.x) < 0.5;
    if (horizontal && !vertical) bend.y += dy; else if (vertical && !horizontal) bend.x += dx; else { bend.x += dx; bend.y += dy; }
  }
  const next: NetEdge = { ...e, bends };
  return fixEdge(l, next);
}

/** Re-establish an orthogonal, minimal path with the same endpoints. Bends that are already fine are kept. */
export function fixEdge(l: Layout, e: NetEdge): NetEdge {
  const pts = edgePoints(l, e);
  if (pts.length < 2) return e;
  const pa = e.a && endpointPos(l, e.a), pb = e.b && endpointPos(l, e.b);
  const o = simplify(orthogonal(pts, pa && isPortEnd(e.a) ? pa.dir : undefined));
  void pb;
  return { ...e, bends: o.slice(1, o.length - 1) };
}

/** Distance from a point to a segment, with the projected point. */
export function projectToSegment(p: Pt, a: Pt, b: Pt): { d: number; q: Pt; t: number } {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  const q = { x: a.x + dx * t, y: a.y + dy * t };
  return { d: Math.hypot(p.x - q.x, p.y - q.y), q, t };
}
/** Nearest point on any edge of the given medium: which edge, which segment, where. */
export function nearestOnEdges(l: Layout, p: Pt, medium: Medium | null, maxD: number): { edge: NetEdge; seg: number; q: Pt; d: number } | null {
  let best: { edge: NetEdge; seg: number; q: Pt; d: number } | null = null;
  for (const e of l.net?.edges ?? []) {
    if (medium && e.medium !== medium) continue;
    const pts = edgePoints(l, e);
    for (let i = 0; i + 1 < pts.length; i++) {
      const r = projectToSegment(p, pts[i], pts[i + 1]);
      if (r.d <= maxD && (!best || r.d < best.d)) best = { edge: e, seg: i, q: r.q, d: r.d };
    }
  }
  return best;
}

/** True when two orthogonal segments properly cross in their interiors (used only to tell a crossing from a join). */
export function segmentsCross(a1: Pt, a2: Pt, b1: Pt, b2: Pt): boolean {
  const aH = a1.y === a2.y, bH = b1.y === b2.y;
  if (aH === bH) return false;
  const [h1, h2, v1, v2] = aH ? [a1, a2, b1, b2] : [b1, b2, a1, a2];
  const x = v1.x, y = h1.y;
  return x > Math.min(h1.x, h2.x) && x < Math.max(h1.x, h2.x) && y > Math.min(v1.y, v2.y) && y < Math.max(v1.y, v2.y);
}
