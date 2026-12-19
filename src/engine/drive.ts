/**
 * Blower drive and damper position (schema 6). Data and pure functions only.
 *
 * One underlying blower covers electric-only, manual-only and dual-drive variants. A blower has exactly ONE state at a
 * time, so switching drive can never add two outputs. Manual drive does not depend on electrical power, and loss of
 * power never turns an electric setting into cranking: the setting stays, the observed output goes to zero.
 *
 * Every factor below is a relative GAME ASSUMPTION. None of them is a manufacturer value, and neither a speed step nor
 * a blade angle maps linearly to a real airflow. Three speeds or a particular damper arrangement are layout choices,
 * not a statement about any product.
 */
import type { Control, L10n, StateDef } from './types';

export interface DriveCfg { electric: boolean; manual: boolean; speeds: 1 | 2 | 3 }
/** The original blower: electric, two speeds (low/high), no crank. Existing layouts and modes keep working unchanged. */
export const DEFAULT_DRIVE: DriveCfg = { electric: true, manual: false, speeds: 2 };
export const driveOf = (c: Pick<Control, 'drive'>): DriveCfg => c.drive ?? DEFAULT_DRIVE;
export const hasCrank = (c: Pick<Control, 'drive'>): boolean => driveOf(c).manual;

const st = (id: string, fi: string, en: string): StateDef => ({ id, label: { fi, en } });

/** Relative output of an electric speed state or of cranking. Game values; the crank is slower than any electric step. */
export const SPEED_FACTOR: Record<string, number> = { low: 0.4, mid: 0.7, high: 1, on: 0.7, run: 1, crank: 0.35 };
export const speedOf = (sid: string | undefined): number => (sid ? SPEED_FACTOR[sid] ?? 0 : 0);

export type DriveMode = 'off' | 'electric' | 'manual';
/** Which drive a state id selects, and whether a person is cranking right now. */
export function driveMode(sid: string | undefined): { mode: DriveMode; cranking: boolean } {
  if (sid === 'crank') return { mode: 'manual', cranking: true };
  if (sid === 'manual') return { mode: 'manual', cranking: false };
  return { mode: speedOf(sid) > 0 ? 'electric' : 'off', cranking: false };
}
/** Does the blower deliver output? Cranking needs no power; an electric setting needs it. */
export const driverRuns = (sid: string | undefined, powered: boolean): boolean => (sid === 'crank' ? true : powered && speedOf(sid) > 0);

/** The state list of a blower for a drive configuration. Ids are stable so modes, saves and the solver keep working. */
export function blowerStates(d: DriveCfg): StateDef[] {
  const out: StateDef[] = [st('off', 'Seis', 'Stopped')];
  if (d.electric) {
    if (d.speeds === 1) out.push(st('on', 'Sähkö', 'Electric'));
    else if (d.speeds === 2) out.push(st('low', d.manual ? 'Sähkö: hidas' : 'Hidas', d.manual ? 'Electric: low' : 'Low'), st('high', d.manual ? 'Sähkö: nopea' : 'Nopea', d.manual ? 'Electric: high' : 'High'));
    else out.push(st('low', 'Sähkö I', 'Electric I'), st('mid', 'Sähkö II', 'Electric II'), st('high', 'Sähkö III', 'Electric III'));
  }
  if (d.manual) out.push(st('manual', 'Käsikäyttö', 'Manual drive'), st('crank', 'Veivaus käynnissä', 'Cranking'));
  return out;
}
/** Short speed label for the symbol and the tooltip: I, II, III (or the two-speed words). */
export function speedLabel(sid: string, d: DriveCfg): L10n | null {
  if (!d.electric) return null;
  const n = d.speeds === 3 ? { low: 'I', mid: 'II', high: 'III' }[sid] : d.speeds === 2 ? { low: 'I', high: 'II' }[sid] : sid === 'on' ? 'I' : undefined;
  return n ? { fi: n, en: n } : null;
}
export const speedLevel = (sid: string | undefined, d: DriveCfg): number => (d.speeds === 3 ? { low: 1, mid: 2, high: 3 }[sid ?? ''] ?? 0 : d.speeds === 2 ? { low: 1, high: 2 }[sid ?? ''] ?? 0 : sid === 'on' ? 1 : 0);

/** Wording of the action that enters a state. Cranking is an explicit, sustained action with its own stop. */
export const ACTION: Record<string, L10n> = {
  crank: { fi: 'Aloita veivaus', en: 'Start cranking' },
  stopCrank: { fi: 'Lopeta veivaus', en: 'Stop cranking' },
};
/** Label of the chip or button that moves a blower to state `sid` from `cur`. */
export function actionLabel(c: Control, sid: string, cur: string | undefined): L10n | null {
  if (!hasCrank(c)) return null;
  if (sid === 'crank') return ACTION.crank;
  if (sid === 'manual' && cur === 'crank') return ACTION.stopCrank;
  return null;
}

