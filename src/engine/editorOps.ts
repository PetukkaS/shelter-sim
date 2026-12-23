import { detachControl } from './netOps';
import { CONTROL_KINDS, DECOR_KINDS, isInertKind } from './kinds';
import { LIMITS } from './limits';
import { predControls } from './engine';
import type { Challenge, Control, ControlKind, DecorKind, Layout, Light, Line, Mode, Pred, SimDef } from './types';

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
    schema: 10, id: newLayoutId(), name: { fi: 'Uusi suoja', en: 'New shelter' }, fictional: true,
    world: { w: 1200, h: 800 }, rooms: [], walls: [], openings: [],
    decor: [{ id: 'indikaattori', kind: 'indicator', x: 600, y: 50, rot: 0 }],
    groups: [], controls: [], modes: [], challenges: [],
    net: { edges: [], junctions: [] },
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
  const n = l.controls.filter((c) => c.kind === kind).length + 1;
  const ctl: Control = {
    id, kind, name: { fi: `${spec.name.fi} ${n}`, en: `${spec.name.en} ${n}` }, x, y, rot,
    ...(spec.extendable ? { len: spec.w } : {}), states: clone(spec.states), initial: spec.states[0].id,
    ...(spec.readonly ? { observe: { rules: [], fallback: spec.states[0].id } } : {}),
    ...(spec.walldev ? { conn: 'wall' as const } : {}),
  };
  return { layout: { ...l, controls: [...l.controls, ctl] }, id };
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
const mapKeys = <T,>(o: Record<string, T>, f: (id: string) => string): Record<string, T> => Object.fromEntries(Object.entries(o).map(([k, v]) => [f(k), v]));
const modeRefs = (m: Mode, f: <T>(o: Record<string, T>) => Record<string, T>): Mode => {
  const { permits, temporary, ...rest } = m;
  const p = permits ? f(permits) : {}, t = temporary ? f(temporary) : {};
  return { ...rest, requires: f(m.requires), ...(Object.keys(p).length ? { permits: p } : {}), ...(Object.keys(t).length ? { temporary: t } : {}) };
};
/** Remove what a mode says about objects that `keep` rejects. A condition that names one of them goes as a whole. */
export function pruneMode(m: Mode, keep: (id: string) => boolean): Mode {
  const { condition, ...rest } = modeRefs(m, (o) => Object.fromEntries(Object.entries(o).filter(([k]) => keep(k))));
  return { ...rest, ...(condition && predControls(condition).every(keep) ? { condition } : {}) };
}
/** Set one cell of the mode matrix: a required state, or '' for unconstrained. Replaces accepted alternatives of that object. */
export function setRequirement(m: Mode, cid: string, sid: string): Mode {
  const n = modeRefs(m, (o) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== cid)));
  return sid === '' ? n : { ...n, requires: { ...n.requires, [cid]: sid } };
}
export const predsOf = (c: Challenge): Pred[] => [...(c.extra ? [c.extra] : []), ...(c.milestones ?? []).map((m) => m.when)];

export function renameControl(l: Layout, from: string, to: string): Layout {
  const f = (id: string) => (id === from ? to : id);
  const rk = (o: Record<string, string>) => mapKeys(o, f);
  return {
    ...l,
    controls: l.controls.map((c) => { const r = c.id === from ? { ...c, id: to } : c; return r.observe ? { ...r, observe: { ...r.observe, rules: r.observe.rules.map((q) => ({ ...q, when: rk(q.when) })) } } : r; }),
    modes: l.modes.map((m) => ({ ...modeRefs(m, (o) => mapKeys(o, f)), ...(m.condition ? { condition: mapPred(m.condition, f) } : {}) })),
    ...(l.lines ? { lines: l.lines.map((ln) => ({ ...ln, cabinet: f(ln.cabinet), members: ln.members.map((m) => ({ ...m, c: f(m.c) })), ...(ln.links ? { links: ln.links.map(([a, b]) => [f(a), f(b)] as [string, string]) } : {}), ...(ln.pos ? { pos: Object.fromEntries(Object.entries(ln.pos).map(([k, v]) => [f(k), v])) } : {}) })) } : {}),
    ...(l.power ? { power: { generator: f(l.power.generator) } } : {}),
    ...(l.sim ? { sim: mapSim(l.sim, f) } : {}),
    challenges: l.challenges.map((c) => ({
      ...c, start: rk(c.start),
      ...(c.extra ? { extra: mapPred(c.extra, f) } : {}),
      ...(c.milestones ? { milestones: c.milestones.map((m) => ({ ...m, when: mapPred(m.when, f) })) } : {}),
    })),
  };
}

