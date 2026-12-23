/**
 * Connected network analysis (schema 5). Plain functions, no React, no clock, no randomness.
 *
 * Reachability comes only from the explicit network: edges between ports and junctions, plus the active passages
 * inside equipment. Overlapping graphics never connect anything. Traversal is a bounded best-path search that cannot
 * loop, tracks separately whether a path passes through a filter, and counts every source once.
 *
 * STATUS: a game-design model. Factors are relative game values, not calculated flow rates, and nothing here claims
 * to describe real equipment.
 */
import { portsFor } from './kinds';
import { damperFactor, driveMode, driverRuns, speedOf } from './drive';
import { endpointPos, isFreeEnd, isJunctionEnd, isPortEnd } from './netgeo';
import type { Control, Layout, Medium, NetEdge, Run } from './types';

type States = Record<string, string>;

export const nodeOfPort = (c: string, p: string) => `${c}.${p}`;
export const nodeOfJunction = (j: string) => `j.${j}`;
export const isNetLayout = (l: Layout): boolean => !!l.net;

/** One internal passage of an equipment object: ports `a` and `b` are joined with a relative factor. */
export interface Passage { a: string; b: string; f: number; filter: boolean }

export { speedOf };
export const isDriverKind = (k: Control['kind']) => k === 'fanunit' || k === 'ivunit' || k === 'vent';

/**
 * The passages an object offers in its current state. `structural` ignores the state: it answers "could this ever be
 * a path", used to tell a closed component from a missing connection.
 */
export function passages(c: Control, sid: string | undefined, structural = false, running = false): Passage[] {
  const ports = portsFor(c);
  if (ports.length < 2) return [];
  const has = (id: string) => ports.some((p) => p.id === id);
  switch (c.kind) {
    case 'valve': case 'wvalve': case 'svalve':
      return structural || sid === 'open' ? [{ a: 'a', b: 'b', f: 1, filter: false }] : [];
    case 'damper': {
      const f = damperFactor(sid);
      return structural ? [{ a: 'a', b: 'b', f: 1, filter: false }] : f > 0 ? [{ a: 'a', b: 'b', f, filter: false }] : [];
    }
    case 'filter':
      return structural || sid === 'inline' ? [{ a: 'a', b: 'b', f: 0.85, filter: true }] : [];
    case 'diverter':
      if (structural) return [{ a: 'c', b: 'a', f: 1, filter: false }, { a: 'c', b: 'b', f: 1, filter: false }];
      return [{ a: 'c', b: sid === 'b' ? 'b' : 'a', f: 1, filter: false }];
    case 'fanunit': case 'ivunit': case 'vent':
      // A running driver lets other air pass; a stopped one blocks. Its own contribution is computed from its two sides.
      return has('a') && has('b') && (structural || running) ? [{ a: 'a', b: 'b', f: 1, filter: false }] : [];
    default: return [];
  }
}

interface Arc { to: string; f: number; filter: boolean; via?: string; ctl?: string }
type Adj = Map<string, Arc[]>;

function addArc(adj: Adj, a: string, b: string, f: number, filter: boolean, via?: string, ctl?: string) {
  if (!adj.has(a)) adj.set(a, []); if (!adj.has(b)) adj.set(b, []);
  adj.get(a)!.push({ to: b, f, filter, via, ctl }); adj.get(b)!.push({ to: a, f, filter, via, ctl });
}

/** Valid, fully attached edge? Dangling or invalid edges contribute nothing. */
export function edgeNodes(l: Layout, e: NetEdge): [string, string] | null {
  const node = (x: NetEdge['a']): { n: string; m: Medium } | null => {
    if (isFreeEnd(x)) return null;
    if (isPortEnd(x)) {
      const c = l.controls.find((q) => q.id === x.c);
      const pd = c ? portsFor(c).find((q) => q.id === x.p) : undefined;
      return pd ? { n: nodeOfPort(x.c, x.p), m: pd.medium } : null;
    }
    const j = l.net?.junctions.find((q) => q.id === x.j);
    return j ? { n: nodeOfJunction(x.j), m: j.medium } : null;
  };
  const a = node(e.a), b = node(e.b);
  if (!a || !b) return null;
  if (a.m !== e.medium || b.m !== e.medium || a.n === b.n) return null;
  return [a.n, b.n];
}

