// Editing operations on the functional network. Pure: layout in, layout out. Undo is the editor's snapshot stack, so
// every operation here is one undoable gesture.
import { CONTROL_KINDS } from './kinds';
import { edgeNodes } from './network';
import {
  edgePoints, endpointPos, fixEdge, isFreeEnd, isJunctionEnd, isPortEnd, nearestOnEdges, portsWorld, rubberBand, simplify,
} from './netgeo';
import type { Pt } from './netgeo';
import { LIMITS } from './limits';
import type { Control, Endpoint, Layout, Medium, NetEdge, Network } from './types';

export const MEDIA: { id: Medium; fi: string; en: string; color: string }[] = [
  { id: 'air', fi: 'Kanava', en: 'Duct', color: '#7E8B8A' },
  { id: 'water', fi: 'Vesiputki', en: 'Water pipe', color: '#4F86A8' },
  { id: 'sewer', fi: 'Viemäri', en: 'Sewer', color: '#8E6B43' },
];
export const mediumName = (m: Medium, lang: 'fi' | 'en') => MEDIA.find((x) => x.id === m)![lang];

const netOf = (l: Layout): Network => l.net ?? { edges: [], junctions: [] };
const withNet = (l: Layout, net: Network): Layout => ({ ...l, net });
const uid = (used: Set<string>, prefix: string) => { for (let i = 1; i < 100000; i++) if (!used.has(`${prefix}${i}`)) return `${prefix}${i}`; return `${prefix}${Date.now()}`; };
const netIds = (l: Layout) => new Set([...netOf(l).edges.map((e) => e.id), ...netOf(l).junctions.map((j) => j.id)]);

/** Start the connected model on a layout that has none. Explicit: nothing is converted from old links. */
export function enableNetwork(l: Layout): Layout {
  if (l.net) return l;
  // The old role lists are replaced by the network, so they are dropped here and only here, on the player's request.
  const sim = l.sim ? { ...(l.sim.entrances ? { entrances: l.sim.entrances } : {}), ...(l.sim.seals ? { seals: l.sim.seals } : {}), ...(l.sim.electrical ? { electrical: l.sim.electrical } : {}) } : {};
  return { ...l, net: { edges: [], junctions: [] }, sim };
}

export interface PortRef { c: string; p: string }
export const portKey = (e: Endpoint) => (isPortEnd(e) ? `${e.c}.${e.p}` : isJunctionEnd(e) ? `j.${e.j}` : '');

/** Edge attached to a port, if any. A port takes one connection: branching uses an explicit junction. */
export function edgeAtPort(l: Layout, c: string, p: string): NetEdge | undefined {
  return netOf(l).edges.find((e) => (isPortEnd(e.a) && e.a.c === c && e.a.p === p) || (isPortEnd(e.b) && e.b.c === c && e.b.p === p));
}

export type Why = 'ok' | 'medium' | 'taken' | 'missing' | 'same' | 'limit';
export interface Target { end: Endpoint; pos: Pt & { dir?: number }; medium: Medium; ref: string }

/** All ports and junctions of a medium, with positions. `free` marks ports that can still take a connection. */
export function targetsOf(l: Layout): { end: Endpoint; x: number; y: number; dir: number | null; medium: Medium; free: boolean; label: string }[] {
  const out: { end: Endpoint; x: number; y: number; dir: number | null; medium: Medium; free: boolean; label: string }[] = [];
  for (const c of l.controls) for (const { port, at } of portsWorld(c)) out.push({ end: { c: c.id, p: port.id }, x: at.x, y: at.y, dir: at.dir, medium: port.medium, free: !edgeAtPort(l, c.id, port.id), label: `${c.id}.${port.id}` });
  for (const j of netOf(l).junctions) out.push({ end: { j: j.id }, x: j.x, y: j.y, dir: null, medium: j.medium, free: true, label: j.id });
  return out;
}

