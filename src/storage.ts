import type { NamesMode } from './engine/names';
import { importJson, exportJson, roundTrips } from './engine/io';
import { canon, challengeFingerprint, hash53, layoutFingerprint } from './engine/fingerprint';
import { activeModeHolds, startRun, withDerived } from './engine/engine';
import { sanitiseAir } from './engine/atmosphere';
import { initialOccupants, sanitiseOccupants } from './engine/occupancy';
import { sanitiseCo2 } from './engine/co2';
import { clearHistory, sanitiseHistory } from './engine/history';
import { dialOf, hasSim, sanitiseEnv, steadyState } from './engine/physics';
import type { Challenge, Layout, Run } from './engine/types';

/** Storage keys keep the original namespace so existing browsers keep their data. */
const NS = 'shelter-sim:v1:';

export type StoreResult = { ok: true } | { ok: false; error: string };

function get(k: string): string | null { try { return localStorage.getItem(NS + k); } catch { return null; } }
function set(k: string, v: string): StoreResult {
  try { localStorage.setItem(NS + k, v); return { ok: true }; } catch (e) { return { ok: false, error: e instanceof Error ? e.message : 'storage unavailable' }; }
}
function del(k: string) { try { localStorage.removeItem(NS + k); } catch { /* ignore */ } }

/* ----------------------------------------------------------------------------- run saves */

/**
 * v4 (v1.8): a run also stores the people and the CO2 of every room, and the record for charts. They are reused only while the occupancy and CO2 settings of the layout
 * (`people`) are the ones the run was saved under. Pressures of a v3 save stay valid.
 * v3 (v1.7): a run stores the pressure of every room (`air`). v2 stored one shelter-level value from another model, so its
 * environment is not reused. Positions, history and completion of a v2 save stay valid when the rules are unchanged.
 */
export const SAVE_VERSION = 4;
const RULES_COMPATIBLE = [2, 3, SAVE_VERSION];
/** Versions whose stored pressures come from the present air model. */
const SAME_AIR = [3, SAVE_VERSION];
const peopleFingerprint = (l: Layout): string => hash53(canon({ people: initialOccupants(l), co2: l.co2 }));
/** Does the goal of a challenge measure pressure or temperature? Then progress made under the old air model means nothing. */
const measuresEnv = (c: Challenge): boolean => JSON.stringify([c.extra, c.milestones]).includes('"t":"env"');

export interface SaveBlob {
  mode: 'free' | 'challenge';
  free: Run; ch: Run | null; order: string[]; idx: number; refCol: string | null;
  /** Challenges solved at least once (historical completion). Separate from any live state. */
  done?: string[];
}
/** On-disk shape. v1 (shipped up to v0.5) had no `v`, `layoutId` or fingerprints. */
interface StoredSave extends SaveBlob { v?: number; layoutId?: string; fp?: string; chFp?: string | null; people?: string; savedAt?: number }

export interface LoadedSave { blob: SaveBlob; migrated: boolean; dropped: string[] }

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/**
 * Reconcile a stored run with the current definitions.
 * Valid parts are kept, anything the rules no longer support is reset or recomputed.
 */
export function reconcileRun(layout: Layout, r0: unknown, trustedFp: boolean, keepAir = true, keepPeople = keepAir): Run | null {
  if (!isObj(r0) || !isObj(r0.states)) return null;
  const r = r0 as unknown as Run;
  const ch = r.challengeId ? layout.challenges.find((c) => c.id === r.challengeId) : undefined;
  if (r.challengeId && !ch) return null;
  const states: Record<string, string> = {};
  const stored = r.states as Record<string, unknown>;
  for (const c of layout.controls) { const s = stored[c.id]; states[c.id] = typeof s === 'string' && c.states.some((x) => x.id === s) ? s : c.initial; }
  // A hand crank is a sustained action: a restored session never resumes cranking by itself.
  for (const c of layout.controls) if (states[c.id] === 'crank') states[c.id] = c.states.some((x) => x.id === 'manual') ? 'manual' : 'off';
  const modeOk = (m: unknown): m is string => typeof m === 'string' && layout.modes.some((x) => x.id === m);
  const base = startRun(layout, ch?.id ?? null);
  let run: Run = {
    ...base,
    states,
    requestedMode: modeOk(r.requestedMode) ? r.requestedMode : null,
    moves: Number.isFinite(r.moves) ? r.moves : 0,
    simMs: Number.isFinite(r.simMs) ? r.simMs : 0,
    outage: r.outage === true,
    visited: trustedFp && isObj(r.visited) ? (r.visited as Run['visited']) : {},
    latched: trustedFp && isObj(r.latched) ? (r.latched as Run['latched']) : {},
    meters: trustedFp && isObj(r.meters) ? (r.meters as Run['meters']) : base.meters,
    activeMode: trustedFp && modeOk(r.activeMode) ? r.activeMode : null,
    status: trustedFp && r.status === 'won' ? 'won' : 'playing',
    broken: trustedFp ? !!r.broken : false,
  };
  // A challenge always has the occupancy of the layout.
  const people = keepPeople && !ch ? sanitiseOccupants(layout, r.occupants) : null;
  if (people) run = { ...run, occupants: people };
  run = withDerived(layout, run);
  // Stored pressures are kept when they fit this layout; otherwise the air restarts in the steady state of the stored positions.
  if (hasSim(layout)) {
    const now = steadyState(layout, run), env = sanitiseEnv(r.env);
    const air = keepAir && env ? sanitiseAir(layout, r.air, now.air) : null;
    run = { ...run, ...(air && env ? { air, env: { p: dialOf(layout, air), T: env.T } } : now) };
    const co2 = keepPeople ? sanitiseCo2(layout, r.co2) : null;
    if (co2) run = { ...run, co2 };
    // The record continues only when everything it shows was restored with it. Otherwise it starts at the present moment.
    const past = co2 && air && (people || ch) ? sanitiseHistory(layout, r.history, run.simMs) : null;
    run = past ? { ...run, history: past } : clearHistory(layout, run);
  } else { delete run.env; delete run.air; delete run.co2; delete run.history; }
  // The synthetic event clock only survives when it lies inside the stored simulated time.
  run = { ...run, reverseAt: typeof r.reverseAt === 'number' && Number.isFinite(r.reverseAt) && r.reverseAt >= 0 && r.reverseAt <= run.simMs ? r.reverseAt : null };
  // Even with a matching fingerprint an active mode must still hold; recompute rather than trust.
  if (run.activeMode && !activeModeHolds(layout, run)) run = { ...run, activeMode: null };
  if (run.status === 'won' && !(ch && run.activeMode === ch.target)) run = { ...run, status: 'playing' };
  return run;
}

