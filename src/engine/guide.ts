/**
 * Opastus (v1.4): the guided introduction, as plain data. The scenario names stable step and target ids, typed
 * completion predicates, hint texts and optional checkpoints. Nothing here is evaluated as code, nothing depends on the
 * DOM or on click coordinates, and nothing simulates a success: completion is read from facts that the real interface
 * emits and from the real engine run.
 */
import { lineTag, setOutage, startRun, withDerived, modeOf } from './engine';
import { equilibrium, hasSim } from './physics';
import { layoutFingerprint } from './fingerprint';
import type { L10n, Layout, Run } from './types';

/** Things the player did, as emitted by the interface since the current step began. */
export type GuideFact =
  | { k: 'inspect'; c: string; s?: string; dark?: boolean }
  | { k: 'info'; c: string }
  | { k: 'view'; v: string }
  | { k: 'cabinet'; c: string; line: string }
  | { k: 'locate'; c: string }
  | { k: 'answer'; v: 'same' | 'differs' }
  /** The beam was moved by pointer or touch while the mains were out. */
  | { k: 'lamp' }
  /** Aim mode (keyboard equivalent) was switched on. */
  | { k: 'aim' };

export type GuidePred =
  | { t: 'fact'; k: GuideFact['k']; c?: string; v?: string; line?: string; dark?: boolean }
  /** The line card currently highlights a reference column (a state, not an event: it holds until changed). */
  | { t: 'refcol'; m?: string }
  /** The object's state differs from the step's baseline, recorded by the engine as a move. */
  | { t: 'changed'; c: string }
  | { t: 'unchanged'; c: string }
  /** The object was inspected and its reading differs from the baseline reading. */
  | { t: 'observed'; c: string }
  | { t: 'outage' }
  | { t: 'won' }
  /** The answer given matches what the engine says about the object's current state against the mode's column. */
  | { t: 'compare'; c: string; mode: string }
  | { t: 'and'; all: GuidePred[] } | { t: 'or'; any: GuidePred[] };

export interface Checkpoint {
  mode: 'free' | 'challenge';
  challenge?: string;
  states?: Record<string, string>;
  outage?: boolean;
}

export interface GuideStep {
  id: string;
  stage: number;
  title: L10n;
  /** Object ids, or `ui:name` for an interface element. Only objects the player can see are highlighted in a blackout. */
  target: string[];
  /** One short instruction. `{tag:ID}` and `{name:ID}` are filled in from the layout. */
  text: L10n;
  hint: L10n;
  done: GuidePred;
  /** The coherent state at the start of the step. Applied when the player goes back, skips or restarts. */
  checkpoint: Checkpoint;
  /** Apply the checkpoint also when arriving by completing the previous step. */
  resetOnEnter?: boolean;
  /** Yes/no comparison buttons. */
  compare?: { c: string; mode: string };
  /** Names mode forced during the guide. */
}

const L = (fi: string, en: string): L10n => ({ fi, en });

/** Free play from the apartment's own start (readiness). */
const FREE: Checkpoint = { mode: 'free', outage: false };

export const GUIDE_LAYOUT_ID = 'opastus';

