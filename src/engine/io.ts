import { CONTROL_KINDS, DECOR_KINDS } from './kinds';
import { CO2_LIMITS } from './co2';
import { ID_RE, LIMITS } from './limits';
import { canon } from './fingerprint';
import type { Anchor, BoundaryCut, DeviceParams, Endpoint, Junction, Medium, NetEdge, Network, SimDef, Line, Light, Observation, TermId, Challenge, Control, Decor, Group, L10n, Layout, MeterDef, Milestone, Mode, Opening, Pred, Room, Space, StateDef, Wall } from './types';

export const FORMAT = 'suojasim-layout';
/** Version 5 adds the functional network (`net`), typed ports, wall anchors, boundary cuts, device parameters and optional groups. Version 4 adds the illustrative environment wiring (`sim`), line links and the `env` condition. Version 3 adds lines (linjakaappi cards), lights and the blackout timer; all optional. Version 2 adds read-only instruments, flip, mode terminology and the equipment kinds. Version 1 files still import (see docs/MIGRATION.md). */
export const FORMAT_VERSION = 10;

const MAX = LIMITS;
const TERMS: string[] = ['valmiustila', 'ohituskaytto', 'sulkukaytto', 'suodatuskaytto'];

class Bad extends Error {}
const bad = (m: string): never => { throw new Bad(m); };

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const arr = (x: unknown, what: string, max: number): unknown[] => { if (!Array.isArray(x)) bad(`${what}: lista puuttuu`); if ((x as unknown[]).length > max) bad(`${what}: liian monta`); return x as unknown[]; };
const str = (x: unknown, what: string, max: number = LIMITS.text): string => { if (typeof x !== 'string' || x.length > max) bad(`${what}: virheellinen teksti`); return x as string; };
const id = (x: unknown, what: string): string => { const s = str(x, what, LIMITS.id); if (!ID_RE.test(s)) bad(`${what}: virheellinen tunniste "${s}"`); return s; };
const num = (x: unknown, what: string, lo = -5000, hi = 20000): number => { if (typeof x !== 'number' || !Number.isFinite(x) || x < lo || x > hi) bad(`${what}: virheellinen luku`); return x as number; };
const whole = (x: unknown, what: string, lo: number, hi: number): number => { const n = num(x, what, lo, hi); if (!Number.isInteger(n)) bad(`${what}: kokonaisluku puuttuu`); return n; };
const l10n = (x: unknown, what: string): L10n => { if (!isObj(x)) bad(`${what}: nimi puuttuu`); const o = x as Record<string, unknown>; const fi = str(o.fi, what); return { fi, en: typeof o.en === 'string' && o.en.length <= LIMITS.text ? o.en : fi }; };
const rot = (x: unknown): 0 | 90 | 180 | 270 => (x === 90 || x === 180 || x === 270 ? x : 0);