export type EdgeFault = 'dangling' | 'missing' | 'medium' | 'self' | null;
/** Why an edge carries nothing, or null when it is a proper connection. */
export function edgeFault(l: Layout, e: NetEdge): EdgeFault {
  if (isFreeEnd(e.a) || isFreeEnd(e.b)) return 'dangling';
  if (!endpointPos(l, e.a) || !endpointPos(l, e.b)) return 'missing';
  if (edgeNodes(l, e)) return null;
  const sameNode = JSON.stringify(e.a) === JSON.stringify(e.b);
  return sameNode ? 'self' : 'medium';
}

function build(l: Layout, states: States, structural: boolean, powered: boolean): Adj {
  const adj: Adj = new Map();
  for (const e of l.net?.edges ?? []) {
    const n = edgeNodes(l, e);
    if (n) addArc(adj, n[0], n[1], 1, false, e.id);
  }
  for (const c of l.controls) {
    const run = isDriverKind(c.kind) && driverRuns(states[c.id], powered);
    for (const p of passages(c, states[c.id], structural, run)) addArc(adj, nodeOfPort(c.id, p.a), nodeOfPort(c.id, p.b), p.f, p.filter, undefined, c.id);
  }
  return adj;
}

interface Best { free: number; filt: number; pf: string | null; pt: string | null; vf: Arc | null; vt: Arc | null }
/** Best path value from `src` to every node (max product of factors), split by "no filter on the path" and "passes a filter". */
export interface Reach { val: Map<string, { free: number; filt: number }>; parent: Map<string, { from: string; arc: Arc }> }

/** Bounded, cycle-safe best-path search. Each (node, filtered) state is settled once, so it ends after at most 2N pops. */
export function reach(adj: Adj, src: string, skip?: string): Reach {
  const free = new Map<string, number>([[src, 1]]);
  const filt = new Map<string, number>();
  const parent = new Map<string, { from: string; arc: Arc }>();
  const done = new Set<string>();
  const key = (n: string, f: boolean) => `${n}|${f ? 1 : 0}`;
  const parentOf = new Map<string, { fromKey: string; arc: Arc }>();
  const bound = (adj.size + 1) * 2 + 4;
  for (let it = 0; it < bound; it++) {
    let bk: string | null = null, bv = 0, bn = '', bf = false;
    for (const [n, v] of free) { const k = key(n, false); if (!done.has(k) && v > bv) { bv = v; bk = k; bn = n; bf = false; } }
    for (const [n, v] of filt) { const k = key(n, true); if (!done.has(k) && v > bv) { bv = v; bk = k; bn = n; bf = true; } }
    if (!bk) break;
    done.add(bk);
    for (const arc of adj.get(bn) ?? []) {
      if (skip && arc.ctl === skip) continue;
      const nf = bf || arc.filter;
      const nv = bv * arc.f;
      const map = nf ? filt : free;
      if (nv > (map.get(arc.to) ?? 0) + 1e-12) { map.set(arc.to, nv); parentOf.set(key(arc.to, nf), { fromKey: bk, arc }); }
    }
  }
  const val = new Map<string, { free: number; filt: number }>();
  for (const n of new Set([...free.keys(), ...filt.keys()])) val.set(n, { free: free.get(n) ?? 0, filt: filt.get(n) ?? 0 });
  // Parents of the better state per node, for path tracing.
  for (const [n, v] of val) {
    const f = v.filt > v.free;
    const p = parentOf.get(key(n, f));
    if (p) parent.set(n, { from: p.fromKey.split('|')[0], arc: p.arc });
  }
  void ({} as Best);
  return { val, parent };
}
const anyOf = (r: Reach, n: string) => { const v = r.val.get(n); return v ? Math.max(v.free, v.filt) : 0; };

/** Edge ids and objects along the best path from the search source to `n`. */
export function traceTo(r: Reach, n: string): { edges: string[]; ctls: string[] } {
  const edges: string[] = [], ctls: string[] = [];
  let cur = n; let guard = 0;
  while (r.parent.has(cur) && guard++ < 10000) {
    const p = r.parent.get(cur)!;
    if (p.arc.via) edges.push(p.arc.via);
    if (p.arc.ctl) ctls.push(p.arc.ctl);
    cur = p.from;
  }
  return { edges, ctls };
}

/* ---------------------------------------------------------------- reasons */
export type Reason =
  | 'unpowered' | 'not-cranking' | 'off' | 'no-source' | 'no-sink' | 'blocked' | 'disconnected' | 'closed' | 'filter-off' | 'ok';
