import { stepMarker } from './zones';
import type { Transport } from './zones';
import { isReadonlyKind } from './kinds';
import { envMoving, hasSim, powerAvailable, stepEnv, steadyState } from './physics';
import { PA_PER_UNIT } from './atmosphere';
import { eventPending, hasEventResponse } from './devices';
import { analyse } from './network';
import { initialCo2, stepCo2 } from './co2';
import { clearHistory, record, sampleDue } from './history';
import { initialOccupants } from './occupancy';
import type { Action, Challenge, Control, Failure, L10n, Layout, Mode, Pred, Run } from './types';

export const STEP_MS = 50;

export const ctl = (l: Layout, id: string): Control | undefined => l.controls.find((c) => c.id === id);
export const modeOf = (l: Layout, id: string | null): Mode | undefined => (id ? l.modes.find((m) => m.id === id) : undefined);
export const challengeOf = (l: Layout, run: Pick<Run, 'challengeId'>): Challenge | undefined =>
  run.challengeId ? l.challenges.find((c) => c.id === run.challengeId) : undefined;

export function stateLabel(c: Control, sid: string): L10n {
  return c.states.find((s) => s.id === sid)?.label ?? { fi: sid, en: sid };
}

/** Reading of every read-only instrument, from the current states of the other objects. */
export function deriveStates(l: Layout, states: Record<string, string>): Record<string, string> {
  let out = states;
  for (const c of l.controls) {
    if (!isReadonlyKind(c.kind)) continue;
    let show = c.observe?.fallback ?? c.initial;
    for (const r of c.observe?.rules ?? []) {
      if (Object.entries(r.when).every(([k, v]) => states[k] === v)) { show = r.show; break; }
    }
    if (!c.states.some((s) => s.id === show)) show = c.initial;
    if (out[c.id] !== show) out = out === states ? { ...states, [c.id]: show } : { ...out, [c.id]: show };
  }
  return out;
}
/** Re-derive instruments on a run (used after loading a save). */
export const withDerived = (l: Layout, run: Run): Run => {
  const states = deriveStates(l, run.states);
  return states === run.states ? run : { ...run, states };
};

export function initialStates(l: Layout): Record<string, string> {
  const o: Record<string, string> = {};
  for (const c of l.controls) o[c.id] = c.initial;
  return o;
}

export function startRun(l: Layout, challengeId: string | null = null): Run {
  const ch = challengeId ? l.challenges.find((c) => c.id === challengeId) : undefined;
  const states = { ...initialStates(l), ...(ch?.start ?? {}) };
  const meters: Record<string, number> = {};
  if (ch?.meter) meters[ch.meter.id] = 0;
  const run: Run = {
    states, activeMode: ch ? ch.startMode : null, requestedMode: null,
    challengeId: ch ? ch.id : null, visited: {}, latched: {}, meters, acc: 0, simMs: 0, moves: 0,
    status: 'playing', broken: false, lastChanged: null, failures: null, attempts: 0, reverseAt: null, occupants: initialOccupants(l),
  };
  // The environment starts in the steady state of the starting configuration, so a scenario begins consistently.
  if (hasSim(l)) Object.assign(run, steadyState(l, run), { co2: initialCo2(l) });
  return refresh(l, clearHistory(l, run));
}

/** Immediate restart with identical conditions. */
export const restartRun = (l: Layout, run: Run): Run => startRun(l, run.challengeId);