/** Removes the control and the mechanical references to it. Predicate references stay and get flagged by validation. */
export function deleteControl(l0: Layout, id: string): Layout {
  const l1 = detachControl(l0, id);
  const l = { ...l1, openings: l1.openings.filter((o) => o.owner !== id) };
  const drop = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id));
  return {
    ...l, controls: l.controls.filter((c) => c.id !== id).map((c) => (c.observe
      ? { ...c, observe: { ...c.observe, rules: c.observe.rules.filter((r) => !(id in r.when)) } }
      : c)),
    modes: l.modes.map((m) => modeRefs(m, (o) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id)))),
    challenges: l.challenges.map((c) => ({ ...c, start: drop(c.start) })),
    // A deleted cabinet takes its line card with it; a deleted member leaves its line.
    ...(l.lines ? { lines: (l.net ? l.lines.map((ln) => (ln.cabinet === id ? { ...ln, cabinet: '' } : ln)) : l.lines.filter((ln) => ln.cabinet !== id)).map((ln) => ({ ...ln, members: ln.members.filter((m) => m.c !== id), ...(ln.links ? { links: ln.links.filter(([a, b]) => a !== id && b !== id) } : {}), ...(ln.pos ? { pos: Object.fromEntries(Object.entries(ln.pos).filter(([k]) => k !== id)) } : {}) })) } : {}),
    ...(l.power && l.power.generator === id ? { power: undefined } : {}),
    ...(l.sim ? { sim: dropSim(l.sim, id) } : {}),
  };
}

/** Sim role lists follow renames; the electrical selector is a single reference. */
function mapSim(s: SimDef, f: (id: string) => string): SimDef {
  const list = (a?: string[]) => (a ? a.map(f) : a);
  const o: SimDef = { ...s };
  for (const k of ['fans', 'extract', 'supply', 'exhaust', 'seals'] as const) if (s[k]) o[k] = list(s[k]);
  if (s.entrances) o.entrances = s.entrances.map((g) => g.map(f));
  if (s.electrical) o.electrical = f(s.electrical);
  return o;
}
function dropSim(s: SimDef, id: string): SimDef {
  const o: SimDef = { ...s };
  for (const k of ['fans', 'extract', 'supply', 'exhaust', 'seals'] as const) if (s[k]) o[k] = s[k]!.filter((x) => x !== id);
  if (s.entrances) o.entrances = s.entrances.map((g) => g.filter((x) => x !== id)).filter((g) => g.length);
  if (s.electrical === id) delete o.electrical;
  return o;
}

/* ------------------------------------------------------------------ lines (linjakortit) */

const mapLine = (l: Layout, id: string, f: (ln: Line) => Line): Layout => ({ ...l, lines: (l.lines ?? []).map((ln) => (ln.id === id ? f(ln) : ln)) });
/** Printed tag for an object: the one it already has on another line (tags are shared), else the smallest number unused on any line. */
function tagFor(l: Layout, ln: Line, cid: string): string {
  const all = (l.lines ?? []).flatMap((x) => (x.id === ln.id ? ln : x).members);
  const own = all.find((m) => m.c === cid)?.tag;
  if (own !== undefined && !ln.members.some((m) => m.tag === own)) return own;
  const used = new Set(all.map((m) => m.tag)); let n = 1; while (used.has(String(n))) n++; return String(n);
}