/** Can this endpoint take a new connection of `medium`? `ignore` is an edge being edited (its own end does not block). */
export function canJoin(l: Layout, end: Endpoint, medium: Medium, ignoreEdge?: string): Why {
  if (isFreeEnd(end)) return 'ok';
  if (isJunctionEnd(end)) { const j = netOf(l).junctions.find((x) => x.id === end.j); return !j ? 'missing' : j.medium !== medium ? 'medium' : 'ok'; }
  const c = l.controls.find((x) => x.id === end.c);
  const pd = c ? CONTROL_KINDS[c.kind].ports?.find((q) => q.id === end.p) : undefined;
  if (!c || !pd) return 'missing';
  if (pd.medium !== medium) return 'medium';
  const at = edgeAtPort(l, end.c, end.p);
  return at && at.id !== ignoreEdge ? 'taken' : 'ok';
}

/** Create a connection. Returns null with the reason when it is not allowed. */
export function addEdge(l: Layout, medium: Medium, a: Endpoint, b: Endpoint, bends: Pt[]): { layout: Layout; id: string } | { error: Why } {
  if ((l.net?.edges.length ?? 0) >= LIMITS.edges) return { error: 'limit' };
  const wa = canJoin(l, a, medium), wb = canJoin(l, b, medium);
  if (wa !== 'ok') return { error: wa };
  if (wb !== 'ok') return { error: wb };
  if (portKey(a) && portKey(a) === portKey(b)) return { error: 'same' };
  const net = netOf(l);
  const id = uid(netIds(l), 'e');
  const e: NetEdge = { id, medium, a, b, bends: bends.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })) };
  const next = withNet(l, { ...net, edges: [...net.edges, e] });
  return { layout: fixOne(next, id), id };
}
const fixOne = (l: Layout, id: string): Layout => ({ ...l, net: { ...netOf(l), edges: netOf(l).edges.map((e) => (e.id === id ? fixEdge(l, e) : e)) } });

export function removeEdge(l: Layout, id: string): Layout {
  const net = netOf(l);
  return withNet(l, { ...net, edges: net.edges.filter((e) => e.id !== id) });
}

/** Deliberate T-junction: split an edge at a point and return the new junction. The edge becomes two edges. */
export function splitEdge(l: Layout, edgeId: string, seg: number, at: Pt): { layout: Layout; junction: string } | null {
  const net = netOf(l);
  const e = net.edges.find((x) => x.id === edgeId);
  if (!e || net.junctions.length >= LIMITS.junctions || net.edges.length >= LIMITS.edges) return null;
  const pts = edgePoints(l, e);
  if (seg < 0 || seg + 1 >= pts.length) return null;
  const jid = uid(netIds(l), 'j');
  const q = { x: Math.round(at.x), y: Math.round(at.y) };
  const j = { id: jid, medium: e.medium, x: q.x, y: q.y };
  // bends before and after the split point (pts[0] and pts[last] are the end points, bends are pts[1..last-1])
  const before = pts.slice(1, seg + 1), after = pts.slice(seg + 1, pts.length - 1);
  const id1 = uid(new Set([...netIds(l), jid]), 'e'), id2 = uid(new Set([...netIds(l), jid, id1]), 'e');
  const e1: NetEdge = { id: id1, medium: e.medium, a: e.a, b: { j: jid }, bends: before.map((p) => ({ ...p })) };
  const e2: NetEdge = { id: id2, medium: e.medium, a: { j: jid }, b: e.b, bends: after.map((p) => ({ ...p })) };
  const next: Layout = withNet(l, { junctions: [...net.junctions, j], edges: [...net.edges.filter((x) => x.id !== edgeId), e1, e2] });
  return { layout: { ...next, net: { ...next.net!, edges: next.net!.edges.map((x) => (x.id === id1 || x.id === id2 ? fixEdge(next, x) : x)) } }, junction: jid };
}