export function evalPred(l: Layout, run: Run, p: Pred, optimistic = false, depth = 0): boolean {
  if (depth > 12) return false;
  const rec = (q: Pred) => evalPred(l, run, q, optimistic, depth + 1);
  switch (p.t) {
    case 'is': return Array.isArray(p.s) ? p.s.includes(run.states[p.c]) : run.states[p.c] === p.s;
    case 'mode': return modeMatches(l, run, p.m);
    case 'and': return p.all.every(rec);
    case 'or': return p.any.some(rec);
    case 'not': return !rec(p.p);
    case 'visited': return optimistic ? true : !!run.visited[p.c]?.includes(p.s);
    case 'milestone': return optimistic ? true : !!run.latched[p.id];
    case 'meter': return optimistic ? true : (run.meters[p.id] ?? 0) >= p.min;
    case 'count': {
      const n = p.cs.filter((c) => run.states[c] === p.s).length;
      return p.op === '>=' ? n >= p.n : p.op === '<=' ? n <= p.n : n === p.n;
    }
    case 'same': return run.states[p.a] !== undefined && run.states[p.a] === run.states[p.b];
    case 'net': {
      if (optimistic) return true;
      const an = analyse(l, run.states, powerAvailable(l, run));
      switch (p.k) {
        case 'supply': return an.supplyQ > 0;
        case 'filtered': return an.supplyFiltered === true;
        case 'unfiltered': return an.supplyFiltered === false;
        case 'extract': return an.extractQ > 0;
        case 'water': return Object.values(an.water).some((r) => r === 'ok');
        case 'sewer': return Object.values(an.sewer).some((r) => r === 'ok');
      }
      return false;
    }
    case 'env': {
      if (optimistic) return true;
      const v = run.env ? (p.k === 'p' ? run.env.p : run.env.T) : null;
      return v !== null && (p.op === '>=' ? v >= p.v : v <= p.v);
    }
  }
}

/** `required` is the usual position, `accepted` every position that would do. */
export interface Mismatch { c: string; required: string; accepted: string[]; current: string }
/** Positions a condition still asks for. Of several valid alternatives the one with the fewest changes is reported. */
function condMismatches(l: Layout, run: Run, p: Pred): Mismatch[] {
  if (evalPred(l, run, p)) return [];
  switch (p.t) {
    case 'is': { const accepted = Array.isArray(p.s) ? p.s : [p.s]; return [{ c: p.c, required: accepted[0], accepted, current: run.states[p.c] }]; }
    case 'and': return p.all.flatMap((q) => condMismatches(l, run, q));
    case 'or': return p.any.map((q) => condMismatches(l, run, q)).reduce<Mismatch[] | null>((b, x) => (!b || x.length < b.length ? x : b), null) ?? [];
    default: { const c = predControls(p)[0] ?? ''; return [{ c, required: '', accepted: [], current: run.states[c] }]; }
  }
}
/** Objects a position predicate reads, in order of appearance. */
export function predControls(p: Pred): string[] {
  switch (p.t) {
    case 'is': case 'visited': return [p.c];
    case 'and': return [...new Set(p.all.flatMap(predControls))];
    case 'or': return [...new Set(p.any.flatMap(predControls))];
    case 'not': return predControls(p.p);
    case 'count': return p.cs;
    case 'same': return [p.a, p.b];
    default: return [];
  }
}
/** Every object whose position the mode says something about. */
export const modeControls = (m: Mode): string[] => [...new Set([...Object.keys(m.requires), ...Object.keys(m.permits ?? {}), ...(m.condition ? predControls(m.condition) : [])])];
export const hasRules = (m: Mode): boolean => Object.keys(m.requires).length > 0 || Object.keys(m.permits ?? {}).length > 0 || !!m.condition;
/** Positions the mode accepts for one object, usual one first. Null = the mode does not constrain it on its own. */
export const acceptedBy = (m: Mode, c: string): string[] | null => (m.requires[c] !== undefined ? [m.requires[c]] : m.permits?.[c] ?? null);

/** One full set of positions that satisfies the mode, changing `from` as little as possible. */
export function positionsFor(l: Layout, m: Mode, from: Record<string, string> = initialStates(l)): Record<string, string> {
  const states = { ...from, ...m.requires };
  for (const [c, ok] of Object.entries(m.permits ?? {})) if (!ok.includes(states[c]) && m.requires[c] === undefined) states[c] = ok[0];
  if (m.condition) for (const x of condMismatches(l, { states } as Run, m.condition)) if (x.accepted.length) states[x.c] = x.accepted.find((s) => acceptedBy(m, x.c)?.includes(s) ?? true) ?? x.required;
  return states;
}

