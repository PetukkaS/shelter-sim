/**
 * Multi-zone air model (v1.7). Plain functions, no React, no clock, no randomness.
 *
 * Each enclosed room (zone) and each connected run of duct is one well-mixed node with a pressure relative to the outside
 * air, in Pa. Nodes exchange air only through links: doors, openings, wall devices, duct parts, fans and leakage.
 *
 *   storage   (V / P0) dp/dt = sum of flows into the node          V m3, P0 = 101325 Pa, flows m3/s, isothermal
 *   orifice   Q = CD * sqrt(2 / RHO) * A * dp / (dp^2 + DP0^2)^(1/4)   A m2; linear below about DP0
 *   fan       Q = max(0, s * FAN_Q - (FAN_Q / FAN_P) * rise)       s = relative speed, rise = pressure added, Pa
 *
 * Time integration is implicit Euler with a damped Newton solve. Every flow rises with its own pressure difference, so the
 * system has one solution per step and cannot oscillate or run away. Whatever leaves one node enters the other.
 *
 * STATUS: a game model. The physical form is standard, the sizes (areas, fan curve, leakage) are GAME ASSUMPTIONS and no
 * manufacturer or official value. See docs/SIMULATION.md.
 */
import { EVENT_S, deviceState, eventTime, hasClosure, hasRelief, isDevice, manualClosed, paramsOf, recoveredAt, reliefFraction } from './devices';
import { damperFactor, speedOf } from './drive';
import { connOf, isDoorLike, isWallDevKind, portsFor } from './kinds';
import { solveDense } from './linalg';
import { analyse, edgeNodes, isDriverKind, nodeOfPort, passages } from './network';
import type { Analysis, Reason } from './network';
import { BUNDLED_HEIGHT, BUNDLED_SCALE, floorUnits } from './plan';
import { powerAvailable } from './power';
import { OUT, exteriorUnits, passOf, roomsAt, wallInfo, wallSides } from './wallconn';
import { sharedBoundaries } from './walls';
import { DEFAULT_OPEN_H, MIX_VEL, passage, zoneGraph } from './zones';
import type { Link, LinkKind, Transport } from './zones';
import type { AirState, Control, Layout, Run } from './types';

/* ------------------------------------------------------------------------------------------------ constants */
export const P0 = 101325;
/** Game pressure scale of `run.env.p`: 1 relative unit = 100 Pa. */
export const PA_PER_UNIT = 100;
const RHO = 1.2, CD = 0.61;
const K_ORIFICE = CD * Math.sqrt(2 / RHO);
/** Below about this difference (Pa) the orifice law is linear, which keeps the solver well behaved at zero flow. */
const DP0 = 0.1;
/** Fan at full speed: free delivery (m3/s) and the pressure at which it delivers nothing (Pa). */
export const FAN_Q = 0.2, FAN_P = 250;
/** Extra passage of a running fan when the pressure already drives air its way (m2). */
const FAN_OPEN = 0.01;
const EXTRACT = 0.6;
/** Effective areas in m2. */
export const AREA = { terminal: 0.05, valve: 0.04, filter: 0.02, device: 0.04, drain: 0.002 };
const CM2 = 1e-4;
/** Leakage of a closed door-like object, m2. An ordinary room door keeps an undercut: it is no pressure boundary. */
const CLOSED: Partial<Record<Control['kind'], number>> = { pdoor: 0.5 * CM2, gdoor: 0.2 * CM2, pesc: 0.3 * CM2, phatch: 0.3 * CM2, hatch: 0.3 * CM2, door: 200 * CM2 };
/** Default shell leakage, cm2 per m2 of exterior wall, when the layout does not state `leakage`. */
export const DEFAULT_LEAKAGE = 0.01;
const DUCT_V = 0.05;
const DEFAULT_WIDTH = 60;
/** Overpressure of the synthetic reverse event at exterior openings, Pa. */
export const GUST_PA = 100;
/** Volume of a layout that draws no rooms at all, m3. */
const LUMPED_V = 250;

const TOL = 1e-10;
const EXT = -1;

/* ------------------------------------------------------------------------------------------------- topology */
export type AirLinkKind = LinkKind | 'device' | 'entrance' | 'duct' | 'terminal' | 'fan' | 'leak' | 'drain';
/** What a link offers right now. `two` passes both ways, `fwd` and `relief` only from a to b. Areas in m2. */
interface Cond { two: number; fwd: number; relief: number; ctl?: Control; fan: number; fanRate: number }
const none = (): Cond => ({ two: 0, fwd: 0, relief: 0, fan: 0, fanRate: 1 });
const area = (two: number, fwd = 0): Cond => ({ ...none(), two, fwd });