/** New empty line for a cabinet. The id is L1, L2 ... */
export function addLine(l: Layout, cabinet: string): { layout: Layout; id: string } | null {
  if ((cabinet && !l.controls.some((c) => c.id === cabinet && isInertKind(c.kind))) || (l.lines ?? []).length >= LIMITS.lines) return null;
  const used = new Set((l.lines ?? []).map((x) => x.id));
  let n = used.size + 1; while (used.has(`L${n}`)) n++;
  const id = `L${n}`;
  return { layout: { ...l, lines: [...(l.lines ?? []), { id, name: { fi: `Linja ${n}`, en: `Line ${n}` }, cabinet, members: [] }] }, id };
}
/** Seed a line from a group: its members in object order, tagged from 1. Groups only seed; lines stay independent afterwards. */
export function seedLineFromGroup(l: Layout, lineId: string, groupId: string): Layout {
  return mapLine(l, lineId, (ln) => {
    const have = new Set(ln.members.map((m) => m.c));
    const add = l.controls.filter((c) => c.group === groupId && !isInertKind(c.kind) && !have.has(c.id));
    const members = [...ln.members];
    for (const c of add) { if (members.length >= LIMITS.lineMembers) break; members.push({ c: c.id, tag: tagFor(l, { ...ln, members }, c.id) }); }
    return { ...ln, members };
  });
}
export const removeLine = (l: Layout, id: string): Layout => ({ ...l, lines: (l.lines ?? []).filter((x) => x.id !== id) });
export function copyLine(l: Layout, id: string, cabinet: string): { layout: Layout; id: string } | null {
  const src = (l.lines ?? []).find((x) => x.id === id);
  const made = src ? addLine(l, cabinet) : null;
  if (!src || !made) return null;
  return { id: made.id, layout: mapLine(made.layout, made.id, (ln) => ({ ...ln, name: { fi: suffixed(src.name.fi, ' (kopio)'), en: suffixed(src.name.en, ' (copy)') }, members: src.members.map((m) => ({ ...m })), ...(src.pos ? { pos: { ...src.pos } } : {}) })) };
}
export function addMember(l: Layout, lineId: string, cid: string): Layout {
  return mapLine(l, lineId, (ln) => (ln.members.some((m) => m.c === cid) || ln.members.length >= LIMITS.lineMembers ? ln : { ...ln, members: [...ln.members, { c: cid, tag: tagFor(l, ln, cid) }] }));
}
export const removeMember = (l: Layout, lineId: string, cid: string): Layout =>
  mapLine(l, lineId, (ln) => ({ ...ln, members: ln.members.filter((m) => m.c !== cid), ...(ln.pos ? { pos: Object.fromEntries(Object.entries(ln.pos).filter(([k]) => k !== cid)) } : {}) }));
export function moveMember(l: Layout, lineId: string, cid: string, dir: -1 | 1): Layout {
  return mapLine(l, lineId, (ln) => {
    const i = ln.members.findIndex((m) => m.c === cid), j = i + dir;
    if (i < 0 || j < 0 || j >= ln.members.length) return ln;
    const members = [...ln.members]; [members[i], members[j]] = [members[j], members[i]];
    return { ...ln, members };
  });
}
export const setTag = (l: Layout, lineId: string, cid: string, tag: string): Layout =>
  mapLine(l, lineId, (ln) => ({ ...ln, members: ln.members.map((m) => (m.c === cid ? { ...m, tag: tag.slice(0, LIMITS.tag) } : m)) }));
export const setPos = (l: Layout, lineId: string, cid: string, x: number, y: number): Layout =>
  mapLine(l, lineId, (ln) => ({ ...ln, pos: { ...(ln.pos ?? {}), [cid]: { x: Math.min(100, Math.max(0, Math.round(x))), y: Math.min(100, Math.max(0, Math.round(y))) } } }));
/** Back to the automatic drawing: drops authored positions. */
export const defaultDrawing = (l: Layout, lineId: string): Layout => mapLine(l, lineId, ({ pos: _p, ...ln }) => { void _p; return ln; });
/** Assign a cabinet to a line. A cabinet opens one line: a line that held it before becomes unassigned (kept, not deleted). */
export function setCabinet(l: Layout, lineId: string, cabinet: string): Layout {
  const freed: Layout = cabinet ? { ...l, lines: (l.lines ?? []).map((ln) => (ln.id !== lineId && ln.cabinet === cabinet ? { ...ln, cabinet: '' } : ln)) } : l;
  return mapLine(freed, lineId, (ln) => ({ ...ln, cabinet }));
}
/** Lines nothing opens (empty cabinet id or a cabinet that no longer exists). */
export const unassignedLines = (l: Layout): Line[] => (l.lines ?? []).filter((ln) => !ln.cabinet || !l.controls.some((c) => c.id === ln.cabinet && isInertKind(c.kind)));
/** Unassigned lines ordered by the distance from the cabinet to the nearest member of each line (lines without members last). */
export function suggestLines(l: Layout, cabinet: string): { line: Line; d: number }[] {
  const cab = l.controls.find((c) => c.id === cabinet); if (!cab) return [];
  return unassignedLines(l).map((line) => {
    let d = Infinity;
    for (const m of line.members) { const c = l.controls.find((x) => x.id === m.c); if (c) d = Math.min(d, Math.hypot(c.x - cab.x, c.y - cab.y)); }
    return { line, d };
  }).sort((a, b) => a.d - b.d || a.line.id.localeCompare(b.line.id));
}
/** The one suggestion, or null when there is none or the two nearest are equally near (then the user picks). */
export function bestSuggestion(l: Layout, cabinet: string): Line | null {
  const s = suggestLines(l, cabinet);
  if (!s.length || !Number.isFinite(s[0].d)) return null;
  if (s.length > 1 && Math.abs(s[1].d - s[0].d) < 1) return null;
  return s[0].line;
}
export const renameLine = (l: Layout, lineId: string, name: string): Layout => mapLine(l, lineId, (ln) => ({ ...ln, name: { fi: name.slice(0, LIMITS.text), en: name.slice(0, LIMITS.text) } }));