export function modeMismatches(l: Layout, run: Run, modeId: string): Mismatch[] {
  const m = modeOf(l, modeId);
  if (!m) return [];
  // A temporary position (a drain opened for use) keeps an established mode, but does not establish one.
  const extra = (c: string) => (run.activeMode === modeId ? m.temporary?.[c] ?? [] : []);
  const out: Mismatch[] = [];
  for (const c of new Set([...Object.keys(m.requires), ...Object.keys(m.permits ?? {})])) {
    const accepted = acceptedBy(m, c)!;
    if (!accepted.includes(run.states[c]) && !extra(c).includes(run.states[c])) out.push({ c, required: accepted[0], accepted, current: run.states[c] });
  }
  if (m.condition) for (const x of condMismatches(l, run, m.condition)) if (!out.some((y) => y.c === x.c)) out.push(x);
  return out;
}
export const modeMatches = (l: Layout, run: Run, modeId: string): boolean => {
  const m = modeOf(l, modeId);
  return !!m && hasRules(m) && modeMismatches(l, run, modeId).length === 0;
};
export const matchingModes = (l: Layout, run: Run): string[] => l.modes.filter((m) => modeMatches(l, run, m.id)).map((m) => m.id);

/** Final requirements except milestones and meter. */
export function goalPred(ch: Challenge): Pred {
  const parts: Pred[] = [{ t: 'mode', m: ch.target }];
  if (ch.extra) parts.push(ch.extra);
  return { t: 'and', all: parts };
}
export const goalHolds = (l: Layout, run: Run, ch: Challenge | undefined): boolean => !!ch && evalPred(l, run, goalPred(ch));

/** Does the run's active mode still hold under the current rules? */
export function activeModeHolds(l: Layout, run: Run): boolean {
  if (!run.activeMode) return true;
  const ch = challengeOf(l, run);
  return ch && run.activeMode === ch.target ? goalHolds(l, run, ch) : modeMatches(l, run, run.activeMode);
}

/** Update latches and invalidate an active configuration that no longer holds. */
function refresh(l: Layout, run0: Run): Run {
  const run = withDerived(l, run0);
  const ch = challengeOf(l, run);
  let latched = run.latched;
  for (const ms of ch?.milestones ?? []) {
    if (!latched[ms.id] && evalPred(l, run, ms.when)) latched = { ...latched, [ms.id]: true };
  }
  let next: Run = latched === run.latched ? run : { ...run, latched };
  if (next.activeMode) {
    const holds = ch && next.activeMode === ch.target ? goalHolds(l, next, ch) : modeMatches(l, next, next.activeMode);
    if (!holds) next = { ...next, activeMode: null, broken: true, status: next.status === 'won' ? 'playing' : next.status };
  }
  return next;
}

/** Power is separate from shelter modes: normal, outage, or outage with the generator running (partial backup lighting). */
export type PowerState = 'normal' | 'outage' | 'partial';
export function powerState(l: Layout, run: Run): PowerState {
  if (!run.outage) return 'normal';
  const g = l.power?.generator;
  return g && run.states[g] === 'run' ? 'partial' : 'outage';
}
export const setOutage = (run: Run, on: boolean): Run => (!!run.outage === on ? run : { ...run, outage: on });

/** Printed tag of an object, e.g. "L1·3", from the first line that lists it. */
export function lineTag(l: Layout, cid: string): string | null {
  for (const ln of l.lines ?? []) { const m = ln.members.find((x) => x.c === cid); if (m) return m.tag.startsWith(ln.id) ? m.tag : `${ln.id}·${m.tag}`; }
  return null;
}

export function setState(l: Layout, run: Run, cid: string, sid: string): Run {
  const c = ctl(l, cid);
  if (!c || isReadonlyKind(c.kind) || !c.states.some((s) => s.id === sid) || run.states[cid] === sid) return run;
  const visited = { ...run.visited, [cid]: run.visited[cid]?.includes(sid) ? run.visited[cid] : [...(run.visited[cid] ?? []), sid] };
  return refresh(l, {
    ...run, states: { ...run.states, [cid]: sid }, visited, moves: run.moves + 1,
    lastChanged: { id: cid, n: (run.lastChanged?.n ?? 0) + 1 }, failures: null,
  });
}