export interface DriverStatus {
  id: string;
  /** Electrical availability, independent of the switch. */
  power: boolean;
  /** The switch position asks for operation. */
  switchOn: boolean;
  /** Effective, connected operation: (power OR manual drive) AND a selected drive AND a connected path. */
  effective: boolean;
  /** The selected drive (the user's setting) and whether a person is cranking. Distinct from observed output. */
  drive: 'off' | 'electric' | 'manual'; cranking: boolean;
  /** `recirc` moves room air back into rooms: it runs, but it neither supplies nor removes air. */
  role: 'supply' | 'extract' | 'recirc' | 'none';
  /** Port on the suction side, from the drawn connections. */
  up: 'a' | 'b';
  flow: number;
  filtered: boolean | null;
  reason: Reason;
}
export interface SinkPath { id: string; kind: Control['kind']; path: number }
export interface Analysis {
  drivers: Record<string, DriverStatus>;
  supplyQ: number; extractQ: number;
  /** Every effective supply path passes a filter (null when nothing is supplied). */
  supplyFiltered: boolean | null;
  /** Passive exhaust paths from an exhaust inlet to a sink, counted once per sink. */
  sinks: SinkPath[];
  /** Water and sewer penetrations: conductance contribution, by terminal object. */
  penetrations: { id: string; open: number }[];
  /** Per consumer: is it supplied or drained, and why not. */
  water: Record<string, Reason>; sewer: Record<string, Reason>;
  /** Edges that carry effective flow, and the objects along those paths. */
  flowEdges: Set<string>; flowCtls: Set<string>;
  /** Per object: why a command or the object has no effect right now ('ok' when it has one). */
  reason: Record<string, Reason>;
}

const SUPPLY_SRC = ['intake'], SUPPLY_SNK = ['diffuser'], EXH_SRC = ['exhin'], EXH_SNK = ['outlet', 'relief', 'backflow', 'reliefclosure'];

function nodesOfKind(l: Layout, kinds: string[]): { c: Control; node: string }[] {
  const out: { c: Control; node: string }[] = [];
  for (const c of l.controls) if (kinds.includes(c.kind)) for (const p of portsFor(c)) out.push({ c, node: nodeOfPort(c.id, p.id) });
  return out;
}

const cache = new WeakMap<Layout, WeakMap<object, Map<string, Analysis>>>();

/** Analysis of the layout for the given positions. Cached per layout and `states` object. */
export function analyse(l: Layout, states: States, powered: boolean): Analysis {
  let byStates = cache.get(l); if (!byStates) { byStates = new WeakMap(); cache.set(l, byStates); }
  let m = byStates.get(states); if (!m) { m = new Map(); byStates.set(states, m); }
  const k = powered ? 'p' : 'n';
  const hit = m.get(k); if (hit) return hit;
  const a = compute(l, states, powered);
  m.set(k, a);
  return a;
}