function pred(x: unknown, budget: { n: number }, depth = 0): Pred {
  if (!isObj(x) || depth > 6 || ++budget.n > MAX.pred) return bad('ehto: virheellinen');
  const o = x;
  switch (o.t) {
    case 'is': return { t: 'is', c: id(o.c, 'ehto'), s: Array.isArray(o.s) ? arr(o.s, 'ehto', 8).map((s) => id(s, 'ehto')) : id(o.s, 'ehto') };
    case 'mode': return { t: 'mode', m: id(o.m, 'ehto') };
    case 'and': return { t: 'and', all: arr(o.all, 'ehto', 20).map((q) => pred(q, budget, depth + 1)) };
    case 'or': return { t: 'or', any: arr(o.any, 'ehto', 20).map((q) => pred(q, budget, depth + 1)) };
    case 'not': return { t: 'not', p: pred(o.p, budget, depth + 1) };
    case 'visited': return { t: 'visited', c: id(o.c, 'ehto'), s: id(o.s, 'ehto') };
    case 'milestone': return { t: 'milestone', id: id(o.id, 'ehto') };
    case 'meter': return { t: 'meter', id: id(o.id, 'ehto'), min: num(o.min, 'ehto', 0, 10000) };
    case 'count': {
      if (o.op !== '>=' && o.op !== '<=' && o.op !== '==') bad('ehto: operaattori');
      return { t: 'count', cs: arr(o.cs, 'ehto', 60).map((c) => id(c, 'ehto')), s: id(o.s, 'ehto'), op: o.op as '>=' | '<=' | '==', n: num(o.n, 'ehto', 0, 200) };
    }
    case 'same': return { t: 'same', a: id(o.a, 'ehto'), b: id(o.b, 'ehto') };
    case 'env': {
      if ((o.k !== 'p' && o.k !== 'T') || (o.op !== '>=' && o.op !== '<=')) bad('ehto: ympäristö');
      return { t: 'env', k: o.k as 'p' | 'T', op: o.op as '>=' | '<=', v: num(o.v, 'ehto', -1000, 1000) };
    }
    case 'net': {
      const k = o.k;
      if (k !== 'supply' && k !== 'filtered' && k !== 'unfiltered' && k !== 'extract' && k !== 'water' && k !== 'sewer') bad('ehto: verkko');
      return { t: 'net', k: k as 'supply' };
    }
    default: return bad('ehto: tuntematon tyyppi');
  }
}

function record(x: unknown, what: string): Record<string, string> {
  if (!isObj(x)) return bad(`${what}: virheellinen`);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(x)) out[id(k, what)] = id(v, what);
  return out;
}


function anchor(o: Record<string, unknown>): Anchor {
  const e = o.edge;
  return { ref: id(o.ref, 'ankkuri'), ...(e === 'n' || e === 'e' || e === 's' || e === 'w' ? { edge: e } : {}), at: num(o.at, 'ankkuri'), side: o.side === -1 ? -1 : 1 };
}
function sidesOf(o: Record<string, unknown>): { front?: string; back?: string } {
  const s = (x: unknown) => (x === 'out' ? 'out' : id(x, 'sivu'));
  return { ...(o.front !== undefined ? { front: s(o.front) } : {}), ...(o.back !== undefined ? { back: s(o.back) } : {}) };
}
function devParams(o: Record<string, unknown>): DeviceParams {
  return { threshold: num(o.threshold, 'parametri', -1000, 1000), delay: num(o.delay, 'parametri', -1000, 1000), residual: num(o.residual, 'parametri', -1000, 1000), recovery: o.recovery === 'manual' ? 'manual' : 'auto', recoveryTime: num(o.recoveryTime, 'parametri', -1000, 1000) };
}
const medium = (x: unknown): Medium => (x === 'water' || x === 'sewer' ? x : x === 'air' ? 'air' : bad('verkko: virheellinen väliaine'));
function endpoint(x: unknown): Endpoint {
  const o = isObj(x) ? x : bad('verkko: päätepiste');
  if (typeof o.c === 'string') return { c: id(o.c, 'verkko'), p: id(o.p, 'verkko') };
  if (typeof o.j === 'string') return { j: id(o.j, 'verkko') };
  return { x: num(o.x, 'verkko'), y: num(o.y, 'verkko') };
}
function network(x: unknown): Network {
  const o = isObj(x) ? x : bad('verkko');
  const junctions: Junction[] = arr(o.junctions ?? [], 'liitokset', MAX.junctions).map((r) => { const q = isObj(r) ? r : bad('liitos'); return { id: id(q.id, 'liitos'), medium: medium(q.medium), x: num(q.x, 'liitos'), y: num(q.y, 'liitos') }; });
  const edges: NetEdge[] = arr(o.edges ?? [], 'yhteydet', MAX.edges).map((r) => {
    const q = isObj(r) ? r : bad('yhteys');
    return { id: id(q.id, 'yhteys'), medium: medium(q.medium), a: endpoint(q.a), b: endpoint(q.b), bends: arr(q.bends ?? [], 'mutkat', MAX.bends).map((b) => { const bo = isObj(b) ? b : bad('mutka'); return { x: num(bo.x, 'mutka'), y: num(bo.y, 'mutka') }; }) };
  });
  return { edges, junctions };
}