interface Ctx { states: Record<string, string>; an: Analysis; powered: boolean; simMs: number; reverseAt: number | null | undefined }
export interface AirNode { id: string; zone: boolean; volume: number }
export interface AirLink {
  id: string; kind: AirLinkKind; control?: string;
  /** Node indices, -1 = the outside. Positive flow runs from a to b. */
  a: number; b: number;
  /** The synthetic reverse event acts on this exterior end. */
  gust: boolean;
  cond: (x: Ctx) => Cond;
  /** Equipment ports at the a and b end, for drawing the direction of a flow. One entry for a terminal. */
  ports?: string[];
  /** Two-way exchange an open passage allows when no net flow runs through it, m3/s. Absent on one-way and ducted parts. */
  mix?: (states: Record<string, string>) => number;
  /** The opening depends on time or pressure, so it is evaluated every step. */
  device?: Control;
}
export interface Topology {
  nodes: AirNode[]; links: AirLink[]; index: Map<string, number>;
  /** Index of the zone the shelter instruments read: the largest one. -1 when there are no rooms. */
  ref: number;
  /** Zone index -> metres of wall facing the outside. */
  exterior: number[];
  conds: WeakMap<object, { p?: Cond[]; n?: Cond[] }>;
}

const byLayout = new WeakMap<Layout, Topology>();
const byRooms = new WeakMap<object, { key: unknown[]; topo: Topology }>();
const keyOf = (l: Layout): unknown[] => [l.openings, l.controls, l.cuts, l.spaces, l.net, l.sim, l.scale, l.height, l.leakage];

/** Nodes and links of a layout. Cached until the rooms, openings, objects, connections or dimensions change. */
export function topology(l: Layout): Topology {
  const hit = byLayout.get(l); if (hit) return hit;
  const key = keyOf(l), near = byRooms.get(l.rooms);
  const topo = near && near.key.every((k, i) => k === key[i]) ? near.topo : build(l);
  byRooms.set(l.rooms, { key, topo }); byLayout.set(l, topo);
  return topo;
}

const series = (as: number[]): number => (as.length && as.every((a) => a > 0) ? 1 / Math.sqrt(as.reduce((s, a) => s + 1 / (a * a), 0)) : 0);