export const GUIDE_STEPS: GuideStep[] = [
  {
    id: 'explore', stage: 1, title: L('Tutustu suojaan', 'Look around the shelter'), target: ['PL1'], checkpoint: FREE,
    text: L('Etsi {name:PL1} ({id:PL1}) ja osoita sitä hiirellä, kosketuksella tai Tab-näppäimellä.', 'Find the {name:PL1} ({id:PL1}) and point at it with the mouse, a touch or the Tab key.'),
    hint: L('Luukku on suuren salin itäseinällä.', 'The hatch is on the east wall of the large hall.'),
    done: { t: 'fact', k: 'inspect', c: 'PL1' },
  },
  {
    id: 'devices', stage: 2, title: L('Laitteet', 'Equipment'), target: ['PL1', 'ui:info', 'ui:view'], checkpoint: FREE,
    text: L('Avaa kohteen {id:PL1} tiedot (i-painike ja napautus) ja vaihda näkymäksi Piirustus. Vertaa symbolia kuvaan.', 'Open the information of {id:PL1} (info button, then tap it) and switch the view to Drawing. Compare the symbol with the picture.'),
    hint: L('Paina i-painiketta, napauta luukkua ja valitse oikealta Piirustus.', 'Press the info button, tap the hatch and choose Drawing at the top right.'),
    done: { t: 'and', all: [{ t: 'fact', k: 'info', c: 'PL1' }, { t: 'fact', k: 'view', v: 'piirustus' }] },
  },
  {
    id: 'cabinet', stage: 3, title: L('Linjakaappi', 'Line cabinet'), target: ['LK1'], checkpoint: FREE,
    text: L('Etsi linjakaappi {id:LK1} ja avaa se. Yksi kaappi avaa yhden kortin.', 'Find the line cabinet {id:LK1} and open it. One cabinet opens one card.'),
    hint: L('Kaappi on ilmanvaihtolaitteiden vieressä pohjoisosassa.', 'The cabinet is next to the ventilation equipment in the north part.'),
    done: { t: 'fact', k: 'cabinet', c: 'LK1', line: 'A' },
  },
  {
    id: 'card', stage: 4, title: L('Linjakortti', 'Line card'), target: ['ui:refcol', 'ui:row:IK1'], checkpoint: { ...FREE },
    text: L('Valitse korostettava sarake ja etsi rivi {tag:IK1} ({id:IK1}). Rivi ja piirros osoittavat samaa tunnusta.', 'Pick a column to highlight and find row {tag:IK1} ({id:IK1}). The row and the drawing point at the same ID.'),
    hint: L('Napsauta riviä tai sen numeroa piirroksessa. Valinta näkyy molemmissa.', 'Click the row or its number in the drawing. The selection shows in both.'),
    done: { t: 'and', all: [{ t: 'refcol' }, { t: 'fact', k: 'locate', c: 'IK1' }] },
  },
  {
    id: 'compare', stage: 5, title: L('Käyttötilat', 'Operating states'), target: ['IK1', 'ui:refcol'], checkpoint: FREE,
    compare: { c: 'IK1', mode: 'sulku' },
    text: L('Valitse sarake Sulkukäyttö. Vertaa kohteen {id:IK1} vaadittua tilaa sen nykyiseen tilaan pelissä. Ovatko ne samat?', 'Pick the Closed operation column. Compare the state it requires of {id:IK1} with its current state in the game. Are they the same?'),
    hint: L('Nykyinen tila näkyy kohteen tiedoissa. Älä muuta mitään: vain vertaa.', 'The current state is in the object information. Do not change anything: only compare.'),
    done: { t: 'and', all: [{ t: 'refcol', m: 'sulku' }, { t: 'compare', c: 'IK1', mode: 'sulku' }, { t: 'unchanged', c: 'IK1' }] },
  },
  {
    id: 'gauges', stage: 6, title: L('Mittarit', 'Instruments'), target: ['IK1', 'GA1'], checkpoint: FREE,
    text: L('Muuta kohteen {id:IK1} asentoa yhden kerran ja tutki sitten mittaria {id:GA1}. Voit palauttaa asennon.', 'Change the position of {id:IK1} once, then inspect the gauge {id:GA1}. You can put it back afterwards.'),
    hint: L('Napsauta puhallinta ja osoita sen jälkeen virtausmittaria. Lukema seuraa puhaltimen asentoa.', 'Click the blower, then point at the flow gauge. The reading follows the blower position.'),
    done: { t: 'and', all: [{ t: 'changed', c: 'IK1' }, { t: 'observed', c: 'GA1' }] },
  },
  {
    id: 'blackout', stage: 7, title: L('Sähkökatko', 'Power outage'), target: ['ui:blackout', 'ui:lamp'], checkpoint: FREE,
    text: L('Paina Sähkökatko. Liikuta taskulampun sädettä (hiiri, kosketus tai Kohdista-painike ja nuolinäppäimet) ja tutki valaistua kohdetta.', 'Press Blackout. Move the flashlight beam (mouse, touch, or the Aim button with the arrow keys) and inspect an illuminated object.'),
    hint: L('Pimeässä näkyvät vain lampun valaisemat kohteet. Liikuta osoitinta tai käytä Kohdista-painiketta.', 'In the dark only objects lit by the lamp are visible. Move the pointer or use the Aim button.'),
    done: { t: 'and', all: [{ t: 'outage' }, { t: 'or', any: [{ t: 'fact', k: 'lamp' }, { t: 'fact', k: 'aim' }] }, { t: 'fact', k: 'inspect', dark: true }] },
  },
  {
    id: 'try', stage: 8, title: L('Kokeile itse', 'Try it yourself'), target: ['ui:modebar'], checkpoint: { mode: 'challenge', challenge: 'sulku', outage: false }, resetOnEnter: true,
    text: L('Hae suoja Sulkukäyttöön: pyydä tila, aseta kohteet linjakortin sarakkeen mukaan ja paina Aktivoi.', 'Bring the shelter to Closed operation: request the mode, set the objects as the card column shows, and press Activate.'),
    hint: L('Avaa linjakortti, valitse sarake Sulkukäyttö ja aseta rivien kohteet. Odota hetki ennen aktivointia.', 'Open the line card, pick the Closed operation column and set the objects of each row. Wait a moment before activating.'),
    done: { t: 'won' },
  },
];

export const stepIndex = (id: string): number => GUIDE_STEPS.findIndex((s) => s.id === id);
export const stepById = (id: string): GuideStep | undefined => GUIDE_STEPS.find((s) => s.id === id);