/** Binary toggle, or next state for multi-state controls. */
export function cycleState(l: Layout, run: Run, cid: string): Run {
  const c = ctl(l, cid);
  if (!c || isReadonlyKind(c.kind)) return run;
  const i = c.states.findIndex((s) => s.id === run.states[cid]);
  return setState(l, run, cid, c.states[(i + 1) % c.states.length].id);
}

/** Start (or restart) the synthetic reverse event. A fixture for the closure behaviour, not a real event model. */
export const triggerEvent = (l: Layout, run: Run): Run => (l.controls.some((c) => hasEventResponse(c.kind)) ? { ...run, reverseAt: run.simMs, lastChanged: { id: l.controls.find((c) => hasEventResponse(c.kind))!.id, n: (run.lastChanged?.n ?? 0) + 1 } } : run);

/** Choosing a target never touches objects. */
export const requestMode = (run: Run, m: string | null): Run => ({ ...run, requestedMode: m, failures: null });

/** True when advancing time would change the meter. Lets callers skip idle frames entirely. */
export function meterMoving(l: Layout, run: Run): boolean {
  const ch = challengeOf(l, run);
  if (!ch?.meter) return false;
  const cur = run.meters[ch.meter.id] ?? 0;
  return goalHolds(l, run, ch) ? cur < ch.meter.max : cur > 0;
}

/** True when advancing time would change anything: a moving meter or a pending timed power interruption. */
export function timeMoving(l: Layout, run: Run): boolean {
  const ch = challengeOf(l, run);
  return meterMoving(l, run) || (ch?.blackoutAt !== undefined && !run.latched.blackout) || envMoving(l, run) || eventPending(l.controls, run.simMs, run.reverseAt);
}

export function tick(l: Layout, run: Run, dtMs: number): Run {
  const ch = challengeOf(l, run);
  let r = run;
  let acc = run.acc + Math.max(0, dtMs);
  if (acc < STEP_MS) return acc === run.acc ? run : { ...run, acc };
  let simMs = run.simMs;
  let meters = run.meters;
  let env = run.env;
  let latched = r.latched; let outage = r.outage;
  let marker = run.marker;
  let air = run.air;
  let co2 = run.co2;
  let history = run.history;
  while (acc >= STEP_MS) {
    acc -= STEP_MS; simMs += STEP_MS;
    // The scheduled interruption is applied inside the step so the environment sees power vanish at the exact tick.
    if (ch?.blackoutAt !== undefined && !latched.blackout && simMs >= ch.blackoutAt * 1000) { latched = { ...latched, blackout: true }; outage = true; }
    let moved: Transport | undefined;
    if (env) { const s = stepEnv(l, { states: r.states, outage, reverseAt: r.reverseAt, simMs }, env, air, STEP_MS); env = s.env; air = s.air; moved = s.transport; if (co2) co2 = stepCo2(l, r.states, co2, r.occupants, STEP_MS / 1000, s.transport); }
    if (marker) marker = stepMarker(l, r.states, marker, STEP_MS / 1000, l.net ? moved : undefined);
    r = { ...r, outage, latched, ...(env ? { env, air } : {}) };
    if (moved && sampleDue(history, simMs)) history = record(l, history, { ...r, simMs, co2 }, moved);
    if (ch?.meter) {
      const m = ch.meter;
      const cur = meters[m.id] ?? 0;
      const holds = goalHolds(l, r, ch);
      const nxt = holds ? Math.min(m.max, cur + (m.up * STEP_MS) / 1000) : Math.max(0, cur - (m.down * STEP_MS) / 1000);
      if (nxt !== cur) meters = { ...meters, [m.id]: nxt };
      r = { ...r, meters };
    }
  }
  return refresh(l, { ...r, acc, simMs, meters, latched, outage, ...(env ? { env, air } : {}), ...(co2 ? { co2 } : {}), ...(history ? { history } : {}), ...(marker ? { marker } : {}) });
}

export interface ActivateResult { run: Run; ok: boolean }

/**
 * Full diagnosis of a requested mode: which objects, conditions and milestones are not met. It exists for automated
 * tests and the editor. The player-facing game never calls it, and `activate` never returns its content.
 */