function build(l0: Layout): Topology {
  // Uncalibrated plans get the documented default scale and height, for the air model only.
  const l: Layout = { ...l0, scale: l0.scale && l0.scale > 0 ? l0.scale : BUNDLED_SCALE, height: l0.height ?? BUNDLED_HEIGHT };
  const scale = l.scale as number;
  const ctl = new Map(l.controls.map((c) => [c.id, c]));
  const nodes: AirNode[] = [], links: AirLink[] = [], index = new Map<string, number>();
  const node = (id: string, zone: boolean, volume: number): number => { index.set(id, nodes.length); nodes.push({ id, zone, volume }); return nodes.length - 1; };
  const add = (id: string, kind: AirLinkKind, a: number, b: number, cond: AirLink['cond'], o: Partial<AirLink> = {}) => { if (a !== b) links.push({ id, kind, a, b, cond, gust: false, ...o }); };
  const topo: Topology = { nodes, links, index, ref: -1, exterior: [], conds: new WeakMap() };

  const doorWidth = (c: Control) => { const op = l.openings.find((o) => o.owner === c.id); return { w: (op?.len ?? DEFAULT_WIDTH) * scale, h: op?.h ?? DEFAULT_OPEN_H }; };
  const doorArea = (c: Control | undefined, sid: string | undefined): number => { if (!c) return 0; if (sid !== 'open') return CLOSED[c.kind] ?? 0.3 * CM2; const d = doorWidth(c); return d.w * d.h; };
  const leakPerM2 = Math.max(0, l.leakage ?? DEFAULT_LEAKAGE) * CM2;
  const entrance = (id: string, zone: number, ids: string[]) => {
    const through = (s: Record<string, string>) => series(ids.map((i) => doorArea(ctl.get(i), s[i])));
    // Doors in series let air in both ways only while every one of them is open.
    add(id, 'entrance', zone, EXT, (x) => area(through(x.states)), { mix: (s) => (ids.every((i) => s[i] === 'open') ? MIX_VEL * through(s) : 0), ...(ids.length === 1 ? { control: ids[0] } : {}) });
  };

  if (!l.net) { legacy(); return topo; }

  /* zones, doors, openings and wall devices: from the geometry */
  const g = zoneGraph(l);
  for (const z of g.zones) node(z.id, true, Math.max(1, z.volume ?? 1));
  topo.ref = nodes.reduce((best, z, i) => (best < 0 || z.volume > nodes[best].volume ? i : best), -1);
  const zi = (z: string) => (z === OUT ? EXT : index.get(z)!);
  const cellZone = (cell: string | null | undefined): number | null => (!cell ? null : cell === OUT ? EXT : g.zoneOf[cell] !== undefined ? zi(g.zoneOf[cell]) : null);
  for (const k of g.links) {
    const open = k.width * scale * k.height;
    const c = k.control ? ctl.get(k.control) : undefined;
    // A one-way link and a link with an exterior `a` are both kept as drawn: positive flow is a -> b.
    add(k.id, k.kind, zi(k.a), zi(k.b), k.kind === 'door'
      ? (x) => area(doorArea(c, x.states[c!.id]))
      : (x) => { const f = passage(l, k, x.states) * open; return k.oneWay ? area(0, f) : area(f); },
    { ...(c ? { control: c.id } : {}), gust: k.kind === 'vent', ...(k.oneWay ? {} : { mix: (s: Record<string, string>) => MIX_VEL * open * passage(l, k, s) }) });
  }
  for (const c of l.controls) {
    if (!isDevice(c.kind) || !isWallDevKind(c.kind) || connOf(c) !== 'wall') continue;
    const info = wallInfo(l, c);
    if (!info.exterior && !info.internal) continue;
    if (info.problem && info.problem !== 'internal') continue;
    const rev = passOf(l, c) === 'b2f' || (info.exterior && info.sides.front === OUT);
    const f = cellZone(info.sides.front), b = cellZone(info.sides.back);
    if (f === null || b === null) continue;
    add(c.id, 'device', rev ? b : f, rev ? f : b, none, { control: c.id, device: c, gust: info.exterior });
  }

  /* shell leakage: only where a wall really faces the outside */
  g.zones.forEach((z, i) => {
    let wall = 0, metres = 0;
    for (const id of z.cells) {
      const r = l.rooms.find((q) => q.id === id)!;
      const m = exteriorUnits(l, r) * scale;
      metres += m; wall += m * (r.height ?? (l.height as number));
    }
    topo.exterior[i] = metres;
    const a = wall * leakPerM2;
    if (a > 0) add(`leak:${z.id}`, 'leak', i, EXT, () => area(a));
  });

  /* entrances and seals that the drawing does not place in a wall still describe the enclosure */
  const placed = new Set(links.map((k) => k.control));
  if (topo.ref >= 0) {
    (l.sim?.entrances ?? []).forEach((grp, i) => { const ids = grp.filter((id) => ctl.has(id)); if (ids.length && !ids.some((id) => placed.has(id))) entrance(`entrance:${i + 1}`, topo.ref, ids); });
    for (const id of l.sim?.seals ?? []) { const c = ctl.get(id); if (c && isDoorLike(c) && !placed.has(id)) entrance(`seal:${id}`, topo.ref, [id]); }
  }

  /* ducts: ports and junctions joined by drawn runs share a node; an unwired port carries nothing */
  const parent = new Map<string, string>();
  const find = (x: string): string => { let r = x; while (parent.get(r) !== r) r = parent.get(r)!; parent.set(x, r); return r; };
  for (const e of l.net.edges) {
    if (e.medium !== 'air') continue;
    const n = edgeNodes(l, e); if (!n) continue;
    for (const q of n) if (!parent.has(q)) parent.set(q, q);
    const [a, b] = [find(n[0]), find(n[1])].sort();
    parent.set(b, a);
  }
  for (const q of [...parent.keys()].sort()) { const r = find(q); if (!index.has(`duct:${r}`)) node(`duct:${r}`, false, DUCT_V); }
  const duct = (c: Control, port: string): number | null => { const k = nodeOfPort(c.id, port); return parent.has(k) ? index.get(`duct:${find(k)}`)! : null; };
  const zoneNear = (c: Control): number => {
    if (c.anchor && !c.unresolved) { const s = wallSides(l, c); for (const q of [s.front, s.back]) { const z = cellZone(q); if (z !== null && z !== EXT) return z; } }
    for (const [dx, dy] of [[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10]]) { const r = roomsAt(l, c.x + dx, c.y + dy)[0]; const z = cellZone(r); if (z !== null) return z; }
    return EXT;
  };
  const open = () => area(AREA.terminal);
  for (const c of l.controls) {
    const airPorts = portsFor(c).filter((p) => p.medium === 'air');
    if (!airPorts.length) continue;
    if (airPorts.length === 1) {
      const d = duct(c, airPorts[0].id); if (d === null) continue;
      const before = links.length;
      if (c.kind === 'intake') add(c.id, 'terminal', EXT, d, open, { control: c.id });
      else if (c.kind === 'diffuser') add(c.id, 'terminal', d, zoneNear(c), open, { control: c.id });
      else if (c.kind === 'exhin') add(c.id, 'terminal', zoneNear(c), d, open, { control: c.id });
      else if (c.kind === 'outlet') add(c.id, 'terminal', d, EXT, open, { control: c.id, gust: true });
      else if (isDevice(c.kind)) add(c.id, 'device', d, EXT, none, { control: c.id, device: c, gust: true });
      // The port is at the duct end of the link.
      for (const k of links.slice(before)) k.ports = k.a === d ? [airPorts[0].id, ''] : ['', airPorts[0].id];
      continue;
    }
    if (isDriverKind(c.kind)) {
      const a = duct(c, 'a'), b = duct(c, 'b'); if (a === null || b === null) continue;
      add(c.id, 'fan', a, b, (x) => {
        const d = x.an.drivers[c.id];
        if (!d?.effective) return none();
        const s = speedOf(x.states[c.id]);
        return { ...none(), fan: d.up === 'a' ? s : -s, fanRate: d.role === 'extract' ? EXTRACT : 1 };
      }, { control: c.id, ports: ['a', 'b'] });
      continue;
    }
    for (const q of passages(c, undefined, true)) {
      const a = duct(c, q.a), b = duct(c, q.b); if (a === null || b === null) continue;
      const full = c.kind === 'filter' ? AREA.filter : AREA.valve;
      add(airPorts.length > 2 ? `${c.id}.${q.b}` : c.id, 'duct', a, b, (x) => {
        const now = passages(c, x.states[c.id]).find((y) => y.a === q.a && y.b === q.b);
        return area(now ? full * (c.kind === 'filter' ? 1 : now.f) : 0);
      }, { control: c.id, ports: [q.a, q.b] });
    }
  }
  /* an ineffective trap with an open drain route to the outside */
  for (const c of l.controls) if (c.trap === 'ineffective') add(`drain:${c.id}`, 'drain', zoneNear(c), EXT, (x) => area(x.an.penetrations.some((p) => p.id === c.id) ? AREA.drain : 0), { control: c.id });
  return topo;

  /** Layouts without a drawn network: one lumped zone with the role lists of `sim`. Same solver, same constants. */
  function legacy() {
    const sim = l.sim ?? {};
    const vol = l.rooms.reduce((s, r) => s + r.w * r.h * scale * scale * (r.height ?? (l.height as number)), 0);
    const z = node('suoja', true, vol > 0 ? vol : LUMPED_V); topo.ref = z;
    const sh = sharedBoundaries(l).reduce((s, q) => s + 2 * (q.b - q.a), 0);
    topo.exterior[z] = Math.max(0, l.rooms.reduce((s, r) => s + 2 * (r.w + r.h), 0) - sh) * scale;
    const a = topo.exterior[z] * (l.height as number) * leakPerM2;
    if (a > 0) add('leak:suoja', 'leak', z, EXT, () => area(a));
    (sim.entrances ?? []).forEach((ids, i) => entrance(`entrance:${i + 1}`, z, ids));
    const part = (c: Control | undefined, sid: string | undefined): number => {
      if (!c || !sid) return 0;
      if (c.kind === 'filter') return sid === 'inline' ? AREA.filter : AREA.valve;
      return AREA.valve * (sid === 'open' || sid === 'run' || sid === 'on' ? 1 : damperFactor(sid));
    };
    for (const id of sim.seals ?? []) {
      const c = ctl.get(id); if (!c) continue;
      if (isDoorLike(c)) { entrance(`seal:${id}`, z, [id]); continue; }
      const f = c.kind === 'wvalve' ? 0.23 : c.kind === 'svalve' ? 0.49 : 0.2;
      add(`seal:${id}`, 'entrance', z, EXT, (x) => area(0.2 * CM2 + f * part(c, x.states[id])), { control: id });
    }
    for (const id of sim.exhaust ?? []) add(id, 'duct', z, EXT, (x) => area(part(ctl.get(id), x.states[id])), { control: id });
    const fan = (id: string, rate: number) => (x: Ctx): Cond => ({ ...none(), fan: x.powered ? speedOf(x.states[id]) : 0, fanRate: rate });
    const fans = sim.fans ?? [];
    if (fans.length) {
      const d = node('duct:supply', false, DUCT_V);
      for (const id of fans) add(id, 'fan', EXT, d, fan(id, 1), { control: id });
      const ids = sim.supply ?? [];
      add('supply', 'duct', d, z, (x) => area(series([AREA.terminal, ...ids.map((id) => part(ctl.get(id), x.states[id]))])));
    }
    for (const id of sim.extract ?? []) add(`extract:${id}`, 'fan', z, EXT, fan(id, EXTRACT), { control: id });
  }
}