export function loadSave(layout: Layout): LoadedSave | null {
  const t = get('save:' + layout.id);
  if (!t) return null;
  let b: StoredSave;
  try { b = JSON.parse(t) as StoredSave; } catch { return null; }
  if (!isObj(b)) return null;
  const dropped: string[] = [];
  const known = RULES_COMPATIBLE.includes(b.v ?? 1), sameAir = SAME_AIR.includes(b.v ?? 1);
  const samePeople = b.v === SAVE_VERSION && b.people === peopleFingerprint(layout);
  const sameRules = known && b.fp === layoutFingerprint(layout);
  if (!sameRules) dropped.push('rules');
  const free = reconcileRun(layout, b.free, sameRules, sameAir, samePeople);
  if (!free) return null;
  // A challenge run survives only if the very same challenge definition produced it.
  const stored = isObj(b.ch) ? (b.ch as unknown as Run) : null;
  const chDef = stored?.challengeId ? layout.challenges.find((c) => c.id === stored.challengeId) : undefined;
  const chTrusted = !!chDef && known && (sameAir || !measuresEnv(chDef)) && b.chFp === challengeFingerprint(layout, chDef);
  let ch = reconcileRun(layout, b.ch, chTrusted, sameAir, samePeople);
  if (stored && !chTrusted) dropped.push('challenge');
  if (ch && !chTrusted) ch = startRun(layout, ch.challengeId); // restart: partial progress under old rules means nothing
  const ids = new Set(layout.challenges.map((c) => c.id));
  const kept = (Array.isArray(b.order) ? b.order : []).filter((id): id is string => typeof id === 'string' && ids.has(id));
  const order = [...kept, ...layout.challenges.map((c) => c.id).filter((id) => !kept.includes(id))]; // challenges added later join the order
  const hasCh = layout.challenges.length > 0;
  return {
    migrated: b.v !== SAVE_VERSION, dropped,
    blob: {
      mode: hasCh && b.mode === 'challenge' ? 'challenge' : 'free', free, ch: hasCh ? ch : null, order,
      idx: Math.min(Math.max(0, Number.isFinite(b.idx) ? b.idx | 0 : 0), Math.max(0, order.length - 1)),
      refCol: typeof b.refCol === 'string' && layout.modes.some((m) => m.id === b.refCol) ? b.refCol : null,
      done: Array.isArray(b.done) ? b.done.filter((id): id is string => typeof id === 'string' && ids.has(id)) : [],
    },
  };
}

export function writeSave(layout: Layout, b: SaveBlob): StoreResult {
  const chDef = b.ch?.challengeId ? layout.challenges.find((c) => c.id === b.ch!.challengeId) : undefined;
  const noMarker = (r: Run): Run => { const { marker: _m, ...x } = r; void _m; return x; };
  const stored: StoredSave = { ...b, free: noMarker(b.free), ch: b.ch ? noMarker(b.ch) : null, v: SAVE_VERSION, layoutId: layout.id, fp: layoutFingerprint(layout), chFp: chDef ? challengeFingerprint(layout, chDef) : null, people: peopleFingerprint(layout), savedAt: Date.now() };
  return set('save:' + layout.id, JSON.stringify(stored));
}
export const clearSave = (layoutId: string) => del('save:' + layoutId);

/* -------------------------------------------------------------------------- user layouts */