export function diagnose(l: Layout, run: Run, req: string | null): { mismatches: Mismatch[]; extra: boolean; milestones: string[]; meter: boolean; noRequirements: boolean } {
  const ch = challengeOf(l, run);
  const md = req ? modeOf(l, req) : undefined;
  const mismatches = req ? modeMismatches(l, run, req) : [];
  const onTarget = !!ch && req === ch.target;
  return {
    mismatches,
    extra: onTarget && !!ch!.extra && !evalPred(l, run, ch!.extra),
    milestones: onTarget ? (ch!.milestones ?? []).filter((m) => !run.latched[m.id]).map((m) => m.id) : [],
    meter: onTarget && !!ch!.meter && (run.meters[ch!.meter.id] ?? 0) < ch!.meter.threshold,
    noRequirements: !!md && !hasRules(md),
  };
}

export interface Outstanding {
  /** Number of objects whose position differs from the requested mode. Objects are never named here. */
  positions: number;
  /** Measured conditions of the challenge. Pressure in Pa, temperature in degrees C. */
  env: { k: 'p' | 'T'; op: '>=' | '<='; now: number; need: number; met: boolean }[];
  /** A requirement of the challenge other than a measured value or a position is still open. */
  other: boolean;
  milestones: L10n[];
  meter: { now: number; need: number; label: L10n } | null;
}
/** What still stands between the present run and the requested mode, in values an instrument or the card shows. */
export function outstandingOf(l: Layout, run: Run): Outstanding | null {
  const req = run.requestedMode;
  if (!req || !modeOf(l, req)) return null;
  const d = diagnose(l, run, req), ch = challengeOf(l, run);
  const envs = ch && req === ch.target ? collectEnv(ch.extra) : [];
  const env = envs.map((e) => {
    const v = run.env ? (e.k === 'p' ? run.env.p : run.env.T) : 0;
    const unit = e.k === 'p' ? PA_PER_UNIT : 1;
    return { k: e.k, op: e.op, now: v * unit, need: e.v * unit, met: evalPred(l, run, e) };
  });
  const meter = d.meter && ch?.meter ? { now: run.meters[ch.meter.id] ?? 0, need: ch.meter.threshold, label: ch.meter.label } : null;
  return {
    positions: d.mismatches.length, env, other: d.extra && env.every((e) => e.met),
    milestones: (ch?.milestones ?? []).filter((m) => d.milestones.includes(m.id)).map((m) => m.label), meter,
  };
}

/** One line per open requirement. It never names an object, a line or a required position. */
export function outstandingText(o: Outstanding): L10n[] {
  const both = (f: (k: 'fi' | 'en') => string): L10n => ({ fi: f('fi'), en: f('en') });
  const out: L10n[] = [];
  const n = o.positions;
  if (n) out.push(both((k) => (k === 'fi' ? (n === 1 ? '1 laitteen asento poikkeaa tilasta' : `${n} laitteen asento poikkeaa tilasta`) : (n === 1 ? '1 position differs from the mode' : `${n} positions differ from the mode`))));
  for (const e of o.env) {
    if (e.met) continue;
    // Never round a value onto the limit it has not reached.
    const now = Math.round(e.op === '>=' ? Math.floor(e.now * 10) / 10 : Math.ceil(e.now * 10) / 10), need = Math.round(e.need);
    const shown = now === need ? (e.op === '>=' ? need - 1 : need + 1) : now;
    const lim = e.op === '<=' ? '≤ ' : '';
    out.push(both((k) => `${e.k === 'p' ? (k === 'fi' ? 'Paine-ero' : 'Differential pressure') : (k === 'fi' ? 'Lämpötila' : 'Temperature')} ${shown} / ${lim}${need} ${e.k === 'p' ? 'Pa' : '°C'}`));
  }
  if (o.other) out.push({ fi: 'Haasteen lisäehto ei täyty', en: 'An extra requirement of the challenge is not met' });
  for (const m of o.milestones) out.push({ fi: `Välitavoite: ${m.fi}`, en: `Milestone: ${m.en}` });
  if (o.meter) { const m = o.meter; out.push(both((k) => `${m.label[k]} ${Math.floor(m.now)} / ${Math.round(m.need)}`)); }
  return out;
}