/* --------------------------------------------------------------------------------------------------- flows */
export type AirRun = Pick<Run, 'states' | 'outage'> & { reverseAt?: number | null; simMs?: number };

/** Opening of a relief or closure device. Outside its event timeline the relief part is solved together with the pressure. */
function deviceCond(k: AirLink, c: Control, x: Ctx, d: number): Cond {
  if (manualClosed(c, x.states)) return none();
  const q = paramsOf(c), t = eventTime(x.simMs, x.reverseAt), A = AREA.device;
  const event = t !== null && t < EVENT_S && k.gust;
  if (event || (t !== null && hasClosure(c.kind) && !recoveredAt(c, t))) {
    const f = deviceState(c, d / PA_PER_UNIT, x.simMs, x.reverseAt).fraction;
    return event ? area(A * f) : area(A * q.residual, A * Math.max(0, f - q.residual));
  }
  if (hasRelief(c.kind)) return { ...area(A * q.residual), relief: c.flow === 'in' ? 0 : A * (1 - q.residual), ctl: c };
  return c.flow === 'both' ? area(A) : area(A * q.residual, A * (1 - q.residual));
}

function conditions(l: Layout, topo: Topology, run: AirRun, p: number[]): Cond[] {
  const powered = powerAvailable(l, run);
  const x: Ctx = { states: run.states, an: analyse(l, run.states, powered), powered, simMs: run.simMs ?? 0, reverseAt: run.reverseAt };
  let memo = topo.conds.get(run.states); if (!memo) { memo = {}; topo.conds.set(run.states, memo); }
  const key = powered ? 'p' : 'n';
  const base = memo[key] ?? (memo[key] = topo.links.map((k) => (k.device ? none() : k.cond(x))));
  if (!topo.links.some((k) => k.device)) return base;
  return topo.links.map((k, i) => (k.device ? deviceCond(k, k.device, x, (k.a < 0 ? 0 : p[k.a]) - (k.b < 0 ? 0 : p[k.b])) : base[i]));
}

