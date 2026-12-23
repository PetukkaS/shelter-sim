import type { Line, Challenge, Control, ControlKind, Decor, DecorKind, FloorKind, Layout, Mode, Room, StateDef } from '../engine/types';
import { CONTROL_KINDS } from '../engine/kinds';

export const L = (fi: string, en: string) => ({ fi, en });

export const room = (id: string, fi: string, en: string, x: number, y: number, w: number, h: number, floor: FloorKind = 'concrete'): Room =>
  ({ id, name: L(fi, en), x, y, w, h, floor });

export const dec = (id: string, kind: DecorKind, x: number, y: number, rot: 0 | 90 | 180 | 270 = 0, w?: number, h?: number): Decor =>
  ({ id, kind, x, y, rot, ...(w ? { w } : {}), ...(h ? { h } : {}) });

interface CtlOpts { rot?: 0 | 90 | 180 | 270; len?: number; initial?: string; states?: StateDef[] }
export const ctrl = (id: string, kind: ControlKind, group: string, fi: string, en: string, x: number, y: number, o: CtlOpts = {}): Control => {
  const states = o.states ?? CONTROL_KINDS[kind].states;
  return { id, kind, name: L(fi, en), ...(group ? { group } : {}), x, y, rot: o.rot ?? 0, ...(o.len ? { len: o.len } : {}), states, initial: o.initial ?? states[0].id };
};

export const mode = (id: string, fi: string, en: string, requires: Record<string, string>, more: Pick<Mode, 'permits' | 'temporary' | 'condition'> = {}): Mode => ({ id, name: L(fi, en), requires, ...more });

export const base = (p: Pick<Layout, 'id' | 'name' | 'world'> & Partial<Layout>): Layout => ({
  schema: 10, fictional: true, bundled: true, scale: 0.02, height: 2.5, rooms: [], walls: [], openings: [], decor: [], groups: [], controls: [], modes: [], challenges: [], ...p,
});

/** Example occupancy of a bundled shelter: a fictional design figure and people per room. */
export const populate = (l: Layout, capacity: number, people: Record<string, number>): Layout => ({
  ...l, capacity,
  rooms: l.rooms.map((r) => (people[r.id] ? { ...r, occupants: people[r.id] } : r)),
});

export const ch = (c: Challenge): Challenge => c;

/** A lettered line: members are numbered A1, A2 ... in the order given. `links` are physical connections between members. */
export const line = (id: string, fi: string, en: string, cabinet: string, ids: string[], links: [string, string][] = []): Line => ({
  id, name: L(fi, en), cabinet, members: ids.map((c, i) => ({ c, tag: `${id}${i + 1}` })), ...(links.length ? { links } : {}),
});

/** Translate every coordinate of a layout (used to trim empty world margins). */
export const shiftLayout = (l: Layout, dx: number, dy: number, w: number, h: number): Layout => ({
  ...l, world: { w, h },
  rooms: l.rooms.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy })),
  walls: l.walls.map((s) => ({ ...s, x1: s.x1 + dx, x2: s.x2 + dx, y1: s.y1 + dy, y2: s.y2 + dy })),
  openings: l.openings.map((o) => ({ ...o, x: o.x + dx, y: o.y + dy })),
  decor: l.decor.map((d) => ({ ...d, x: d.x + dx, y: d.y + dy })),
  controls: l.controls.map((c) => ({ ...c, x: c.x + dx, y: c.y + dy })),
});

/* ------------------------------------------------------------------ connected shelters (schema 5) */
import { addEdge, addJunction } from '../engine/netOps';
import { endpointPos, route } from '../engine/netgeo';
import type { Pt } from '../engine/netgeo';
import { mount } from '../engine/walls';
import type { Edge, Endpoint, Medium } from '../engine/types';

const ep = (s: string): Endpoint => { const i = s.indexOf('.'); return i > 0 ? { c: s.slice(0, i), p: s.slice(i + 1) } : { j: s }; };

/** Junction at a position. Ids are given so the bundled files stay readable. */
export function junction(l: Layout, id: string, medium: Medium, x: number, y: number): Layout {
  const r = addJunction(l, medium, { x, y });
  if (!r) throw new Error('junction limit');
  const net = r.layout.net!;
  return { ...r.layout, net: { ...net, junctions: net.junctions.map((j) => (j.id === r.id ? { ...j, id } : j)) } };
}

/** Draw one run between two ends, "ID.port" or a junction id, with optional waypoints. Orthogonal, like the editor. */
export function wire(l: Layout, medium: Medium, a: string, b: string, via: Pt[] = []): Layout {
  const A = endpointPos(l, ep(a)), B = endpointPos(l, ep(b));
  if (!A || !B) throw new Error(`wire ${a} ${b}: unknown end`);
  const plain = (e: string, P: Pt & { dir?: number }) => (ep(e) && 'j' in ep(e) ? { x: P.x, y: P.y } : P);
  const bends = route(plain(a, A) as never, plain(b, B) as never, via);
  const r = addEdge(l, medium, ep(a), ep(b), bends);
  if ('error' in r) throw new Error(`wire ${a} ${b}: ${r.error}`);
  return r.layout;
}
export const air = (l: Layout, ...runs: string[][]): Layout => runs.reduce((acc, [a, b]) => wire(acc, 'air', a, b), l);
export const water = (l: Layout, ...runs: string[][]): Layout => runs.reduce((acc, [a, b]) => wire(acc, 'water', a, b), l);
export const sewer = (l: Layout, ...runs: string[][]): Layout => runs.reduce((acc, [a, b]) => wire(acc, 'sewer', a, b), l);

/** Mount a wall object on a room edge. `at` is the distance from the edge start; `inward` faces into that room. */
export function mountOn(l: Layout, id: string, roomId: string, edge: Edge, at: number, inward = true): Layout {
  const into = edge === 'n' || edge === 'w' ? 1 : -1;
  return mount(l, id, { ref: roomId, edge, at, side: (inward ? into : -into) as 1 | -1 });
}

/** A line with explicit tags, so an object shared by two lines carries the same number on both. */
export const lineT = (id: string, fi: string, en: string, cabinet: string, members: [string, string][]): Line => ({
  id, name: L(fi, en), cabinet, members: members.map(([c, tag]) => ({ c, tag })),
});
export type { Edge };
