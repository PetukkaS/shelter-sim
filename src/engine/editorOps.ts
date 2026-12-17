import { CONTROL_KINDS, DECOR_KINDS } from './kinds';
import { LIMITS } from './limits';
import type { Challenge, Control, ControlKind, DecorKind, Layout, Pred } from './types';

export const GRID = 10;
export const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;


export function allIds(l: Layout): Set<string> {
  return new Set([...l.rooms, ...l.walls, ...l.openings, ...l.decor, ...l.controls].map((x) => x.id));
}
/** Append a suffix without exceeding the shared text limit. */
export function suffixed(name: string, suffix: string): string {
  return name.length + suffix.length <= LIMITS.text ? name + suffix : name.slice(0, LIMITS.text - suffix.length) + suffix;
}
export function uniqueId(l: Layout, prefix: string): string {
  const used = allIds(l);
  for (let i = 1; i < 10000; i++) if (!used.has(`${prefix}${i}`)) return `${prefix}${i}`;
  return `${prefix}${Date.now()}`;
}
export const newLayoutId = () => `u-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

export function blankLayout(): Layout {
  return {
    schema: 2, id: newLayoutId(), name: { fi: 'Uusi suoja', en: 'New shelter' }, fictional: true,
    world: { w: 1200, h: 800 }, rooms: [], walls: [], openings: [],
    decor: [{ id: 'indikaattori', kind: 'indicator', x: 600, y: 50, rot: 0 }],
    groups: [{ id: 'ryhma1', name: { fi: 'Ryhmä 1', en: 'Group 1' } }], controls: [], modes: [], challenges: [],
  };
}

/** A copy of any layout that is safe to edit (new ID, bundled flag removed). */
export function editableCopy(src: Layout): Layout {
  const c = clone(src);
  delete c.bundled;
  c.id = newLayoutId();
  c.name = { fi: suffixed(src.name.fi, ' (kopio)'), en: suffixed(src.name.en, ' (copy)') };
  return c;
}

export function growWorld(l: Layout): Layout {
  let w = l.world.w, h = l.world.h;
  for (const r of l.rooms) { w = Math.max(w, r.x + r.w + 60); h = Math.max(h, r.y + r.h + 60); }
  for (const c of l.controls) { w = Math.max(w, c.x + 60); h = Math.max(h, c.y + 60); }
  for (const d of l.decor) { w = Math.max(w, d.x + 60); h = Math.max(h, d.y + 60); }
  w = Math.min(w, LIMITS.world); h = Math.min(h, LIMITS.world);
  return w === l.world.w && h === l.world.h ? l : { ...l, world: { w, h } };
}

export function addControl(l: Layout, kind: ControlKind, x: number, y: number, rot: 0 | 90 | 180 | 270 = 0): { layout: Layout; id: string } {
  const spec = CONTROL_KINDS[kind];
  const id = uniqueId(l, spec.code);
  const groups = l.groups.length ? l.groups : [{ id: 'ryhma1', name: { fi: 'Ryhmä 1', en: 'Group 1' } }];
  const n = l.controls.filter((c) => c.kind === kind).length + 1;
  const ctl: Control = {
    id, kind, name: { fi: `${spec.name.fi} ${n}`, en: `${spec.name.en} ${n}` }, group: groups[0].id, x, y, rot,
    ...(spec.extendable ? { len: spec.w } : {}), states: clone(spec.states), initial: spec.states[0].id,
    ...(spec.readonly ? { observe: { rules: [], fallback: spec.states[0].id } } : {}),
  };
  return { layout: { ...l, groups, controls: [...l.controls, ctl] }, id };
}
export function addDecor(l: Layout, kind: DecorKind, x: number, y: number): { layout: Layout; id: string } {
  const id = uniqueId(l, 'sis');
  return { layout: { ...l, decor: [...l.decor, { id, kind, x, y, rot: 0 }] }, id };
}

const mapPred = (p: Pred, f: (id: string) => string): Pred => {
  switch (p.t) {
    case 'is': return { ...p, c: f(p.c) };
    case 'visited': return { ...p, c: f(p.c) };
    case 'count': return { ...p, cs: p.cs.map(f) };
    case 'same': return { ...p, a: f(p.a), b: f(p.b) };
    case 'and': return { t: 'and', all: p.all.map((q) => mapPred(q, f)) };
    case 'or': return { t: 'or', any: p.any.map((q) => mapPred(q, f)) };
    case 'not': return { t: 'not', p: mapPred(p.p, f) };
    default: return p;
  }
};
export const predsOf = (c: Challenge): Pred[] => [...(c.extra ? [c.extra] : []), ...(c.milestones ?? []).map((m) => m.when)];

export function renameControl(l: Layout, from: string, to: string): Layout {
  const f = (id: string) => (id === from ? to : id);
  const rk = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [f(k), v]));
  return {
    ...l,
    controls: l.controls.map((c) => (c.id === from ? { ...c, id: to } : c)),
    modes: l.modes.map((m) => ({ ...m, requires: rk(m.requires) })),
    challenges: l.challenges.map((c) => ({
      ...c, start: rk(c.start),
      ...(c.extra ? { extra: mapPred(c.extra, f) } : {}),
      ...(c.milestones ? { milestones: c.milestones.map((m) => ({ ...m, when: mapPred(m.when, f) })) } : {}),
    })),
  };
}

/** Removes the control and the mechanical references to it. Predicate references stay and get flagged by validation. */
export function deleteControl(l: Layout, id: string): Layout {
  const drop = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id));
  return {
    ...l, controls: l.controls.filter((c) => c.id !== id).map((c) => (c.observe
      ? { ...c, observe: { ...c.observe, rules: c.observe.rules.filter((r) => !(id in r.when)) } }
      : c)),
    modes: l.modes.map((m) => ({ ...m, requires: drop(m.requires) })),
    challenges: l.challenges.map((c) => ({ ...c, start: drop(c.start) })),
  };
}

export function duplicateItem(l: Layout, type: 'room' | 'control' | 'decor', id: string): { layout: Layout; id: string } | null {
  const off = 30;
  if (type === 'room') {
    const r = l.rooms.find((x) => x.id === id); if (!r) return null;
    const nid = uniqueId(l, 'huone');
    return { layout: { ...l, rooms: [...l.rooms, { ...clone(r), id: nid, x: r.x + off, y: r.y + off, name: { fi: suffixed(r.name.fi, ' 2'), en: suffixed(r.name.en, ' 2') } }] }, id: nid };
  }
  if (type === 'decor') {
    const d = l.decor.find((x) => x.id === id); if (!d || d.kind === 'indicator') return null;
    const nid = uniqueId(l, 'sis');
    return { layout: { ...l, decor: [...l.decor, { ...clone(d), id: nid, x: d.x + off, y: d.y + off }] }, id: nid };
  }
  const c = l.controls.find((x) => x.id === id); if (!c) return null;
  const nid = uniqueId(l, CONTROL_KINDS[c.kind].code);
  return { layout: { ...l, controls: [...l.controls, { ...clone(c), id: nid, x: c.x + off, y: c.y + off, name: { fi: suffixed(c.name.fi, ' (kopio)'), en: suffixed(c.name.en, ' (copy)') } }] }, id: nid };
}

export const rotate90 = (r: 0 | 90 | 180 | 270): 0 | 90 | 180 | 270 => ((r + 90) % 360) as 0 | 90 | 180 | 270;

export function snapVal(v: number, grid: boolean, edges: number[], tol: number): number {
  let best = grid ? Math.round(v / GRID) * GRID : Math.round(v);
  let d = Infinity;
  for (const e of edges) { const dd = Math.abs(v - e); if (dd < tol && dd < d) { d = dd; best = e; } }
  return best;
}

export function edgeCoords(l: Layout, axis: 'x' | 'y', excludeId?: string): number[] {
  const out: number[] = [];
  for (const r of l.rooms) {
    if (r.id === excludeId) continue;
    out.push(axis === 'x' ? r.x : r.y, axis === 'x' ? r.x + r.w : r.y + r.h);
  }
  for (const w of l.walls) out.push(axis === 'x' ? w.x1 : w.y1, axis === 'x' ? w.x2 : w.y2);
  return out;
}

/** Nearest wall segment (room edge or free wall) to a point. */
export function nearestSegment(l: Layout, x: number, y: number, tol: number): { dir: 'h' | 'v'; x: number; y: number; a: number; b: number } | null {
  type Seg = { dir: 'h' | 'v'; c: number; a: number; b: number };
  const segs: Seg[] = [];
  for (const r of l.rooms) {
    segs.push({ dir: 'h', c: r.y, a: r.x, b: r.x + r.w }, { dir: 'h', c: r.y + r.h, a: r.x, b: r.x + r.w }, { dir: 'v', c: r.x, a: r.y, b: r.y + r.h }, { dir: 'v', c: r.x + r.w, a: r.y, b: r.y + r.h });
  }
  for (const w of l.walls) {
    if (w.y1 === w.y2) segs.push({ dir: 'h', c: w.y1, a: Math.min(w.x1, w.x2), b: Math.max(w.x1, w.x2) });
    else if (w.x1 === w.x2) segs.push({ dir: 'v', c: w.x1, a: Math.min(w.y1, w.y2), b: Math.max(w.y1, w.y2) });
  }
  let best: { d: number; s: Seg } | null = null;
  for (const s of segs) {
    const along = s.dir === 'h' ? x : y, across = s.dir === 'h' ? y : x;
    if (along < s.a - tol || along > s.b + tol) continue;
    const d = Math.abs(across - s.c);
    if (d <= tol && (!best || d < best.d)) best = { d, s };
  }
  return best ? { dir: best.s.dir, x: best.s.dir === 'h' ? x : best.s.c, y: best.s.dir === 'h' ? best.s.c : y, a: best.s.a, b: best.s.b } : null;
}

export function addOpening(l: Layout, x: number, y: number, tol: number, len = 60): { layout: Layout; id: string } | null {
  const s = nearestSegment(l, x, y, tol);
  if (!s) return null;
  const along = s.dir === 'h' ? x : y;
  const start = Math.min(Math.max(Math.round((along - len / 2) / GRID) * GRID, s.a + 10), Math.max(s.a + 10, s.b - len - 10));
  if (s.b - s.a < len + 20) return null;
  const id = uniqueId(l, 'aukko');
  return { layout: { ...l, openings: [...l.openings, { id, x: s.dir === 'h' ? start : s.x, y: s.dir === 'h' ? s.y : start, len, dir: s.dir }] }, id };
}

export const kindName = (k: ControlKind | DecorKind) => (k in CONTROL_KINDS ? CONTROL_KINDS[k as ControlKind].name : DECOR_KINDS[k as DecorKind].name);