let fq = 0, fg = 0; // flow and its slope, written by the two functions below to avoid allocating per link
function orifice(a: number, d: number) {
  const s2 = d * d + DP0 * DP0, r = Math.sqrt(Math.sqrt(s2));
  fq += (K_ORIFICE * a * d) / r; fg += ((K_ORIFICE * a) / r) * (1 - (d * d) / (2 * s2));
}
/** Flow a -> b in m3/s for the difference d = p(a) - p(b). Never falls when d rises. */
function flowOf(c: Cond, d: number) {
  fq = 0; fg = 0;
  if (c.two > 0) orifice(c.two, d);
  if (d > 0) {
    if (c.fwd > 0) orifice(c.fwd, d);
    if (c.relief > 0) {
      const f = reliefFraction(c.ctl!, d / PA_PER_UNIT);
      if (f.fraction > 0) { const q0 = fq, g0 = fg; orifice(c.relief, d); const q = fq - q0, g = fg - g0; fq = q0 + q * f.fraction; fg = g0 + g * f.fraction + (q * f.slope) / PA_PER_UNIT; }
    }
  }
  if (c.fan !== 0) {
    const dir = c.fan > 0 ? 1 : -1, k = FAN_Q / FAN_P, dd = d * dir;
    const q = c.fan * dir * FAN_Q * c.fanRate + k * dd;
    if (q > 0) { fq += dir * q; fg += k; }
    if (dd > 0) orifice(FAN_OPEN, d);
  }
}

const gustNow = (run: AirRun): number => { const t = eventTime(run.simMs ?? 0, run.reverseAt); return t !== null && t < EVENT_S ? GUST_PA : 0; };

