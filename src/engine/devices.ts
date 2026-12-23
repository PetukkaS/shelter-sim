/**
 * Wall-mounted relief and reverse-closure devices (fictional, schema 5).
 *
 * Two capabilities, kept apart:
 *   - pressure relief: opens when the game's relative pressure is at or above a response threshold;
 *   - reverse-event closure: after a (synthetic) reverse event starts, closes after a delay and may stay leaky.
 * Only the fictional combined variant (`reliefclosure`) has both.
 *
 * Every number is a labelled, dimensionless game parameter or a simulated time. None of them is a manufacturer
 * rating, a blast threshold, a leakage rate or a real performance claim. The reverse event is a synthetic fixture
 * that exercises the closure behaviour. Blast propagation is deliberately not modelled.
 */
import type { Control, ControlKind, DeviceParams, L10n, StateDef } from './types';

export const DEVICE_KINDS: ControlKind[] = ['relief', 'backflow', 'reliefclosure'];
export const hasRelief = (k: ControlKind) => k === 'relief' || k === 'reliefclosure';
export const hasClosure = (k: ControlKind) => k === 'backflow' || k === 'reliefclosure';
export const isDevice = (k: ControlKind) => DEVICE_KINDS.includes(k);
/** Takes part in the synthetic reverse event: the three devices and the plain wall vent. */
export const hasEventResponse = (k: ControlKind) => isDevice(k) || k === 'wallvent';

/**
 * Manual closure (v1.4). Three things are kept apart: the manual setting (the control state `auto` or `closed`), the
 * automatic position (what the device would do on its own from the current conditions) and the effective passage
 * (the automatic position unless the manual setting is `closed`, which gives no passage at all). Residual leakage is
 * deliberately not modelled for a manual closure: it is an idealised game closure, not a claim of physical airtightness.
 * Returning to `auto` simply recomputes the automatic position from the current conditions.
 */
export const CLOSABLE_KINDS: ControlKind[] = ['relief', 'reliefclosure'];
export const closableKind = (k: ControlKind) => CLOSABLE_KINDS.includes(k);
export const isClosable = (c: Control): boolean => c.closable === true && closableKind(c.kind);
export const CLOSABLE_STATES: StateDef[] = [
  { id: 'auto', label: { fi: 'Automaattinen', en: 'Automatic' } },
  { id: 'closed', label: { fi: 'Suljettu', en: 'Closed' } },
];
export const FIXED_STATES: StateDef[] = [{ id: 'armed', label: { fi: 'Valmis', en: 'Armed' } }];
/** The manual setting is `closed`. Never true for a fixed automatic variant, whatever its state. */
export const manualClosed = (c: Control, states: Record<string, string> | undefined): boolean => isClosable(c) && states?.[c.id] === 'closed';
/** Switch a supported device between the closable and the fixed automatic variant. Other objects are returned unchanged. */
export function withClosable(c: Control, on: boolean): Control {
  if (!closableKind(c.kind)) return c;
  if (on) { const { closable: _c, ...r } = c; void _c; return { ...r, closable: true, states: CLOSABLE_STATES, initial: 'auto' }; }
  const { closable: _c, ...r } = c; void _c;
  return { ...r, states: FIXED_STATES, initial: 'armed' };
}

/** Length of the synthetic reverse event, simulated seconds. Fixture value, not a real event model. */
export const EVENT_S = 12;
/**
 * A relief device opens over a narrow band just below its threshold and is fully open at the threshold, so it holds the
 * pressure instead of chattering. Band width on the relative scale (0.005 = 0.5 Pa). Game value.
 */
export const RELIEF_BAND = 0.005;
export function reliefFraction(c: Control, p: number): { fraction: number; slope: number } {
  const f = (p - paramsOf(c).threshold + RELIEF_BAND) / RELIEF_BAND;
  return f <= 0 ? { fraction: 0, slope: 0 } : f >= 1 ? { fraction: 1, slope: 0 } : { fraction: f, slope: 1 / RELIEF_BAND };
}