function co2Of(x: unknown): NonNullable<Layout['co2']> {
  const o = isObj(x) ? x : bad('hiilidioksidi');
  return {
    ...(o.outdoor !== undefined ? { outdoor: num(o.outdoor, 'hiilidioksidi', 0, CO2_LIMITS.ppm) } : {}), ...(o.initial !== undefined ? { initial: num(o.initial, 'hiilidioksidi', 0, CO2_LIMITS.ppm) } : {}),
    ...(o.perPerson !== undefined ? { perPerson: num(o.perPerson, 'hiilidioksidi', 0, CO2_LIMITS.perPerson) } : {}),
  };
}

const POSITION_PREDS = ['is', 'and', 'or', 'not', 'count', 'same'];
const onlyPositions = (p: Pred): boolean => POSITION_PREDS.includes(p.t) && (p.t === 'and' ? p.all.every(onlyPositions) : p.t === 'or' ? p.any.every(onlyPositions) : p.t === 'not' ? onlyPositions(p.p) : true);
/** Optional parts of a mode (schema 9): accepted positions, temporary positions and a position condition. */
function accepts(o: Record<string, unknown>): Pick<Mode, 'permits' | 'temporary' | 'condition'> {
  const lists = (x: unknown): Record<string, string[]> => {
    const src = isObj(x) ? Object.entries(x) : bad('tila: sallitut asennot');
    if (src.length > MAX.controls) bad('tila: sallitut asennot');
    return Object.fromEntries(src.map(([k, v]) => { const a = arr(v, 'tila: sallitut asennot', MAX.states).map((s) => id(s, 'tila')); if (!a.length) bad('tila: sallitut asennot'); return [id(k, 'tila'), a]; }));
  };
  const out: Pick<Mode, 'permits' | 'temporary' | 'condition'> = {};
  if (o.permits !== undefined) { const v = lists(o.permits); if (Object.keys(v).length) out.permits = v; }
  if (o.temporary !== undefined) { const v = lists(o.temporary); if (Object.keys(v).length) out.temporary = v; }
  if (o.condition !== undefined) { const p = pred(o.condition, { n: 0 }); if (!onlyPositions(p)) bad('tila: ehto saa koskea vain asentoja'); out.condition = p; }
  return out;
}