interface Solved { p: number[]; q: number[] }
function flows(topo: Topology, cs: Cond[], p: number[], gust: number, q: number[], net: number[], jac?: number[][]) {
  net.fill(0);
  topo.links.forEach((k, i) => {
    const e = k.gust ? gust : 0;
    flowOf(cs[i], (k.a < 0 ? e : p[k.a]) - (k.b < 0 ? e : p[k.b]));
    q[i] = fq;
    if (k.a >= 0) net[k.a] -= fq;
    if (k.b >= 0) net[k.b] += fq;
    if (jac && fg > 0) {
      if (k.a >= 0) { jac[k.a][k.a] += fg; if (k.b >= 0) jac[k.a][k.b] -= fg; }
      if (k.b >= 0) { jac[k.b][k.b] += fg; if (k.a >= 0) jac[k.b][k.a] -= fg; }
    }
  });
}

/** One implicit step. Returns the start state itself when nothing moves. */
function solve(topo: Topology, cs: Cond[], start: number[], dt: number, gust: number, depth = 0): Solved {
  const n = topo.nodes.length;
  const cap = topo.nodes.map((z) => z.volume / P0 / dt);
  const net = new Array<number>(n).fill(0), q = new Array<number>(topo.links.length).fill(0);
  let p = start.slice();
  const norm = (x: number[]) => { let s = 0; for (let i = 0; i < n; i++) s = Math.max(s, Math.abs(net[i] - cap[i] * (x[i] - start[i]))); return s; };
  const energy = (x: number[]) => { let s = 0; for (let i = 0; i < n; i++) { const f = net[i] - cap[i] * (x[i] - start[i]); s += f * f; } return s; };
  flows(topo, cs, p, gust, q, net);
  let err = norm(p), en = energy(p);
  if (err <= TOL) return { p: start, q };
  for (let it = 0; it < 60 && err > TOL; it++) {
    const jac = Array.from({ length: n }, (_, i) => { const r = new Array<number>(n).fill(0); r[i] = cap[i]; return r; });
    flows(topo, cs, p, gust, q, net, jac);
    const step = solveDense(jac, net.map((v, i) => v - cap[i] * (p[i] - start[i])));
    let f = 1, best: number[] | null = null;
    for (let h = 0; h < 40; h++, f /= 2) {
      const x = p.map((v, i) => v + f * step[i]);
      flows(topo, cs, x, gust, q, net);
      const e = energy(x);
      if (e < en) { best = x; en = e; break; }
    }
    if (!best) break; // rounding floor
    p = best; err = norm(p);
  }
  flows(topo, cs, p, gust, q, net);
  if (norm(p) > 1e-7 && depth < 8) {
    const half = solve(topo, cs, start, dt / 2, gust, depth + 1);
    const rest = solve(topo, cs, half.p, dt / 2, gust, depth + 1);
    return { p: rest.p, q: half.q.map((v, i) => (v + rest.q[i]) / 2) };
  }
  // The stored pressures follow from the flows themselves, so storage and exchange balance exactly.
  return { p: start.map((v, i) => v + net[i] / cap[i]), q };
}

/* --------------------------------------------------------------------------------------------------- state */
const toArray = (topo: Topology, air: AirState | undefined): number[] => topo.nodes.map((n) => air?.p[n.id] ?? 0);
const toState = (topo: Topology, p: number[]): AirState => ({ p: Object.fromEntries(topo.nodes.map((n, i) => [n.id, p[i]])) });

/** The same pressure everywhere: used when only a dial reading is known. */
export const uniformAir = (l: Layout, pa: number): AirState => ({ p: Object.fromEntries(topology(l).nodes.map((n) => [n.id, pa])) });

export interface AirStep { air: AirState; transport: Transport; /** Air entering from outside, m3/s. */ exchange: number }

const exchangeOf = (topo: Topology, q: number[]): number => topo.links.reduce((s, k, i) => s + (k.a < 0 ? Math.max(0, q[i]) : k.b < 0 ? Math.max(0, -q[i]) : 0), 0);

/** Advance every node by dt seconds from its own current pressure. The only way pressure ever changes. */
export function stepAir(l: Layout, run: AirRun, air: AirState, dt: number): AirStep {
  const topo = topology(l);
  const p = toArray(topo, air);
  const r = solve(topo, conditions(l, topo, run, p), p, dt, gustNow(run));
  return { air: r.p === p ? air : toState(topo, r.p), transport: { nodes: topo.nodes, links: topo.links, q: r.q, p0: p, p1: r.p }, exchange: exchangeOf(topo, r.q) };
}

/** Pressures the current positions lead to, from an equalised start. The reverse event is ignored: it is transient. */
export function steadyAir(l: Layout, run: AirRun): { air: AirState; exchange: number } {
  const topo = topology(l);
  const still = { ...run, reverseAt: null };
  let p = topo.nodes.map(() => 0), q: number[] = [];
  for (const dt of [1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e6]) { const r = solve(topo, conditions(l, topo, still, p), p, dt, 0); p = r.p; q = r.q; }
  return { air: toState(topo, p), exchange: exchangeOf(topo, q) };
}