export const DEFAULT_PARAMS: DeviceParams = { threshold: 0.4, delay: 2, residual: 0, recovery: 'auto', recoveryTime: 6 };

/** Allowed ranges. Shown in the editor next to each field and enforced by validation. */
export const PARAM_RANGE = {
  threshold: { min: 0.05, max: 1.2, step: 0.05, unit: { fi: 'pelin suhteellinen paine (1 = vertailu)', en: 'game relative pressure (1 = reference)' } },
  delay: { min: 0, max: 30, step: 0.5, unit: { fi: 'simuloitua sekuntia', en: 'simulated seconds' } },
  residual: { min: 0, max: 1, step: 0.05, unit: { fi: 'osuus avoimesta, 0 = täysin tiivis', en: 'fraction of open, 0 = perfect seal' } },
  recoveryTime: { min: 0, max: 60, step: 1, unit: { fi: 'simuloitua sekuntia', en: 'simulated seconds' } },
} as const;

export const PROVENANCE: L10n = {
  fi: 'Pelin oma parametri. Ei valmistajan arvo, räjähdysraja tai todellinen suoritusarvo.',
  en: 'Game parameter. Not a manufacturer rating, blast threshold or real performance value.',
};

export const paramsOf = (c: Control): DeviceParams => ({ ...DEFAULT_PARAMS, ...(c.params ?? {}) });

export function paramIssues(p: DeviceParams): { field: keyof typeof PARAM_RANGE; fi: string; en: string }[] {
  const out: { field: keyof typeof PARAM_RANGE; fi: string; en: string }[] = [];
  for (const k of Object.keys(PARAM_RANGE) as (keyof typeof PARAM_RANGE)[]) {
    const r = PARAM_RANGE[k], v = p[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < r.min || v > r.max) out.push({ field: k, fi: `Arvon on oltava välillä ${r.min} - ${r.max}.`, en: `The value must be between ${r.min} and ${r.max}.` });
  }
  if (p.recovery !== 'auto' && p.recovery !== 'manual') out.push({ field: 'recoveryTime', fi: 'Palautumistapa on virheellinen.', en: 'Invalid recovery behaviour.' });
  return out;
}

export type Phase = 'open' | 'closing' | 'closed' | 'residual';
export interface DeviceState {
  phase: Phase;
  /** Passage as a fraction of fully open (dimensionless). */
  fraction: number;
  /** Closure progress 0..1 while closing, 1 when closed, else 0. */
  progress: number;
  /** 'outward' only when the model knows it; the synthetic event reads 'event'; otherwise 'unknown'. Never inferred from absence of overpressure. */
  direction: 'outward' | 'event' | 'unknown';
  eventActive: boolean;
  /** Manual setting is Suljettu: the effective passage is zero. */
  manual?: boolean;
  /** What the automatic position would be without the manual setting. */
  autoFraction?: number;
}

/** Seconds since the event began, or null when there is no event or it has fully played out. */
export const eventTime = (simMs: number, reverseAt: number | null | undefined): number | null =>
  reverseAt === null || reverseAt === undefined || simMs < reverseAt ? null : (simMs - reverseAt) / 1000;

/** When the timeline of a device has settled and the clock may stop (seconds after the event start). */
export function settleSeconds(c: Control): number {
  const p = paramsOf(c);
  return hasClosure(c.kind) ? Math.max(EVENT_S, p.delay) + (p.recovery === 'auto' ? p.recoveryTime : 0) + 0.5 : EVENT_S;
}
/** True while any device still has a timeline to play. Lets the clock keep running only when something moves. */
export function eventPending(controls: Control[], simMs: number, reverseAt: number | null | undefined): boolean {
  const t = eventTime(simMs, reverseAt);
  if (t === null) return false;
  return controls.some((c) => hasEventResponse(c.kind) && t < settleSeconds(c));
}

export type EventPhase = 'idle' | 'active' | 'recovery' | 'done';
/**
 * Where the reverse-flow test stands. `active` while the flow runs, `recovery` while devices or the pressure are still
 * returning, then `done`. `left` is the whole seconds left in the phase (0 when there is no known countdown).
 */
