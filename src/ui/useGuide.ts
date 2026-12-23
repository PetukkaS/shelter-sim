import { useState } from 'react';
import { GUIDE_CABINET, NO_FLAGS, advanceFlags, guideStep, outstanding, stepMode } from '../engine/guide';
import type { GuideFlags, GuideStepId } from '../engine/guide';
import type { Mismatch } from '../engine/engine';
import type { Layout, Run } from '../engine/types';

export interface GuideApi {
  step: GuideStepId;
  /** Requirements of the step's mode that are not met yet. */
  left: Mismatch[];
  /** The device revealed with "Näytä seuraava laite", while it is still outstanding. */
  shown: Mismatch | null;
  /** Object ids to ring in the scene and interface targets (`data-guide` values). */
  objects: string[]; ui: string[];
  cabinetOpened: (id: string) => void;
  showNext: () => Mismatch | null;
  focus: (c: string) => void;
  restart: () => void; exit: () => void;
}

interface Opts {
  enabled: boolean; layout: Layout; run: Run; refCol: string | null;
  /** Put the game back into the exercise's start. */
  reset: () => void;
  onExit: () => void;
}

/** Guide controller. It reads the real run and never writes a result of its own. */
export function useGuide(o: Opts): GuideApi | null {
  const [flags, setFlags] = useState<GuideFlags>(NO_FLAGS);
  const [picked, setPicked] = useState<{ step: GuideStepId; c: string } | null>(null);
  if (!o.enabled) return null;
  const next = advanceFlags(flags, o.run, o.refCol);
  if (next !== flags) setFlags(next);
  const step = guideStep(o.layout, o.run, next);
  const left = step === 'done' ? [] : outstanding(o.layout, o.run, stepMode(step));
  // A device revealed in one step is not carried into the next.
  const shownId = picked?.step === step ? picked.c : null;
  const shown = left.find((x) => x.c === shownId) ?? null;
  const objects = step === 'cabinet' || step === 'column' ? [GUIDE_CABINET]
    : step === 'set' ? left.map((x) => x.c)
      : step === 'return-set' && shown ? [shown.c] : [];
  const ui = step === 'column' ? ['col-sulku'] : step === 'activate' ? [o.run.requestedMode === 'sulku' ? 'activate' : 'mode-sulku'] : [];
  return {
    step, left, shown, objects, ui,
    cabinetOpened: (id) => { if (id === GUIDE_CABINET) setFlags((f) => (f.cabinet ? f : { ...f, cabinet: true })); },
    showNext: () => {
      if (!left.length) return null;
      const i = left.findIndex((x) => x.c === shownId);
      const n = left[(i + 1) % left.length]; setPicked({ step, c: n.c }); return n;
    },
    focus: (c) => setPicked({ step, c }),
    restart: () => { setFlags(NO_FLAGS); setPicked(null); o.reset(); },
    exit: o.onExit,
  };
}