function compute(l: Layout, states: States, powered: boolean): Analysis {
  const out: Analysis = {
    drivers: {}, supplyQ: 0, extractQ: 0, supplyFiltered: null, sinks: [], penetrations: [], water: {}, sewer: {},
    flowEdges: new Set(), flowCtls: new Set(), reason: {},
  };
  if (!l.net) return out;
  const adj = build(l, states, false, powered);
  const str = build(l, states, true, powered);
  const srcN = nodesOfKind(l, SUPPLY_SRC), snkN = nodesOfKind(l, SUPPLY_SNK), exSrcN = nodesOfKind(l, EXH_SRC), exSnkN = nodesOfKind(l, EXH_SNK);

  let filteredAll = true; let anySupply = false;
  for (const c of l.controls) {
    if (!isDriverKind(c.kind)) continue;
    const sid = states[c.id];
    const sp = speedOf(sid);
    // A driver works in whichever direction its drawn connections allow: the side that reaches a source is upstream.
    const best0 = (r: Reach, ns: { node: string }[]) => ns.reduce((m2, q) => Math.max(m2, anyOf(r, q.node)), 0);
    const works = (u: string, d: string) => { const ru = reach(adj, u, c.id), rd = reach(adj, d, c.id); return (best0(ru, srcN) > 0 && best0(rd, snkN) > 0) || (best0(ru, exSrcN) > 0 && (best0(rd, exSnkN) > 0 || best0(rd, snkN) > 0)); };
    const pa = nodeOfPort(c.id, 'a'), pb = nodeOfPort(c.id, 'b');
    const [aN, bN] = !works(pa, pb) && works(pb, pa) ? [pb, pa] : [pa, pb];
    const dm = driveMode(sid);
    const canRun = driverRuns(sid, powered);
    const st: DriverStatus = { id: c.id, power: powered, switchOn: sp > 0, drive: dm.mode, cranking: dm.cranking, effective: false, up: aN === pa ? 'a' : 'b', role: 'none', flow: 0, filtered: null, reason: 'ok' };
    out.drivers[c.id] = st;
    // Structural checks first: is there any connection at all, regardless of valve positions?
    const upA = reach(adj, aN, c.id), dnA = reach(adj, bN, c.id);
    const upS = reach(str, aN, c.id), dnS = reach(str, bN, c.id);
    const best = (r: Reach, ns: { node: string }[]) => ns.reduce((m2, q) => Math.max(m2, anyOf(r, q.node)), 0);
    const bestSplit = (r: Reach, ns: { node: string }[]) => ns.reduce((m2, q) => { const v = r.val.get(q.node); return v ? { free: Math.max(m2.free, v.free), filt: Math.max(m2.filt, v.filt) } : m2; }, { free: 0, filt: 0 });
    const supUp = best(upA, srcN), supDn = best(dnA, snkN), exUp = best(upA, exSrcN), exDn = best(dnA, exSnkN);
    const supStr = best(upS, srcN) > 0 && best(dnS, snkN) > 0, exStr = best(upS, exSrcN) > 0 && best(dnS, exSnkN) > 0, reStr = best(upS, exSrcN) > 0 && best(dnS, snkN) > 0;
    const anyStr = supStr || exStr || best(upS, [...srcN, ...exSrcN]) > 0 || best(dnS, [...snkN, ...exSnkN]) > 0;
    const supplyOk = supUp > 0 && supDn > 0, extractOk = exUp > 0 && exDn > 0, recircOk = exUp > 0 && supDn > 0;
    if (sid === 'manual') st.reason = 'not-cranking';
    else if (sp === 0) st.reason = 'off';
    else if (!canRun) st.reason = 'unpowered';
    else if (supplyOk || extractOk || recircOk) st.reason = 'ok';
    else if (!supStr && !exStr && !reStr) {
      // Which side is missing?
      const upAny = best(upS, [...srcN, ...exSrcN]) > 0, dnAny = best(dnS, [...snkN, ...exSnkN]) > 0;
      st.reason = !anyStr ? 'disconnected' : !upAny ? 'no-source' : !dnAny ? 'no-sink' : 'disconnected';
    } else st.reason = 'blocked';
    out.reason[c.id] = st.reason;
    if (sp > 0 && canRun && supplyOk) {
      // A source counts once, however many paths reconverge on the sink.
      const u = bestSplit(upA, srcN), d = bestSplit(dnA, snkN);
      const free = u.free * d.free;
      const filt = Math.max(u.filt * Math.max(d.free, d.filt), u.free * d.filt);
      const q = sp * Math.max(free, filt);
      st.effective = true; st.role = 'supply'; st.flow = q; st.filtered = free === 0 && filt > 0;
      out.supplyQ += q; anySupply = true; if (!st.filtered) filteredAll = false;
      for (const s of srcN) if (anyOf(upA, s.node) > 0) { const t = traceTo(upA, s.node); t.edges.forEach((e) => out.flowEdges.add(e)); t.ctls.forEach((x) => out.flowCtls.add(x)); out.flowCtls.add(s.c.id); }
      for (const s of snkN) if (anyOf(dnA, s.node) > 0) { const t = traceTo(dnA, s.node); t.edges.forEach((e) => out.flowEdges.add(e)); t.ctls.forEach((x) => out.flowCtls.add(x)); out.flowCtls.add(s.c.id); }
      out.flowCtls.add(c.id);
    } else if (sp > 0 && canRun && extractOk) {
      st.effective = true; st.role = 'extract'; st.flow = sp * Math.min(exUp, exDn) * 0.6; out.extractQ += st.flow;
      for (const s of exSrcN) if (anyOf(upA, s.node) > 0) { const t = traceTo(upA, s.node); t.edges.forEach((e) => out.flowEdges.add(e)); t.ctls.forEach((x) => out.flowCtls.add(x)); out.flowCtls.add(s.c.id); }
      for (const s of exSnkN) if (anyOf(dnA, s.node) > 0) { const t = traceTo(dnA, s.node); t.edges.forEach((e) => out.flowEdges.add(e)); t.ctls.forEach((x) => out.flowCtls.add(x)); out.flowCtls.add(s.c.id); }
      out.flowCtls.add(c.id);
    } else if (sp > 0 && canRun && recircOk) {
      st.effective = true; st.role = 'recirc'; st.flow = sp * Math.min(exUp, supDn);
      for (const [r, ns] of [[upA, exSrcN], [dnA, snkN]] as const) for (const s of ns) if (anyOf(r, s.node) > 0) { const t = traceTo(r, s.node); t.edges.forEach((e) => out.flowEdges.add(e)); t.ctls.forEach((x) => out.flowCtls.add(x)); out.flowCtls.add(s.c.id); }
      out.flowCtls.add(c.id);
    }
  }
  out.supplyFiltered = anySupply ? filteredAll : null;

  // Passive exhaust: paths from every exhaust inlet to every sink. A sink counts once with its best path.
  const bySink = new Map<string, { c: Control; path: number }>();
  for (const s of exSrcN) {
    const r = reach(adj, s.node);
    for (const k of exSnkN) {
      const v = anyOf(r, k.node);
      if (v > (bySink.get(k.c.id)?.path ?? 0)) bySink.set(k.c.id, { c: k.c, path: v });
      if (v > 0) { const t = traceTo(r, k.node); t.edges.forEach((e) => out.flowEdges.add(e)); t.ctls.forEach((x) => out.flowCtls.add(x)); out.flowCtls.add(s.c.id); out.flowCtls.add(k.c.id); }
    }
  }
  for (const [id, v] of bySink) out.sinks.push({ id, kind: v.c.kind, path: v.path });

  // Water and sewer: a simple visible response. Penetrations leak only when the line really reaches inside.
  const wSrc = nodesOfKind(l, ['wmain']), sSnk = nodesOfKind(l, ['sout']);
  for (const c of l.controls) {
    if (c.kind === 'watertank') {
      const n = nodeOfPort(c.id, 'in');
      const open = wSrc.some((s) => anyOf(reach(adj, n), s.node) > 0), str2 = wSrc.some((s) => anyOf(reach(str, n), s.node) > 0);
      out.water[c.id] = open ? 'ok' : str2 ? 'blocked' : 'disconnected';
      out.reason[c.id] = out.water[c.id];
      if (open) { const r = reach(adj, n); for (const s of wSrc) if (anyOf(r, s.node) > 0) { const t = traceTo(r, s.node); t.edges.forEach((e) => out.flowEdges.add(e)); t.ctls.forEach((x) => out.flowCtls.add(x)); out.flowCtls.add(s.c.id); } }
    }
    if (c.kind === 'toilet') {
      const n = nodeOfPort(c.id, 'out');
      const open = sSnk.some((s) => anyOf(reach(adj, n), s.node) > 0), str2 = sSnk.some((s) => anyOf(reach(str, n), s.node) > 0);
      out.sewer[c.id] = open ? 'ok' : str2 ? 'blocked' : 'disconnected';
      out.reason[c.id] = out.sewer[c.id];
      if (open) { const r = reach(adj, n); for (const s of sSnk) if (anyOf(r, s.node) > 0) { const t = traceTo(r, s.node); t.edges.forEach((e) => out.flowEdges.add(e)); t.ctls.forEach((x) => out.flowCtls.add(x)); out.flowCtls.add(s.c.id); } }
    }
  }
  // Fixtures (v1.3): water supply and drainage are separate connections; usability is derived from both.
  // Air leakage is a THIRD, separate thing: it exists only when a fixture's trap is explicitly ineffective AND its drain
  // has a continuous open route to the sewer boundary. An intact or unknown trap adds nothing.
  for (const c of l.controls) {
    if (c.kind !== 'sink' && c.kind !== 'wc' && c.kind !== 'floordrain') continue;
    if (c.kind !== 'floordrain') {
      const n = nodeOfPort(c.id, 'w');
      const open = wSrc.some((s) => anyOf(reach(adj, n), s.node) > 0), str2 = wSrc.some((s) => anyOf(reach(str, n), s.node) > 0);
      out.water[c.id] = open ? 'ok' : str2 ? 'blocked' : 'disconnected';
      if (open) { const r = reach(adj, n); for (const s of wSrc) if (anyOf(r, s.node) > 0) { const t = traceTo(r, s.node); t.edges.forEach((e) => out.flowEdges.add(e)); t.ctls.forEach((x) => out.flowCtls.add(x)); out.flowCtls.add(s.c.id); } }
    }
    const dn = nodeOfPort(c.id, 'd');
    const dOpen = sSnk.some((s) => anyOf(reach(adj, dn), s.node) > 0), dStr = sSnk.some((s) => anyOf(reach(str, dn), s.node) > 0);
    out.sewer[c.id] = dOpen ? 'ok' : dStr ? 'blocked' : 'disconnected';
    if (dOpen) { const r = reach(adj, dn); for (const s of sSnk) if (anyOf(r, s.node) > 0) { const t = traceTo(r, s.node); t.edges.forEach((e) => out.flowEdges.add(e)); t.ctls.forEach((x) => out.flowCtls.add(x)); out.flowCtls.add(s.c.id); } }
    const bad = c.kind !== 'floordrain' && out.water[c.id] !== 'ok' ? out.water[c.id] : out.sewer[c.id];
    out.reason[c.id] = bad;
    if (dOpen && c.trap === 'ineffective') out.penetrations.push({ id: c.id, open: 1 });
  }

  // Reasons for in-line equipment: has the object any effect right now?
  for (const c of l.controls) {
    if (out.reason[c.id]) continue;
    const ports = portsFor(c);
    if (!ports.length) continue;
    const inline = ['valve', 'damper', 'filter', 'diverter', 'wvalve', 'svalve'].includes(c.kind);
    if (inline) {
      const closed = passages(c, states[c.id]).length === 0;
      const wired = ports.some((p) => adj.has(nodeOfPort(c.id, p.id)));
      out.reason[c.id] = out.flowCtls.has(c.id) ? 'ok' : closed ? (c.kind === 'filter' ? 'filter-off' : 'closed') : !wired ? 'disconnected' : 'no-source';
    } else out.reason[c.id] = out.flowCtls.has(c.id) ? 'ok' : ports.some((p) => adj.has(nodeOfPort(c.id, p.id))) ? 'no-source' : 'disconnected';
  }
  return out;
}