export function eventStatus(controls: Control[], simMs: number, reverseAt: number | null | undefined, envBusy: boolean): { phase: EventPhase; left: number } {
  const t = eventTime(simMs, reverseAt);
  if (t === null) return { phase: 'idle', left: 0 };
  if (t < EVENT_S) return { phase: 'active', left: Math.ceil(EVENT_S - t) };
  const settle = Math.max(EVENT_S, ...controls.filter((c) => hasEventResponse(c.kind)).map(settleSeconds));
  if (t < settle) return { phase: 'recovery', left: Math.ceil(settle - t) };
  return { phase: envBusy && t < settle + 60 ? 'recovery' : 'done', left: 0 };
}

/**
 * Pure function of the device, the relative pressure and the simulated time. `relieving` is the pressure condition
 * for relief: p at or above the threshold.
 */
export function deviceState(c: Control, p: number, simMs: number, reverseAt: number | null | undefined, manual = false): DeviceState {
  const auto = autoState(c, p, simMs, reverseAt);
  if (!manual) return { ...auto, manual: false, autoFraction: auto.fraction };
  return { phase: 'closed', fraction: 0, progress: 1, direction: 'unknown', eventActive: auto.eventActive, manual: true, autoFraction: auto.fraction };
}

function autoState(c: Control, p: number, simMs: number, reverseAt: number | null | undefined): DeviceState {
  const q = paramsOf(c);
  const relief = hasRelief(c.kind) ? reliefFraction(c, p).fraction : 0, relieving = relief > 0;
  // Normal (no event) passage
  const normal = c.kind === 'backflow' ? 1 : q.residual + (1 - q.residual) * relief;
  const dt = eventTime(simMs, reverseAt);
  const base = (f: number): DeviceState => ({
    phase: f >= 0.999 || relieving ? 'open' : f <= 0 ? 'closed' : 'residual', fraction: f, progress: 0,
    direction: f > 0 && (c.kind === 'backflow' ? p > 0.02 : relieving) ? 'outward' : 'unknown', eventActive: false,
  });
  if (!hasClosure(c.kind) || dt === null) {
    const s = base(normal);
    if (dt !== null && dt < EVENT_S && s.fraction > 0) return { ...s, direction: 'event', eventActive: true };
    return { ...s, eventActive: dt !== null && dt < EVENT_S };
  }
  const evOn = dt < EVENT_S;
  if (dt < q.delay) {
    const prog = q.delay === 0 ? 1 : dt / q.delay;
    const f = normal + (q.residual - normal) * prog;
    return { phase: 'closing', fraction: f, progress: prog, direction: f > 0 ? 'event' : 'unknown', eventActive: evOn };
  }
  if (recoveredAt(c, dt)) return { ...base(normal), eventActive: false };
  return { phase: q.residual > 0 ? 'residual' : 'closed', fraction: q.residual, progress: 1, direction: evOn && q.residual > 0 ? 'event' : 'unknown', eventActive: evOn };
}

/** Has a closing device reopened by itself `t` seconds after the event started? */
export function recoveredAt(c: Control, t: number): boolean {
  const q = paramsOf(c);
  return q.recovery === 'auto' && t >= Math.max(EVENT_S, q.delay) + q.recoveryTime;
}

export const PHASE_LABEL: Record<Phase, L10n> = {
  open: { fi: 'Auki', en: 'Open' }, closing: { fi: 'Sulkeutuu', en: 'Closing' }, closed: { fi: 'Kiinni', en: 'Closed' }, residual: { fi: 'Jäännösvuoto', en: 'Residual passage' },
};
export const DIRECTION_LABEL: Record<DeviceState['direction'], L10n> = {
  outward: { fi: 'Ulospäin', en: 'Outward' }, event: { fi: 'Tapahtuma (synteettinen)', en: 'Event (synthetic)' }, unknown: { fi: 'Suunta tuntematon', en: 'Direction unknown' },
};