/**
 * Press Aktivoi. A failure lists what is still open: the number of differing positions and measured values.
 * It never names an object, a line or a required position.
 */
export function activate(l: Layout, run: Run): ActivateResult {
  const req = run.requestedMode;
  const fails: Failure[] = [];
  if (!req || !modeOf(l, req)) {
    fails.push({ code: 'no-target', text: { fi: 'Valitse ensin pyydetty tila.', en: 'Choose a requested mode first.' }, detail: [] });
  } else {
    const d = diagnose(l, run, req);
    if (d.noRequirements) fails.push({ code: 'mode', text: { fi: 'Tälle tilalle ei ole määritelty ehtoja.', en: 'No conditions are defined for this mode.' }, detail: [] });
    else for (const t of outstandingText(outstandingOf(l, run)!)) fails.push({ code: 'goal', text: { fi: `${t.fi}.`, en: `${t.en}.` }, detail: [] });
  }
  if (fails.length) return { ok: false, run: { ...run, failures: fails, attempts: run.attempts + 1 } };
  const ch = challengeOf(l, run);
  const won = !!ch && req === ch.target;
  return { ok: true, run: { ...run, activeMode: req, broken: false, failures: null, status: won ? 'won' : run.status } };
}

function collectEnv(p: Pred | undefined): Extract<Pred, { t: 'env' }>[] {
  if (!p) return [];
  switch (p.t) {
    case 'env': return [p];
    case 'and': return p.all.flatMap(collectEnv);
    case 'or': return p.any.flatMap(collectEnv);
    case 'not': return collectEnv(p.p);
    default: return [];
  }
}

export function describePred(l: Layout, p: Pred): L10n {
  const nm = (c: string) => ctl(l, c)?.name ?? { fi: c, en: c };
  const sl = (c: string, s: string) => { const k = ctl(l, c); return k ? stateLabel(k, s) : { fi: s, en: s }; };
  const both = (f: (x: 'fi' | 'en') => string): L10n => ({ fi: f('fi'), en: f('en') });
  switch (p.t) {
    case 'is': { const ss = Array.isArray(p.s) ? p.s : [p.s]; return both((k) => `${nm(p.c)[k]}: ${ss.map((s) => sl(p.c, s)[k]).join(' / ')}`); }
    case 'mode': return both((k) => `${k === 'fi' ? 'Tila' : 'Mode'} ${modeOf(l, p.m)?.name[k] ?? p.m}`);
    case 'and': return both((k) => p.all.map((q) => describePred(l, q)[k]).join('; '));
    case 'or': return both((k) => p.any.map((q) => describePred(l, q)[k]).join(k === 'fi' ? ' tai ' : ' or '));
    case 'not': return both((k) => `${k === 'fi' ? 'ei' : 'not'} (${describePred(l, p.p)[k]})`);
    case 'visited': return both((k) => k === 'fi' ? `${nm(p.c).fi} käy asennossa ${sl(p.c, p.s).fi} vähintään kerran` : `${nm(p.c).en} visits ${sl(p.c, p.s).en} at least once`);
    case 'milestone': return { fi: `välitavoite ${p.id}`, en: `milestone ${p.id}` };
    case 'meter': return { fi: `mittari ${p.id} vähintään ${p.min}`, en: `meter ${p.id} at least ${p.min}` };
    case 'env': return both((k) => `${p.k === 'p' ? (k === 'fi' ? 'paine-ero' : 'differential pressure') : (k === 'fi' ? 'lämpötila' : 'temperature')} ${p.op} ${p.v}`);
    case 'count': return both((k) => {
      const opf = p.op === '>=' ? (k === 'fi' ? 'vähintään' : 'at least') : p.op === '<=' ? (k === 'fi' ? 'enintään' : 'at most') : (k === 'fi' ? 'tasan' : 'exactly');
      const st = p.cs.length ? sl(p.cs[0], p.s)[k] : p.s;
      return k === 'fi' ? `${opf} ${p.n} kohteesta [${p.cs.join(', ')}] tilassa ${st}` : `${opf} ${p.n} of [${p.cs.join(', ')}] in state ${st}`;
    });
    case 'same': return both((k) => k === 'fi' ? `${nm(p.a).fi} ja ${nm(p.b).fi} samassa tilassa` : `${nm(p.a).en} and ${nm(p.b).en} in the same state`);
    case 'net': return both((k) => ({ supply: ['tuloilma kulkee', 'supply air flows'], filtered: ['kaikki tuloilma suodatettua', 'all supply air filtered'], unfiltered: ['tuloilmaa suodattamatta', 'unfiltered supply air'], extract: ['poisto toimii', 'extract works'], water: ['vesi saatavilla', 'water available'], sewer: ['viemäri toimii', 'sewer drains'] }[p.k][k === 'fi' ? 0 : 1]));
  }
}