/** Whitelisting parser: copies only known fields, rejects anything else of concern. */
export function parseLayout(raw: unknown): Layout {
  if (!isObj(raw)) return bad('Tiedosto ei ole suojamääritys');
  // Migration: schemas 1 to 4 are strict subsets of schema 5, so they are read as is and written back as 5. Nothing is converted: old links stay reference-only and a layout without `net` keeps its legacy simulation.
  if (raw.schema !== undefined && raw.schema !== 1 && raw.schema !== 2 && raw.schema !== 3 && raw.schema !== 4 && raw.schema !== 5 && raw.schema !== 6 && raw.schema !== 7 && raw.schema !== 8 && raw.schema !== 9 && raw.schema !== 10) bad(`Tuntematon skeema ${String(raw.schema)}`);
  const world = isObj(raw.world) ? { w: num(raw.world.w, 'maailma', 200, 6000), h: num(raw.world.h, 'maailma', 200, 6000) } : bad('maailma puuttuu');
  const rooms: Room[] = arr(raw.rooms, 'huoneet', MAX.rooms).map((r) => {
    const o = isObj(r) ? r : bad('huone');
    const floor = o.floor;
    return { id: id(o.id, 'huone'), name: l10n(o.name, 'huone'), x: num(o.x, 'huone'), y: num(o.y, 'huone'), w: num(o.w, 'huone', 10, 6000), h: num(o.h, 'huone', 10, 6000), floor: floor === 'wood' || floor === 'tile' || floor === 'court' ? floor : 'concrete', ...(o.height !== undefined ? { height: num(o.height, 'huonekorkeus', 0.5, 50) } : {}), ...(o.occupants !== undefined ? { occupants: whole(o.occupants, 'henkilömäärä', 0, LIMITS.occupants) } : {}) };
  });
  const walls: Wall[] = arr(raw.walls ?? [], 'seinät', MAX.walls).map((r) => { const o = isObj(r) ? r : bad('seinä'); return { id: id(o.id, 'seinä'), x1: num(o.x1, 'seinä'), y1: num(o.y1, 'seinä'), x2: num(o.x2, 'seinä'), y2: num(o.y2, 'seinä') }; });
  const openings: Opening[] = arr(raw.openings ?? [], 'aukot', MAX.openings).map((r) => { const o = isObj(r) ? r : bad('aukko'); return { id: id(o.id, 'aukko'), x: num(o.x, 'aukko'), y: num(o.y, 'aukko'), len: num(o.len, 'aukko', 10, 400), dir: o.dir === 'v' ? 'v' : 'h', ...(typeof o.owner === 'string' ? { owner: id(o.owner, 'aukko') } : {}), ...(o.h !== undefined ? { h: num(o.h, 'aukon korkeus', 0.1, 50) } : {}), ...(o.sill !== undefined ? { sill: num(o.sill, 'aukon kynnys', 0, 50) } : {}) }; });
  const decor: Decor[] = arr(raw.decor ?? [], 'sisustus', MAX.decor).map((r) => {
    const o = isObj(r) ? r : bad('sisustus');
    const kind = o.kind as Decor['kind'];
    if (typeof kind !== 'string' || !(kind in DECOR_KINDS)) bad('sisustus: tuntematon tyyppi');
    return { id: id(o.id, 'sisustus'), kind, x: num(o.x, 'sisustus'), y: num(o.y, 'sisustus'), rot: rot(o.rot), ...(o.w !== undefined ? { w: num(o.w, 'sisustus', 4, 2000) } : {}), ...(o.h !== undefined ? { h: num(o.h, 'sisustus', 4, 2000) } : {}) };
  });
  const groups: Group[] = arr(raw.groups, 'ryhmät', MAX.groups).map((r) => { const o = isObj(r) ? r : bad('ryhmä'); return { id: id(o.id, 'ryhmä'), name: l10n(o.name, 'ryhmä') }; });
  const controls: Control[] = arr(raw.controls, 'ohjaimet', MAX.controls).map((r) => {
    const o = isObj(r) ? r : bad('ohjain');
    const kind = o.kind as Control['kind'];
    if (typeof kind !== 'string' || !(kind in CONTROL_KINDS)) bad('ohjain: tuntematon tyyppi');
    const states: StateDef[] = arr(o.states, 'tilat', MAX.states).map((s) => { const so = isObj(s) ? s : bad('tila'); return { id: id(so.id, 'tila'), label: l10n(so.label, 'tila') }; });
    if (!states.length) bad('ohjain: tilat puuttuvat');
    let observe: Observation | undefined;
    if (o.observe !== undefined) {
      const ob = isObj(o.observe) ? o.observe : bad('havainto');
      observe = {
        rules: arr(ob.rules ?? [], 'havainto', MAX.rules).map((r) => { const ro = isObj(r) ? r : bad('havainto'); return { when: record(ro.when ?? {}, 'havainto'), show: id(ro.show, 'havainto') }; }),
        fallback: id(ob.fallback, 'havainto'),
      };
    }
    return {
      id: id(o.id, 'ohjain'), kind, name: l10n(o.name, 'ohjain'), ...(typeof o.group === 'string' ? { group: id(o.group, 'ohjain') } : {}), x: num(o.x, 'ohjain'), y: num(o.y, 'ohjain'), rot: rot(o.rot),
      ...(isObj(o.anchor) ? { anchor: anchor(o.anchor) } : {}), ...(o.unresolved === true ? { unresolved: true } : {}), ...(isObj(o.params) ? { params: devParams(o.params) } : {}),
      ...(o.conn === 'wall' || o.conn === 'duct' ? { conn: o.conn } : {}), ...(isObj(o.sides) ? { sides: sidesOf(o.sides) } : {}), ...(o.flow === 'out' || o.flow === 'in' || o.flow === 'both' ? { flow: o.flow } : {}),
      ...(isObj(o.drive) ? { drive: { electric: o.drive.electric !== false, manual: o.drive.manual === true, speeds: o.drive.speeds === 1 || o.drive.speeds === 3 ? o.drive.speeds : 2 } } : {}),
      ...(o.steps === 3 || o.steps === 5 ? { steps: o.steps } : {}),
      ...(o.trap === 'intact' || o.trap === 'ineffective' || o.trap === 'unknown' ? { trap: o.trap } : {}),
      ...(o.mountH !== undefined ? { mountH: num(o.mountH, 'asennuskorkeus', 0, 20) } : {}),
      ...(o.closable === true && (o.kind === 'relief' || o.kind === 'reliefclosure') ? { closable: true } : {}),
      ...(o.flip === true ? { flip: true } : {}), ...(o.len !== undefined ? { len: num(o.len, 'ohjain', 20, 1200) } : {}),
      ...(isObj(o.note) ? { note: l10n(o.note, 'huomautus') } : {}), ...(observe ? { observe } : {}), states, initial: id(o.initial, 'ohjain'),
    };
  });
  const modes: Mode[] = arr(raw.modes, 'tilat', MAX.modes).map((r) => { const o = isObj(r) ? r : bad('tila'); return { id: id(o.id, 'tila'), name: l10n(o.name, 'tila'), ...(typeof o.term === 'string' && TERMS.includes(o.term as TermId) ? { term: o.term as TermId } : {}), requires: record(o.requires ?? {}, 'vaatimukset'), ...accepts(o) }; });
  const challenges: Challenge[] = arr(raw.challenges ?? [], 'haasteet', MAX.challenges).map((r) => {
    const o = isObj(r) ? r : bad('haaste');
    const budget = { n: 0 };
    const milestones: Milestone[] = arr(o.milestones ?? [], 'välitavoitteet', MAX.milestones).map((m) => { const mo = isObj(m) ? m : bad('välitavoite'); return { id: id(mo.id, 'välitavoite'), label: l10n(mo.label, 'välitavoite'), when: pred(mo.when, budget) }; });
    let meter: MeterDef | undefined;
    if (o.meter !== undefined) {
      const m = isObj(o.meter) ? o.meter : bad('mittari');
      meter = { id: id(m.id, 'mittari'), label: l10n(m.label, 'mittari'), up: num(m.up, 'mittari', 0.1, 1000), down: num(m.down, 'mittari', 0.1, 1000), max: num(m.max, 'mittari', 1, 10000), threshold: num(m.threshold, 'mittari', 0, 10000) };
    }
    return {
      id: id(o.id, 'haaste'), title: l10n(o.title, 'haaste'), start: record(o.start ?? {}, 'alku'), startMode: o.startMode === null || o.startMode === undefined ? null : id(o.startMode, 'haaste'),
      target: id(o.target, 'haaste'), ...(o.extra !== undefined ? { extra: pred(o.extra, budget) } : {}), ...(milestones.length ? { milestones } : {}), ...(meter ? { meter } : {}),
      ...(isObj(o.hint) ? { hint: l10n(o.hint, 'vihje') } : {}),
      ...(o.blackoutAt !== undefined ? { blackoutAt: num(o.blackoutAt, 'sähkökatko', 1, 3600) } : {}),
    };
  });
  const lines: Line[] = arr(raw.lines ?? [], 'linjat', MAX.lines).map((r) => {
    const o = isObj(r) ? r : bad('linja');
    const pos: Record<string, { x: number; y: number }> = {};
    const links: [string, string][] = arr(o.links ?? [], 'linjan yhteydet', 40).map((q) => { const qa = arr(q, 'yhteys', 2); if (qa.length !== 2) bad('yhteys'); return [id(qa[0], 'yhteys'), id(qa[1], 'yhteys')] as [string, string]; });
    if (o.pos !== undefined) { if (!isObj(o.pos)) bad('linja: sijainnit'); for (const [k, v] of Object.entries(o.pos as Record<string, unknown>)) { const po = isObj(v) ? v : bad('linja: sijainti'); pos[id(k, 'linja')] = { x: num(po.x, 'linja', 0, 100), y: num(po.y, 'linja', 0, 100) }; } }
    return {
      id: id(o.id, 'linja'), name: l10n(o.name, 'linja'), cabinet: o.cabinet === '' ? '' : id(o.cabinet, 'linja'),
      members: arr(o.members, 'linjan jäsenet', MAX.lineMembers).map((m) => { const mo = isObj(m) ? m : bad('linjan jäsen'); return { c: id(mo.c, 'linja'), tag: str(mo.tag, 'linja', MAX.tag) }; }),
      ...(Object.keys(pos).length ? { pos } : {}),
      ...(links.length ? { links } : {}),
    };
  });
  const lights: Light[] = arr(raw.lights ?? [], 'valot', MAX.lights).map((r) => { const o = isObj(r) ? r : bad('valo'); return { id: id(o.id, 'valo'), x: num(o.x, 'valo'), y: num(o.y, 'valo'), r: num(o.r, 'valo', 8, 400), ...(o.backup === true ? { backup: true } : {}) }; });
  const ids = (x: unknown, what: string): string[] => arr(x ?? [], what, 40).map((v) => id(v, what));
  let sim: SimDef | undefined;
  if (raw.sim !== undefined) {
    const so = isObj(raw.sim) ? raw.sim : bad('simulaatio');
    sim = {
      ...(so.fans !== undefined ? { fans: ids(so.fans, 'simulaatio') } : {}), ...(so.extract !== undefined ? { extract: ids(so.extract, 'simulaatio') } : {}),
      ...(so.supply !== undefined ? { supply: ids(so.supply, 'simulaatio') } : {}), ...(so.exhaust !== undefined ? { exhaust: ids(so.exhaust, 'simulaatio') } : {}),
      ...(so.entrances !== undefined ? { entrances: arr(so.entrances, 'simulaatio', 12).map((g) => ids(g, 'simulaatio')) } : {}),
      ...(so.seals !== undefined ? { seals: ids(so.seals, 'simulaatio') } : {}),
      ...(typeof so.electrical === 'string' ? { electrical: id(so.electrical, 'simulaatio') } : {}),
    };
  }
  const power = isObj(raw.power) ? { generator: id(raw.power.generator, 'sähkö') } : undefined;
  const net = raw.net !== undefined ? network(raw.net) : undefined;
  const cuts: BoundaryCut[] = arr(raw.cuts ?? [], 'seinäpoistot', MAX.cuts).map((r) => { const q = isObj(r) ? r : bad('seinäpoisto'); const rr = arr(q.rooms, 'seinäpoisto', 2); if (rr.length !== 2) bad('seinäpoisto'); return { id: id(q.id, 'seinäpoisto'), rooms: [id(rr[0], 'seinäpoisto'), id(rr[1], 'seinäpoisto')], a: num(q.a, 'seinäpoisto'), b: num(q.b, 'seinäpoisto') }; });
  // Schema 6 migration: the three wall devices used to be duct endpoints. A ducted one is kept as an explicitly ducted
  // legacy variant. One that was anchored to a wall but never connected becomes a standalone wall opening (it did
  // nothing before). One that is neither stays as it was. Nothing is deleted and no connection is rewritten.
  const migrated = typeof raw.schema === 'number' && raw.schema < 6;
  const withConn = migrated ? controls.map((c) => {
    if (!CONTROL_KINDS[c.kind].walldev || c.conn) return c;
    const ducted = !!net?.edges.some((e) => ('c' in e.a && e.a.c === c.id) || ('c' in e.b && e.b.c === c.id));
    return { ...c, conn: (ducted || !c.anchor ? 'duct' : 'wall') as 'wall' | 'duct' };
  }) : controls;
  const spaces: Space[] = arr(raw.spaces ?? [], 'tilat', MAX.rooms).map((r) => { const q = isObj(r) ? r : bad('tila'); return { id: id(q.id, 'tila'), name: l10n(q.name, 'tila'), cells: arr(q.cells, 'tila', MAX.rooms).map((c) => id(c, 'tila')) }; });
  const scale = raw.scale !== undefined ? num(raw.scale, 'mittakaava', 0.0001, 10) : undefined;
  const height = raw.height !== undefined ? num(raw.height, 'korkeus', 0.5, 50) : undefined;
  const leakage = raw.leakage !== undefined ? num(raw.leakage, 'vuoto', 0, 1000) : undefined;
  const co2 = raw.co2 !== undefined ? co2Of(raw.co2) : undefined;
  const capacity = raw.capacity !== undefined ? whole(raw.capacity, 'mitoitus', 1, LIMITS.capacity) : undefined;
  return {
    schema: 10, id: id(raw.id, 'suoja'), name: l10n(raw.name, 'suoja'), fictional: true,
    ...(isObj(raw.blurb) ? { blurb: l10n(raw.blurb, 'kuvaus') } : {}), world, ...(raw.rock === true ? { rock: true } : {}), ...(raw.overview === true ? { overview: true } : {}),
    rooms, walls, openings, decor, groups, controls: withConn, modes, challenges,
    ...(lines.length ? { lines } : {}), ...(lights.length ? { lights } : {}), ...(power ? { power } : {}), ...(sim ? { sim } : {}), ...(net ? { net } : {}), ...(cuts.length ? { cuts } : {}),
    ...(spaces.length ? { spaces } : {}), ...(scale !== undefined ? { scale } : {}), ...(height !== undefined ? { height } : {}), ...(leakage !== undefined ? { leakage } : {}), ...(capacity !== undefined ? { capacity } : {}), ...(co2 ? { co2 } : {}),
  };
}