/** Static connectivity of the drawn network: all objects, edges and junctions that are joined to a seed, ignoring states. */
export function networkOf(l: Layout, seedEdge: string): { edges: Set<string>; ctls: Set<string>; junctions: Set<string> } {
  const edges = new Set<string>(), ctls = new Set<string>(), junctions = new Set<string>();
  const e0 = l.net?.edges.find((e) => e.id === seedEdge);
  if (!e0) return { edges, ctls, junctions };
  const str = build(l, {}, true, true);
  const e0n = edgeNodes(l, e0);
  const start = e0n ? e0n[0] : null;
  edges.add(e0.id);
  if (!start) return { edges, ctls, junctions };
  const seen = new Set<string>([start]); const q = [start];
  while (q.length) {
    const n = q.pop()!;
    for (const arc of str.get(n) ?? []) {
      if (arc.via) edges.add(arc.via);
      if (arc.ctl) ctls.add(arc.ctl);
      if (!seen.has(arc.to)) { seen.add(arc.to); q.push(arc.to); }
    }
  }
  for (const n of seen) { if (n.startsWith('j.')) junctions.add(n.slice(2)); else ctls.add(n.split('.')[0]); }
  return { edges, ctls, junctions };
}

/** Static network that contains the selected object: every edge, object and junction joined to any of its ports. */
export function networkOfControl(l: Layout, id: string): { edges: Set<string>; ctls: Set<string>; junctions: Set<string> } {
  const out = { edges: new Set<string>(), ctls: new Set<string>([id]), junctions: new Set<string>() };
  for (const e of l.net?.edges ?? []) {
    const ends = [e.a, e.b];
    if (ends.some((x) => 'c' in x && x.c === id)) {
      const n = networkOf(l, e.id);
      n.edges.forEach((x) => out.edges.add(x)); n.ctls.forEach((x) => out.ctls.add(x)); n.junctions.forEach((x) => out.junctions.add(x));
    }
  }
  return out;
}

/** Is the object electrically powered (mains or generator through the selector)? Re-exported shape used by tests. */
export type Powered = Pick<Run, 'states' | 'outage'>;
export { isJunctionEnd };