/** Pressure of the reference room in Pa. */
export const referencePa = (l: Layout, air: AirState | undefined): number => { const t = topology(l); return t.ref < 0 ? 0 : air?.p[t.nodes[t.ref].id] ?? 0; };

/** Stored pressures that still fit the layout: finite, bounded, known nodes. Null when nothing usable is stored. */
export function sanitiseAir(l: Layout, raw: unknown, fallback: AirState): AirState | null {
  const src = raw && typeof raw === 'object' ? (raw as { p?: unknown }).p : null;
  if (!src || typeof src !== 'object') return null;
  const o = src as Record<string, unknown>;
  const topo = topology(l);
  const p: Record<string, number> = {};
  for (const n of topo.nodes) {
    const v = Object.prototype.hasOwnProperty.call(o, n.id) ? o[n.id] : undefined;
    p[n.id] = typeof v === 'number' && Number.isFinite(v) ? Math.min(P_LIMIT, Math.max(-P_LIMIT, v)) : fallback.p[n.id];
  }
  return { p };
}
/** No fan or event of the model can exceed this, Pa. */
const P_LIMIT = 500;

/* ------------------------------------------------------------------------------------------------ readings */
interface Now { topo: Topology; p: number[]; q: number[]; cs: Cond[] }
/** Flows that belong to the run's present pressures and positions. */
function now(l: Layout, run: AirRun & { air?: AirState }): Now {
  const topo = topology(l), p = toArray(topo, run.air);
  const cs = conditions(l, topo, run, p);
  const q = new Array<number>(topo.links.length).fill(0);
  flows(topo, cs, p, gustNow(run), q, new Array<number>(p.length).fill(0));
  return { topo, p, q, cs };
}
const lps = (q: number) => q * 1000;

export interface RoomReading {
  id: string; name: { fi: string; en: string };
  /** m2, m and m3. Defaults (0.02 m per unit, 2.5 m) when the plan is uncalibrated; `calibrated` tells which. */
  area: number; height: number; volume: number; calibrated: boolean;
  /** Relative to the outside air. */
  pressurePa: number;
  inflowLps: number; outflowLps: number;
  /** Relative marker concentration 0..1, or null when no marker is in use. */
  marker: number | null;
  /** People in the room. */
  occupants: number;
  /** CO2 in ppm, or null when the run has none. */
  co2Ppm: number | null;
  /** Boundary with the outside: length of outer wall in m and the air passing it now. */
  exterior: { wallM: number; inLps: number; outLps: number };
}
/** One reading per enclosed room (merged cells are one room). */
export function roomReadings(l: Layout, run: Pick<Run, 'states' | 'outage' | 'air' | 'marker' | 'simMs' | 'reverseAt' | 'occupants' | 'co2'>): RoomReading[] {
  if (!l.net) return [];
  const { topo, p, q } = now(l, run);
  const g = zoneGraph(l), s = l.scale && l.scale > 0 ? l.scale : BUNDLED_SCALE;
  return g.zones.map((z) => {
    const i = topo.index.get(z.id)!;
    const a = z.cells.reduce((m, id) => { const r = l.rooms.find((x) => x.id === id)!; return m + floorUnits(l, r) * s * s; }, 0);
    let inn = 0, out = 0, ein = 0, eout = 0;
    topo.links.forEach((k, n) => {
      if (k.a !== i && k.b !== i) return;
      const v = k.b === i ? q[n] : -q[n], ext = k.a < 0 || k.b < 0;
      if (v > 0) { inn += v; if (ext) ein += v; } else { out -= v; if (ext) eout -= v; }
    });
    const volume = topo.nodes[i].volume;
    return { id: z.id, name: z.name, area: a, height: volume / a, volume, calibrated: g.calibrated, pressurePa: p[i], inflowLps: lps(inn), outflowLps: lps(out), marker: run.marker ? run.marker.c[z.id] ?? 0 : null, occupants: run.occupants?.[z.id] ?? 0, co2Ppm: run.co2?.[z.id] !== undefined ? run.co2[z.id] * 1e6 : null, exterior: { wallM: topo.exterior[i], inLps: lps(ein), outLps: lps(eout) } };
  });
}