/** Fill the placeholders of a step text from the layout. */
export function fillText(layout: Layout, t: L10n): L10n {
  const f = (s: string, lang: 'fi' | 'en') => s
    .replace(/\{tag:([A-Za-z0-9_-]+)\}/g, (_m, id: string) => lineTag(layout, id) ?? id)
    .replace(/\{name:([A-Za-z0-9_-]+)\}/g, (_m, id: string) => layout.controls.find((c) => c.id === id)?.name[lang] ?? id)
    .replace(/\{id:([A-Za-z0-9_-]+)\}/g, '$1');
  return { fi: f(t.fi, 'fi'), en: f(t.en, 'en') };
}

/** A copy of the bundled apartment shelter with its current ids. It never shares state with a saved run or a custom layout. */
export function guideLayoutOf(apartment: Layout): Layout {
  const copy = JSON.parse(JSON.stringify(apartment)) as Layout;
  return { ...copy, id: GUIDE_LAYOUT_ID, bundled: false, name: { fi: `Opastus: ${apartment.name.fi}`, en: `Guide: ${apartment.name.en}` } };
}
export const guideFingerprint = (apartment: Layout): string => layoutFingerprint(apartment);

/** The run a step starts from, built only from ordinary engine functions. */
export function applyCheckpoint(layout: Layout, cp: Checkpoint): Run {
  let r = startRun(layout, cp.mode === 'challenge' ? cp.challenge ?? null : null);
  if (cp.states) {
    r = withDerived(layout, { ...r, states: { ...r.states, ...cp.states } });
    if (hasSim(layout)) r = { ...r, env: equilibrium(layout, r) };
  }
  if (cp.outage !== undefined) r = setOutage(r, cp.outage);
  return r;
}

export interface GuideCtx {
  layout: Layout; run: Run; facts: GuideFact[];
  /** Reference column currently highlighted on the line card, or null. */
  refCol?: string | null;
  /** The run when the step began. */
  base: { states: Record<string, string>; moves: number };
}

/** The honest comparison: does the object's current state differ from what the mode's column requires of it? */
export function truthDiffers(layout: Layout, run: Run, c: string, mode: string): boolean | null {
  const m = modeOf(layout, mode);
  if (!m || m.requires[c] === undefined) return null;
  return run.states[c] !== m.requires[c];
}

export function evalGuide(p: GuidePred, x: GuideCtx): boolean {
  switch (p.t) {
    case 'fact':
      return x.facts.some((f) => f.k === p.k
        && (p.c === undefined || ('c' in f && f.c === p.c))
        && (p.v === undefined || ('v' in f && f.v === p.v))
        && (p.line === undefined || ('line' in f && f.line === p.line))
        && (p.dark === undefined || (f.k === 'inspect' && !!f.dark === p.dark)));
    case 'refcol': return !!x.refCol && (p.m === undefined || x.refCol === p.m);
    case 'changed': return x.run.states[p.c] !== x.base.states[p.c] && x.run.moves > x.base.moves;
    case 'unchanged': return x.run.states[p.c] === x.base.states[p.c];
    case 'observed': return x.facts.some((f) => f.k === 'inspect' && f.c === p.c && f.s !== undefined && f.s !== x.base.states[p.c]);
    case 'outage': return !!x.run.outage;
    case 'won': return x.run.status === 'won';
    case 'compare': {
      const t = truthDiffers(x.layout, x.run, p.c, p.mode);
      const a = [...x.facts].reverse().find((f) => f.k === 'answer');
      return t !== null && !!a && a.k === 'answer' && (a.v === 'differs') === t;
    }
    case 'and': return p.all.every((q) => evalGuide(q, x));
    case 'or': return p.any.some((q) => evalGuide(q, x));
  }
}

/** Problems of the scenario against a layout: missing targets, unknown states or challenges. Empty = playable. */
export function scenarioIssues(layout: Layout): string[] {
  const out: string[] = [];
  const ids = new Set(layout.controls.map((c) => c.id));
  const preds = (p: GuidePred): GuidePred[] => (p.t === 'and' ? p.all.flatMap(preds) : p.t === 'or' ? p.any.flatMap(preds) : [p]);
  for (const s of GUIDE_STEPS) {
    for (const t of s.target) { const id = t.startsWith('ui:') ? null : t; if (id && !ids.has(id)) out.push(`${s.id}: target ${id} missing`); }
    for (const [k, v] of Object.entries(s.checkpoint.states ?? {})) { const c = layout.controls.find((q) => q.id === k); if (!c || !c.states.some((q) => q.id === v)) out.push(`${s.id}: checkpoint ${k}=${v} invalid`); }
    if (s.checkpoint.challenge && !layout.challenges.some((c) => c.id === s.checkpoint.challenge)) out.push(`${s.id}: challenge missing`);
    for (const p of preds(s.done)) {
      if ('c' in p && p.c && !ids.has(p.c)) out.push(`${s.id}: predicate object ${p.c} missing`);
      if (p.t === 'compare' && !layout.modes.some((m) => m.id === p.mode)) out.push(`${s.id}: mode ${p.mode} missing`);
    }
    if (s.compare && truthDiffers(layout, applyCheckpoint(layout, s.checkpoint), s.compare.c, s.compare.mode) === null) out.push(`${s.id}: comparison has no reference`);
  }
  return out;
}
