/**
 * Opastus (v1.6.1): one continuous exercise on a private copy of the apartment shelter:
 * Valmiustila -> Sulkukäyttö -> Valmiustila. The current step is derived from the real run and the line card, so
 * correct actions count in any order and already satisfied requirements are skipped. Nothing here simulates success.
 */
import { modeControls, modeMismatches, modeOf, positionsFor, startRun } from './engine';
import type { Mismatch } from './engine';
import type { L10n, Layout, Run } from './types';

export const GUIDE_LAYOUT_ID = 'opastus';
export const GUIDE_CABINET = 'LK1';
export const GUIDE_TARGET = 'sulku';
export const GUIDE_HOME = 'valmius';

export type GuideStepId = 'cabinet' | 'column' | 'set' | 'activate' | 'return-set' | 'return-activate' | 'done';
export const GUIDE_STEPS: GuideStepId[] = ['cabinet', 'column', 'set', 'activate', 'return-set', 'return-activate'];

/** What has happened so far. Flags only move forward; everything else is read from the run. */
export interface GuideFlags { cabinet: boolean; column: boolean; entered: boolean; returned: boolean }
export const NO_FLAGS: GuideFlags = { cabinet: false, column: false, entered: false, returned: false };

/** Returns the same object when nothing new happened. */
export function advanceFlags(f: GuideFlags, run: Run, refCol: string | null): GuideFlags {
  const column = f.column || refCol === GUIDE_TARGET;
  const entered = f.entered || run.activeMode === GUIDE_TARGET;
  const returned = f.returned || (entered && run.activeMode === GUIDE_HOME);
  return column === f.column && entered === f.entered && returned === f.returned ? f : { ...f, column, entered, returned };
}

/** Objects that still differ from what the mode requires, in the line card's order. */
export function outstanding(l: Layout, run: Run, modeId: string): Mismatch[] {
  const order = (l.lines ?? []).flatMap((ln) => ln.members.map((m) => m.c));
  const rank = (c: string) => { const i = order.indexOf(c); return i < 0 ? order.length : i; };
  return modeMismatches(l, run, modeId).sort((a, b) => rank(a.c) - rank(b.c));
}

export function guideStep(l: Layout, run: Run, f: GuideFlags): GuideStepId {
  if (f.returned) return 'done';
  if (f.entered) return outstanding(l, run, GUIDE_HOME).length ? 'return-set' : 'return-activate';
  if (!outstanding(l, run, GUIDE_TARGET).length) return 'activate';
  if (!f.cabinet) return 'cabinet';
  return f.column ? 'set' : 'column';
}

/** The mode whose requirements the step is about. */
export const stepMode = (s: GuideStepId): string => (s === 'return-set' || s === 'return-activate' || s === 'done' ? GUIDE_HOME : GUIDE_TARGET);

/** The exercise starts in an established readiness state. */
export const startGuideRun = (l: Layout): Run => ({ ...startRun(l), activeMode: GUIDE_HOME });

/** A copy of the bundled apartment shelter with its current ids. It never shares state with a saved run or a custom layout. */
export function guideLayoutOf(apartment: Layout): Layout {
  const copy = JSON.parse(JSON.stringify(apartment)) as Layout;
  // The exercise is about equipment: nobody is inside.
  copy.rooms = copy.rooms.map(({ occupants: _o, ...r }) => r);
  delete copy.capacity;
  return { ...copy, id: GUIDE_LAYOUT_ID, bundled: false, name: { fi: `Opastus: ${apartment.name.fi}`, en: `Guide: ${apartment.name.en}` } };
}

/** Problems of the exercise against a layout. Empty = playable. */
export function scenarioIssues(l: Layout): string[] {
  const out: string[] = [];
  const members = new Set((l.lines ?? []).filter((ln) => ln.cabinet === GUIDE_CABINET).flatMap((ln) => ln.members.map((m) => m.c)));
  if (!l.controls.some((c) => c.id === GUIDE_CABINET)) out.push(`cabinet ${GUIDE_CABINET} missing`);
  for (const id of [GUIDE_TARGET, GUIDE_HOME]) {
    const m = modeOf(l, id);
    if (!m) { out.push(`mode ${id} missing`); continue; }
    const pos = positionsFor(l, m);
    for (const c of modeControls(m)) {
      const s = pos[c];
      const ctl = l.controls.find((x) => x.id === c);
      if (!ctl || !ctl.states.some((x) => x.id === s)) out.push(`${id}: ${c}=${s} invalid`);
      else if (!members.has(c)) out.push(`${id}: ${c} is not on the card`);
    }
  }
  if (!out.length && outstanding(l, startGuideRun(l), GUIDE_HOME).length) out.push('the start is not readiness');
  return out;
}

export const STEP_TITLE: Record<GuideStepId, L10n> = {
  cabinet: { fi: 'Linjakaappi', en: 'Line cabinet' },
  column: { fi: 'Linjakortti', en: 'Line card' },
  set: { fi: 'Sulkukäyttöön', en: 'To sealed operation' },
  activate: { fi: 'Aktivoi Sulkukäyttö', en: 'Activate sealed operation' },
  'return-set': { fi: 'Takaisin valmiustilaan', en: 'Back to readiness' },
  'return-activate': { fi: 'Aktivoi Valmiustila', en: 'Activate readiness' },
  done: { fi: 'Harjoitus valmis', en: 'Exercise complete' },
};
export const STEP_TEXT: Record<GuideStepId, L10n> = {
  cabinet: { fi: 'Avaa linjakaappi LK1.', en: 'Open the line cabinet LK1.' },
  column: { fi: 'Valitse linjakortista sarake Sulkukäyttö (avaa kaappi LK1, jos kortti on kiinni).', en: 'Pick the Sealed operation column on the line card (open cabinet LK1 if the card is closed).' },
  set: { fi: 'Sulje kortti ja aseta korostetut laitteet Sulkukäytön mukaisiksi. Järjestys on vapaa.', en: 'Close the card and set the highlighted equipment for Sealed operation, in any order.' },
  activate: { fi: 'Valitse pyydetyksi tilaksi Sulkukäyttö ja paina Aktivoi.', en: 'Request Sealed operation and press Activate.' },
  'return-set': { fi: 'Palauta laitteet Valmiustilaan. Linjakortti kertoo vaaditut asennot.', en: 'Return the equipment to Readiness. The line card shows the required positions.' },
  'return-activate': { fi: 'Aktivoi Valmiustila.', en: 'Activate Readiness.' },
  done: { fi: 'Kävit läpi Valmiustilan, Sulkukäytön ja paluun. Voit aloittaa alusta tai poistua.', en: 'You went from Readiness to Sealed operation and back. Start again or exit.' },
};