export function addLight(l: Layout, x: number, y: number, backup = false): Layout {
  if ((l.lights ?? []).length >= LIMITS.lights) return l;
  const used = new Set((l.lights ?? []).map((x2) => x2.id)); let n = used.size + 1; while (used.has(`V${n}`)) n++;
  const li: Light = { id: `V${n}`, x, y, r: backup ? 100 : 70, ...(backup ? { backup: true } : {}) };
  return { ...l, lights: [...(l.lights ?? []), li] };
}
export const updateLight = (l: Layout, id: string, p: Partial<Light>): Layout => ({ ...l, lights: (l.lights ?? []).map((x) => (x.id === id ? { ...x, ...p } : x)) });
export const removeLight = (l: Layout, id: string): Layout => ({ ...l, lights: (l.lights ?? []).filter((x) => x.id !== id) });

export function duplicateItem(l: Layout, type: 'room' | 'control' | 'decor', id: string): { layout: Layout; id: string } | null {
  const off = 30;
  if (type === 'room') {
    const r = l.rooms.find((x) => x.id === id); if (!r) return null;
    const nid = uniqueId(l, 'huone');
    const { occupants: _o, ...copy } = clone(r); void _o; // a copied room is empty: people are never duplicated
    return { layout: { ...l, rooms: [...l.rooms, { ...copy, id: nid, x: r.x + off, y: r.y + off, name: { fi: suffixed(r.name.fi, ' 2'), en: suffixed(r.name.en, ' 2') } }] }, id: nid };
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

/* ---------------------------------------------------------------- envelope roles (graph layouts) */
export type EnvRole = { kind: 'none' } | { kind: 'entrance'; group: number } | { kind: 'seal' } | { kind: 'electrical' };

/** What this object currently does for the shelter envelope: entrance group (1-based), seal, electrical cabinet or nothing. */
export function envRoleOf(l: Layout, id: string): EnvRole {
  const g = (l.sim?.entrances ?? []).findIndex((grp) => grp.includes(id));
  if (g >= 0) return { kind: 'entrance', group: g + 1 };
  if (l.sim?.seals?.includes(id)) return { kind: 'seal' };
  if (l.sim?.electrical === id) return { kind: 'electrical' };
  return { kind: 'none' };
}

/** Assign an envelope role. Entrance groups are series paths: objects with the same group number are in series. */
export function setEnvRole(l: Layout, id: string, role: EnvRole): Layout {
  const sim: SimDef = { ...(l.sim ?? {}) };
  const groups = (sim.entrances ?? []).map((g) => g.filter((x) => x !== id)).filter((g) => g.length);
  const seals = (sim.seals ?? []).filter((x) => x !== id);
  if (sim.electrical === id) delete sim.electrical;
  if (role.kind === 'entrance') {
    while (groups.length < role.group) groups.push([]);
    groups[role.group - 1] = [...groups[role.group - 1], id];
  }
  if (role.kind === 'seal') seals.push(id);
  if (role.kind === 'electrical') sim.electrical = id;
  const out = groups.filter((g) => g.length);
  if (out.length) sim.entrances = out; else delete sim.entrances;
  if (seals.length) sim.seals = seals; else delete sim.seals;
  return { ...l, sim };
}

/** Make `lineId` the one line of `cabinet`: other lines that held the cabinet become unassigned. */
export const assignLine = (l: Layout, cabinet: string, lineId: string): Layout => setCabinet(l, lineId, cabinet);