/** Start positions for a scenario that begins in mode `m`: only the objects the mode speaks about. */
export function startFrom(l: Layout, m: Mode): Record<string, string> {
  const pos = positionsFor(l, m);
  return Object.fromEntries(modeControls(m).filter((c) => pos[c] !== undefined).map((c) => [c, pos[c]]));
}

/**
 * Where the requested mode stands. It never says whether the configuration is right: only that a request exists,
 * that the mode is actually established (after Aktivoi), or that an established mode was lost.
 */
export type Transition = 'none' | 'requested' | 'active' | 'broken';
export function transitionOf(_l: Layout, run: Run): Transition {
  const req = run.requestedMode;
  if (req && run.activeMode === req) return 'active';
  if (run.broken && !req) return 'broken';
  return req ? 'requested' : run.broken ? 'broken' : 'none';
}

/** The four things that are easy to confuse, side by side. None of them sets another. */
export interface ModeStatus {
  /** 1. What the player asked for. */
  requested: string | null;
  /** The mode that was established with Aktivoi and still holds. */
  active: string | null;
  /** 2. Modes whose position rules the present equipment satisfies, whatever was requested. */
  configuration: string[];
  /** 3. Calculated conditions (dial reading, 1 = 100 Pa). */
  atmosphere: { p: number; T: number } | null;
  /** 4. Whether the requested mode's requirements are met: positions, and the challenge's own conditions if it is the target. */
  satisfied: { positions: boolean; conditions: boolean } | null;
}
export function modeStatus(l: Layout, run: Run): ModeStatus {
  const req = run.requestedMode, d = req ? diagnose(l, run, req) : null;
  return {
    requested: req, active: run.activeMode, configuration: matchingModes(l, run), atmosphere: run.env ? { p: run.env.p, T: run.env.T } : null,
    satisfied: d ? { positions: !d.noRequirements && !d.mismatches.length, conditions: !d.extra && !d.milestones.length && !d.meter } : null,
  };
}

/** Apply a scripted action list (tests and proofs only; UI never uses this to guide players). */
export function play(l: Layout, run: Run, actions: Action[]): Run {
  let r = run;
  for (const a of actions) {
    if (a.t === 'set') r = setState(l, r, a.c, a.s);
    else if (a.t === 'wait') r = tick(l, r, a.ms);
    else if (a.t === 'request') r = requestMode(r, a.m);
    else if (a.t === 'event') r = triggerEvent(l, r);
    else r = activate(l, r).run;
  }
  return r;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** True when the challenge would already be complete at the start (no instant wins allowed). */
export function solvedAtStart(l0: Layout, ch: Challenge): boolean {
  const l: Layout = l0.challenges.includes(ch) ? l0 : { ...l0, challenges: [...l0.challenges.filter((x) => x.id !== ch.id), ch] };
  const r = startRun(l, ch.id);
  const needsVisit = (ch.milestones ?? []).some((m) => !r.latched[m.id]);
  return goalHolds(l, r, ch) && !needsVisit;
}

/** Seeded order of challenges that do not start solved. */
export function shuffleChallenges(l: Layout, seed: number): string[] {
  const ids = l.challenges.filter((c) => !solvedAtStart(l, c)).map((c) => c.id);
  const rnd = mulberry32(seed);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}