/** Free junction at a position (the start of a branch drawn from open space). */
export function addJunction(l: Layout, medium: Medium, at: Pt): { layout: Layout; id: string } | null {
  const net = netOf(l);
  if (net.junctions.length >= LIMITS.junctions) return null;
  const id = uid(netIds(l), 'j');
  return { layout: withNet(l, { ...net, junctions: [...net.junctions, { id, medium, x: Math.round(at.x), y: Math.round(at.y) }] }), id };
}

/** Delete a junction. The runs that ended there stay as dangling ends so nothing silently disappears. */
export function removeJunction(l: Layout, id: string): Layout {
  const net = netOf(l);
  const j = net.junctions.find((x) => x.id === id);
  if (!j) return l;
  const free = { x: j.x, y: j.y };
  return withNet(l, { junctions: net.junctions.filter((x) => x.id !== id), edges: net.edges.map((e) => ({ ...e, a: isJunctionEnd(e.a) && e.a.j === id ? free : e.a, b: isJunctionEnd(e.b) && e.b.j === id ? free : e.b })) });
}

/** Merge a pass-through junction (exactly two runs) back into one run. */
export function dissolveJunction(l: Layout, id: string): Layout {
  const net = netOf(l);
  const at = net.edges.filter((e) => (isJunctionEnd(e.a) && e.a.j === id) || (isJunctionEnd(e.b) && e.b.j === id));
  if (at.length !== 2) return l;
  const j = net.junctions.find((x) => x.id === id);
  if (!j) return l;
  const [e1, e2] = at;
  // orient both so that e1 ends at the junction and e2 starts there
  const rev = (e: NetEdge): NetEdge => ({ ...e, a: e.b, b: e.a, bends: [...e.bends].reverse() });
  const f1 = isJunctionEnd(e1.b) && e1.b.j === id ? e1 : rev(e1);
  const f2 = isJunctionEnd(e2.a) && e2.a.j === id ? e2 : rev(e2);
  const merged: NetEdge = { id: f1.id, medium: f1.medium, a: f1.a, b: f2.b, bends: [...f1.bends, { x: j.x, y: j.y }, ...f2.bends] };
  const next = withNet(l, { junctions: net.junctions.filter((x) => x.id !== id), edges: [...net.edges.filter((e) => e.id !== e1.id && e.id !== e2.id), merged] });
  return fixOne(next, merged.id);
}

export const moveJunction = (l: Layout, id: string, at: Pt): Layout => {
  const net = netOf(l);
  const moved = withNet(l, { ...net, junctions: net.junctions.map((j) => (j.id === id ? { ...j, x: Math.round(at.x), y: Math.round(at.y) } : j)) });
  return followNet(l, moved);
};

/** Point the end of an edge at another port, junction or free position. */
export function reattach(l: Layout, edgeId: string, end: 'a' | 'b', to: Endpoint): { layout: Layout } | { error: Why } {
  const net = netOf(l);
  const e = net.edges.find((x) => x.id === edgeId);
  if (!e) return { error: 'missing' };
  const w = canJoin(l, to, e.medium, edgeId);
  if (w !== 'ok') return { error: w };
  const other = end === 'a' ? e.b : e.a;
  if (portKey(to) && portKey(to) === portKey(other)) return { error: 'same' };
  const ne: NetEdge = { ...e, [end]: to };
  const next = withNet(l, { ...net, edges: net.edges.map((x) => (x.id === edgeId ? ne : x)) });
  return { layout: fixOne(next, edgeId) };
}

/* ------------------------------------------------------------------ bends and segments */
const setBends = (l: Layout, id: string, f: (pts: Pt[], e: NetEdge) => Pt[]): Layout => {
  const net = netOf(l);
  return withNet(l, { ...net, edges: net.edges.map((e) => {
    if (e.id !== id) return e;
    const pts = edgePoints(l, e);
    const out = simplify(f(pts, e));
    return { ...e, bends: out.slice(1, out.length - 1) };
  }) });
};
const q = (v: number, g: number) => (g > 0 ? Math.round(v / g) * g : Math.round(v));