export function exportJson(layout: Layout): string {
  const { bundled: _b, ...rest } = layout;
  void _b;
  return JSON.stringify({ format: FORMAT, version: FORMAT_VERSION, layout: { ...rest, schema: 10 } }, null, 2);
}

export type ImportResult = { ok: true; layout: Layout } | { ok: false; error: string };

export function importJson(text: string): ImportResult {
  if (text.length > LIMITS.fileBytes) return { ok: false, error: 'Tiedosto on liian suuri.' };
  let data: unknown;
  try { data = JSON.parse(text); } catch { return { ok: false, error: 'Tiedosto ei ole kelvollista JSONia.' }; }
  if (!isObj(data) || data.format !== FORMAT) return { ok: false, error: 'Tiedosto ei ole Suoja-suojamääritys.' };
  if (typeof data.version !== 'number' || data.version > FORMAT_VERSION || data.version < 1) return { ok: false, error: `Tuntematon versio ${String(data.version)}.` };
  try { return { ok: true, layout: parseLayout(data.layout) }; } catch (e) { return { ok: false, error: e instanceof Bad ? e.message : 'Tiedoston rakenne on virheellinen.' }; }
}

/** True when the layout survives export, parse and re-export unchanged. Used before replacing stored data. */
export function roundTrips(layout: Layout): { ok: true } | { ok: false; error: string } {
  const text = exportJson(layout);
  const r = importJson(text);
  if (!r.ok) return { ok: false, error: r.error };
  return canon(JSON.parse(exportJson(r.layout))) === canon(JSON.parse(text)) ? { ok: true } : { ok: false, error: 'Tallennettu muoto poikkeaa alkuperäisestä.' };
}