export interface Airflow { id: string; kind: AirLinkKind; /** Room id, `duct:...` or 'out'. */ from: string; to: string; /** Always from `from` to `to`, never negative. */ lps: number; control?: string; x?: number; y?: number; /** Equipment ports at the `from` and `to` end ('' where that end is a room or outside). */ ports?: string[] }
/** Every passage that exists, with the direction air takes through it now. */
export function airflows(l: Layout, run: AirRun & { air?: AirState }): Airflow[] {
  const { topo, q } = now(l, run);
  const at = new Map<string, Link>(l.net ? zoneGraph(l).links.map((k) => [k.id, k]) : []);
  const nm = (i: number) => (i < 0 ? OUT : topo.nodes[i].id);
  return topo.links.map((k, i) => {
    const back = q[i] < 0, c = k.control ? l.controls.find((x) => x.id === k.control) : undefined, pos = at.get(k.id) ?? c;
    return { id: k.id, kind: k.kind, from: nm(back ? k.b : k.a), to: nm(back ? k.a : k.b), lps: lps(Math.abs(q[i])), ...(k.control ? { control: k.control } : {}), ...(pos ? { x: pos.x, y: pos.y } : {}), ...(k.ports ? { ports: back ? [...k.ports].reverse() : k.ports } : {}) };
  });
}

/** Signed flow by link id in m3/s, in the orientation of the link itself. For `linkFlux`. */
export function linkFlows(l: Layout, run: AirRun & { air?: AirState }): Record<string, number> {
  const { topo, q } = now(l, run);
  return Object.fromEntries(topo.links.map((k, i) => [k.id, q[i]]));
}

export interface DeviceReading {
  id: string;
  /** What the player selected. */
  setting: string;
  /** Actual effective passage, 0..1 of fully open. For a blower: its actual relative speed. */
  opening: number;
  /** Position the automatic part takes on its own, or null for a manual object. */
  automatic: number | null;
  /** Pressure difference across the object, Pa. */
  dpPa: number;
  /** Signed: positive from `from` to `to`. */
  lps: number; from: string; to: string;
  /** Why it has no effect ('ok' when it has one). */
  reason: Reason;
}
/** Selected setting against actual state, for every object that air can pass. */
export function deviceReadings(l: Layout, run: AirRun & { air?: AirState }): Record<string, DeviceReading> {
  const { topo, p, q, cs } = now(l, run);
  const an = analyse(l, run.states, powerAvailable(l, run));
  const nm = (i: number) => (i < 0 ? OUT : topo.nodes[i].id);
  const out: Record<string, DeviceReading> = {};
  topo.links.forEach((k, i) => {
    const c = k.control ? l.controls.find((x) => x.id === k.control) : undefined;
    if (!c || (out[c.id] && Math.abs(out[c.id].lps) >= lps(Math.abs(q[i])))) return;
    const dp = (k.a < 0 ? 0 : p[k.a]) - (k.b < 0 ? 0 : p[k.b]);
    const ds = k.device ? deviceState(c, dp / PA_PER_UNIT, run.simMs ?? 0, run.reverseAt, manualClosed(c, run.states)) : null;
    const sid = run.states[c.id];
    const opening = ds ? ds.fraction : k.kind === 'fan' ? Math.abs(cs[i].fan) : isDoorLike(c) ? (sid === 'open' ? 1 : 0) : c.kind === 'filter' ? (sid === 'inline' ? 1 : 0) : c.kind === 'damper' ? damperFactor(sid) : cs[i].two + cs[i].fwd > 0 ? 1 : 0;
    out[c.id] = { id: c.id, setting: sid, opening, automatic: ds ? ds.autoFraction ?? ds.fraction : null, dpPa: dp, lps: lps(q[i]), from: nm(k.a), to: nm(k.b), reason: an.reason[c.id] ?? (opening > 0 ? 'ok' : 'closed') };
  });
  return out;
}

/** Relative pressure across one object (1 = 100 Pa) and its flow, for the equipment status texts. */
export function localAir(l: Layout, run: AirRun & { air?: AirState; env?: { p: number } }, id: string): { p: number; outLps: number | null } {
  if (!run.air) return { p: run.env?.p ?? 0, outLps: null };
  const { topo, p, q } = now(l, run);
  const i = topo.links.findIndex((k) => k.control === id);
  if (i < 0) return { p: run.env?.p ?? 0, outLps: null };
  const k = topo.links[i], d = ((k.a < 0 ? 0 : p[k.a]) - (k.b < 0 ? 0 : p[k.b])) / PA_PER_UNIT;
  return k.a < 0 ? { p: -d, outLps: -lps(q[i]) } : { p: d, outLps: lps(q[i]) };
}
