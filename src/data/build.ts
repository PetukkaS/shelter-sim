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
  return { id, kind, name: L(fi, en), group, x, y, rot: o.rot ?? 0, ...(o.len ? { len: o.len } : {}), states, initial: o.initial ?? states[0].id };
};

export const mode = (id: string, fi: string, en: string, requires: Record<string, string>): Mode => ({ id, name: L(fi, en), requires });

export const base = (p: Pick<Layout, 'id' | 'name' | 'world'> & Partial<Layout>): Layout => ({
  schema: 4, fictional: true, bundled: true, rooms: [], walls: [], openings: [], decor: [], groups: [], controls: [], modes: [], challenges: [], ...p,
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