/** Move one bend. The neighbours follow on the axis that keeps the run orthogonal. */
export function moveBend(l: Layout, id: string, i: number, to: Pt, grid = 0): Layout {
  return setBends(l, id, (pts) => {
    const k = i + 1; if (k <= 0 || k >= pts.length - 1) return pts;
    const p = pts.map((x) => ({ ...x }));
    const nx = q(to.x, grid), ny = q(to.y, grid);
    const prev = p[k - 1], next = p[k + 1];
    const hPrev = prev.y === p[k].y, hNext = next.y === p[k].y;
    p[k] = { x: nx, y: ny };
    if (k - 1 > 0) { if (hPrev) p[k - 1].y = ny; else p[k - 1].x = nx; }
    if (k + 1 < p.length - 1) { if (hNext) p[k + 1].y = ny; else p[k + 1].x = nx; }
    return orthoFix(p);
  });
}
const orthoFix = (p: Pt[]): Pt[] => {
  const out: Pt[] = [p[0]];
  for (let i = 1; i < p.length; i++) { const a = out[out.length - 1], b = p[i]; if (a.x !== b.x && a.y !== b.y) out.push({ x: b.x, y: a.y }); out.push(b); }
  return out;
};
/** Drag a whole segment sideways. Segments next to a port get an extra bend so the port stays put. */
export function moveSegment(l: Layout, id: string, seg: number, to: Pt, grid = 0): Layout {
  return setBends(l, id, (pts) => {
    let p = pts.map((x) => ({ ...x }));
    let s = seg;
    if (s < 0 || s + 1 >= p.length) return pts;
    if (s === 0) { p = [p[0], { ...p[0] }, ...p.slice(1)]; s = 1; }
    if (s + 1 === p.length - 1) { p = [...p.slice(0, p.length - 1), { ...p[p.length - 1] }, p[p.length - 1]]; }
    const a = p[s], b = p[s + 1];
    if (a.y === b.y) { const y = q(to.y, grid); a.y = y; b.y = y; } else { const x = q(to.x, grid); a.x = x; b.x = x; }
    return orthoFix(p);
  });
}
/** Insert a bend on a segment (it can then be dragged). */
export function insertBend(l: Layout, id: string, seg: number, at: Pt): Layout {
  return setBends(l, id, (pts) => {
    if (seg < 0 || seg + 1 >= pts.length) return pts;
    const a = pts[seg], b = pts[seg + 1];
    const p = a.y === b.y ? { x: Math.round(at.x), y: a.y } : { x: a.x, y: Math.round(at.y) };
    return [...pts.slice(0, seg + 1), p, ...pts.slice(seg + 1)];
  }) ;
}
export function removeBend(l: Layout, id: string, i: number): Layout {
  const e = netOf(l).edges.find((x) => x.id === id);
  if (!e || i < 0 || i >= e.bends.length) return l;
  const next = withNet(l, { ...netOf(l), edges: netOf(l).edges.map((x) => (x.id === id ? { ...x, bends: x.bends.filter((_, k) => k !== i) } : x)) });
  return fixOne(next, id);
}

/* --------------------------------------------------------------------- following equipment */
/**
 * After equipment moved, rotated or was mirrored, keep every attached run orthogonal. Endpoint ids never change; only
 * the bend next to the moved end follows, so manual bends survive wherever possible.
 */
export function followNet(prev: Layout, next: Layout): Layout {
  if (!next.net || !prev.net) return next;
  let changed = false;
  const edges = next.net.edges.map((e) => {
    const oldPts = edgePoints(prev, prev.net!.edges.find((x) => x.id === e.id) ?? e);
    let cur = e;
    for (const end of ['a', 'b'] as const) {
      const o = endpointPos(prev, e[end]), n = endpointPos(next, e[end]);
      if (!o || !n || (o.x === n.x && o.y === n.y)) continue;
      cur = rubberBand(next, cur, end, n.x - o.x, n.y - o.y, oldPts);
      changed = true;
    }
    return cur;
  });
  return changed ? { ...next, net: { ...next.net, edges } } : next;
}