/* ------------------------------------------------------------------ dampers */
export type Steps = 3 | 5;
export const damperSteps = (c: Pick<Control, 'steps'>): Steps => c.steps ?? 3;
/** Graduated positions: opening angle of the blade in degrees (0 = closed, 90 = open, edge-on to the flow). */
const D3: [string, string, string, number][] = [['closed', 'Kiinni', 'Closed', 0], ['half', 'Puoliksi', 'Half open', 45], ['open', 'Auki', 'Open', 90]];
const D5: [string, string, string, number][] = [['closed', 'Kiinni', 'Closed', 0], ['quarter', '¼ auki', '¼ open', 22], ['half', '½ auki', '½ open', 45], ['threeq', '¾ auki', '¾ open', 67], ['open', 'Auki', 'Open', 90]];
export const damperStates = (s: Steps): StateDef[] => (s === 5 ? D5 : D3).map(([id, fi, en, a]) => st(id, `${fi}${id === 'closed' || id === 'open' ? '' : ''} (${a}°)`.replace(/ \((0|90)°\)$/, ''), `${en} (${a}°)`.replace(/ \((0|90)°\)$/, '')));
/** Relative passage of a damper position. Deliberately NOT linear in the blade angle: a game curve, no real coefficient. */
export const DAMPER_FACTOR: Record<string, number> = { closed: 0, quarter: 0.15, half: 0.5, threeq: 0.82, open: 1 };
export const damperFactor = (sid: string | undefined): number => (sid ? DAMPER_FACTOR[sid] ?? 0 : 0);
export const bladeAngle = (sid: string | undefined): number => (({ closed: 0, quarter: 22, half: 45, threeq: 67, open: 90 } as Record<string, number>)[sid ?? ''] ?? 0);

/* ------------------------------------------------------------------ presets */
export interface Preset { id: string; kind: Control['kind']; name: L10n; desc: L10n; patch: Pick<Control, 'states' | 'initial'> & Partial<Pick<Control, 'drive' | 'steps' | 'name' | 'closable'>> }
const blower = (d: DriveCfg, id: string, fi: string, en: string, dfi: string, den: string): Preset => ({
  id, kind: 'fanunit', name: { fi, en }, desc: { fi: dfi, en: den }, patch: { drive: d, states: blowerStates(d), initial: 'off', name: { fi, en } },
});
const NOTE_FI = ' Pelin oletus, ei valmistajan malli.', NOTE_EN = ' A game assumption, not a manufacturer model.';
import { CLOSABLE_STATES } from './devices';
export const PRESETS: Preset[] = [
  blower({ electric: true, manual: true, speeds: 3 }, 'blower-dual', 'Suojapuhallin (sähkö ja veivi)', 'Shelter blower (electric and crank)',
    'Yksi puhallin, kolme sähkönopeutta ja käsiveivi. Käsikäyttö toimii ilman sähköä.' + NOTE_FI, 'One blower with three electric speeds and a hand crank. Manual drive works without power.' + NOTE_EN),
  blower({ electric: false, manual: true, speeds: 1 }, 'blower-manual', 'Käsiveivattava puhallin', 'Hand-cranked blower',
    'Yksi puhallin vain käsikäytöllä. Ei tarvitse sähköä.' + NOTE_FI, 'One blower with manual drive only. Needs no power.' + NOTE_EN),
  {
    id: 'damper-graduated', kind: 'damper', name: { fi: 'Säätöpelti (viisiportainen)', en: 'Adjustable damper (five steps)' },
    desc: { fi: 'Läppäpelti, jonka terän kulma säädetään viiteen asentoon. Läpäisy ei ole suoraan verrannollinen kulmaan.' + NOTE_FI, en: 'Butterfly damper with the blade set in five steps. Passage is not proportional to the angle.' + NOTE_EN },
    patch: { steps: 5, states: damperStates(5), initial: 'open', name: { fi: 'Säätöpelti', en: 'Adjustable damper' } },
  },
  {
    id: 'relief-closable', kind: 'relief', name: { fi: 'Ylipainepelti (suljettava)', en: 'Pressure relief device (closable)' },
    desc: { fi: 'Avautuu paineesta itse. Asetukset Automaattinen ja Suljettu; Suljettu poistaa aukon pelin idealisoidussa mallissa.' + NOTE_FI, en: 'Opens on pressure by itself. Settings Automatic and Closed; Closed removes the passage in the idealised game model.' + NOTE_EN },
    patch: { closable: true, states: CLOSABLE_STATES, initial: 'auto', name: { fi: 'Ylipainepelti (suljettava)', en: 'Relief device (closable)' } },
  },
  {
    id: 'reliefclosure-closable', kind: 'reliefclosure', name: { fi: 'Ylipaine- ja sulkupelti (suljettava)', en: 'Relief and closure device (closable)' },
    desc: { fi: 'Ylipainetoiminto ja takaisinvirtauksen sulku. Käsiasetus Suljettu sulkee aukon kokonaan pelissä.' + NOTE_FI, en: 'Pressure relief and reverse closure. The manual setting Closed shuts the passage completely in the game.' + NOTE_EN },
    patch: { closable: true, states: CLOSABLE_STATES, initial: 'auto', name: { fi: 'Ylipaine- ja sulkupelti (suljettava)', en: 'Relief and closure device (closable)' } },
  },
];
export const presetById = (id: string): Preset | undefined => PRESETS.find((p) => p.id === id);

/** Regenerate states after a drive or step change. The current initial state is kept when it still exists, else the first state. */
export function withDrive(c: Control, d: DriveCfg): Control {
  const states = blowerStates(d);
  return { ...c, drive: d, states, initial: states.some((s) => s.id === c.initial) ? c.initial : 'off' };
}
export function withSteps(c: Control, s: Steps): Control {
  const states = damperStates(s);
  return { ...c, steps: s, states, initial: states.some((x) => x.id === c.initial) ? c.initial : 'open' };
}