export interface UserEntry { id: string; name: string; savedAt: number }
function index(): UserEntry[] { try { const v = JSON.parse(get('user-index') ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
export const listUser = (): UserEntry[] => index().filter((e) => e && typeof e.id === 'string');
/** Reads stored layout text: the export envelope, or the bare layout that v0.5 stored. */
function readLayoutText(t: string): { ok: true; layout: Layout } | { ok: false; error: string } {
  const r = importJson(t);
  if (r.ok) return r;
  try { const legacy = importJson(JSON.stringify({ format: 'suojasim-layout', version: 1, layout: JSON.parse(t) })); if (legacy.ok) return legacy; } catch { /* not JSON */ }
  return r;
}
export function getUser(id: string): Layout | null {
  const t = get('user:' + id);
  if (!t) return null;
  const r = readLayoutText(t);
  return r.ok ? r.layout : null;
}
/** Why a stored shelter cannot be opened, or null when it is fine or absent. The data itself is never touched. */
export function userLoadError(id: string): string | null {
  const t = get('user:' + id);
  if (!t) return 'missing';
  const r = readLayoutText(t);
  return r.ok ? null : r.error;
}

/**
 * Replace a stored layout only after proving the new text parses back to the same layout.
 * On any failure the previous data stays untouched and the reason is returned.
 */
export function putUser(layout: Layout): StoreResult {
  const rt = roundTrips(layout);
  if (!rt.ok) return rt;
  const prevText = get('user:' + layout.id);
  const prevIndex = get('user-index');
  const w = set('user:' + layout.id, exportJson(layout));
  if (!w.ok) return w;
  const idx = index().filter((e) => e.id !== layout.id);
  idx.unshift({ id: layout.id, name: layout.name.fi, savedAt: Date.now() });
  const wi = set('user-index', JSON.stringify(idx));
  if (!wi.ok) {
    // roll back so layout and index never disagree
    if (prevText === null) del('user:' + layout.id); else set('user:' + layout.id, prevText);
    if (prevIndex !== null) set('user-index', prevIndex);
    return wi;
  }
  return { ok: true };
}
export function delUser(id: string) {
  del('user:' + id); del('save:' + id);
  set('user-index', JSON.stringify(index().filter((e) => e.id !== id)));
}

/* ----------------------------------------------------------------------------------- draft */

export interface DraftLoad { layout: Layout | null; recovered: string | null }
/** The draft is stored in the export envelope; the pre-v0.6 bare layout is still read. Unreadable text is kept, never deleted. */
export function loadDraft(): DraftLoad {
  const t = get('draft');
  if (!t) return { layout: null, recovered: null };
  const r = readLayoutText(t);
  if (r.ok) return { layout: r.layout, recovered: null };
  // Keep the original until a backup is verified. If the backup cannot be written the original stays in place,
  // and the text is handed to the caller so it can still be downloaded from memory.
  const w = set('draft-unreadable', t);
  if (w.ok && get('draft-unreadable') === t) del('draft');
  return { layout: null, recovered: t };
}
export function saveDraft(l: Layout): StoreResult { return set('draft', exportJson(l)); }
export const clearDraft = () => del('draft');
/** A copy of a draft as it was before the editor divided rooms along its walls (v1.8). Written once. */
export const backupDraft = (l: Layout): void => { if (!get('draft-before-divide')) set('draft-before-divide', exportJson(l)); };
export const getUnreadableDraft = (): string | null => get('draft-unreadable');

export const getLang = (): 'fi' | 'en' => (get('lang') === 'en' ? 'en' : 'fi');
export const setLangStore = (l: 'fi' | 'en') => { set('lang', l); };

/** Drawing view preference. Kept apart from run saves so switching views never touches progress. */
export type ViewPref = 'kuva' | 'tunnukset' | 'piirustus';
export function loadView(): ViewPref { const v = get('view'); return v === 'tunnukset' || v === 'piirustus' ? v : 'kuva'; }
export function saveView(v: ViewPref): void { set('view', v); }

/** Blackout darkness preference: 'full' or the gentler 'reduced' (never flashing either way). */
export type DarkPref = 'full' | 'reduced';
export function loadDark(): DarkPref { return get('dark') === 'reduced' ? 'reduced' : 'full'; }
export function saveDark(v: DarkPref): void { set('dark', v); }

/** Equipment name display (Nimet). Kept apart from the drawing-layer selector and from run saves. */
export function loadNames(): NamesMode { const v = get('names'); return v === 'none' || v === 'short' || v === 'full' ? v : 'ids'; }
export function saveNames(v: NamesMode): void { set('names', v); }

/* ------------------------------------------------------------------------------- Opastus
 * Guide progress and the first-visit invitation live under their own keys. They never touch run saves, custom layouts
 * or the draft. */
/** v1.4 stored guide progress. The v1.6.1 exercise is not resumed; the key is only cleared. */
export const clearGuide = (): void => del('guide:progress');
/** 'dismissed' = the player pressed Ohita, 'started' = guide begun. Missing = never seen. */
export type InviteState = 'dismissed' | 'started' | null;
export function loadInvite(): InviteState { const v = get('guide:invite'); return v === 'dismissed' || v === 'started' ? v : null; }
export function saveInvite(v: Exclude<InviteState, null>): void { set('guide:invite', v); }
export const clearInvite = (): void => del('guide:invite');