/** Remove a control from the network: runs attached to its ports stay as dangling ends at the last port position. */
export function detachControl(l: Layout, cid: string): Layout {
  if (!l.net) return l;
  const free = (e: Endpoint): Endpoint => { if (isPortEnd(e) && e.c === cid) { const p = endpointPos(l, e); return p ? { x: p.x, y: p.y } : e; } return e; };
  return withNet(l, { ...l.net, edges: l.net.edges.map((e) => ({ ...e, a: free(e.a), b: free(e.b) })) });
}

/** Insert an in-line component into the run it is dropped on. The run becomes two runs ending at the component's ports. */
export function insertInline(l: Layout, ctrlId: string, edgeId: string, seg: number, at: Pt): Layout | null {
  const net = netOf(l);
  const e = net.edges.find((x) => x.id === edgeId);
  const c = l.controls.find((x) => x.id === ctrlId);
  if (!e || !c) return null;
  const ports = CONTROL_KINDS[c.kind].ports ?? [];
  if (ports.length !== 2 || ports.some((p) => p.medium !== e.medium)) return null;
  if (edgeAtPort(l, ctrlId, ports[0].id) || edgeAtPort(l, ctrlId, ports[1].id)) return null;
  const pts = edgePoints(l, e);
  if (seg < 0 || seg + 1 >= pts.length) return null;
  const a = pts[seg], b = pts[seg + 1];
  const dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
  const rot = (dx > 0 ? 0 : dx < 0 ? 180 : dy > 0 ? 90 : 270) as 0 | 90 | 180 | 270;
  // centre between the ports in local space, so the body sits on the run
  const cx = (ports[0].x + ports[1].x) / 2, cy = (ports[0].y + ports[1].y) / 2;
  const r = (rot * Math.PI) / 180;
  const px = Math.round(at.x), py = Math.round(at.y);
  const placed: Control = { ...c, rot, flip: false, x: Math.round(px - (cx * Math.cos(r) - cy * Math.sin(r))), y: Math.round(py - (cx * Math.sin(r) + cy * Math.cos(r))) };
  const l2: Layout = { ...l, controls: l.controls.map((x) => (x.id === ctrlId ? placed : x)) };
  const pa = ports[0], pb = ports[1];
  const before = pts.slice(1, seg + 1), after = pts.slice(seg + 1, pts.length - 1);
  const id1 = uid(netIds(l), 'e'), id2 = uid(new Set([...netIds(l), id1]), 'e');
  const e1: NetEdge = { id: id1, medium: e.medium, a: e.a, b: { c: ctrlId, p: pa.id }, bends: before.map((p) => ({ ...p })) };
  const e2: NetEdge = { id: id2, medium: e.medium, a: { c: ctrlId, p: pb.id }, b: e.b, bends: after.map((p) => ({ ...p })) };
  const l3: Layout = withNet(l2, { ...net, edges: [...net.edges.filter((x) => x.id !== edgeId), e1, e2] });
  return { ...l3, net: { ...l3.net!, edges: l3.net!.edges.map((x) => (x.id === id1 || x.id === id2 ? fixEdge(l3, x) : x)) } };
}

/** The run (and segment) under a point, for dropping an in-line component or starting a branch. */
export const runAt = (l: Layout, p: Pt, medium: Medium | null, tol: number) => nearestOnEdges(l, p, medium, tol);

export const dangling = (l: Layout): NetEdge[] => netOf(l).edges.filter((e) => isFreeEnd(e.a) || isFreeEnd(e.b));
/** Every fully attached edge, used for counts in the UI. */
export const attachedEdges = (l: Layout): NetEdge[] => netOf(l).edges.filter((e) => !!edgeNodes(l, e));
