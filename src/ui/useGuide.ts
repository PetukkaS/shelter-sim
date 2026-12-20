import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GUIDE_STEPS, applyCheckpoint, evalGuide, guideFingerprint, stepById } from '../engine/guide';
import type { GuideFact, GuideStep } from '../engine/guide';
import { apartment } from '../data/apartment';
import { clearGuide, loadGuide, saveGuide, saveInvite } from '../storage';
import type { Layout, Run } from '../engine/types';

export interface GuideApi {
  step: GuideStep; index: number; total: number;
  done: boolean; finished: boolean; stale: boolean;
  facts: GuideFact[]; emit: (f: GuideFact) => void;
  next: () => void; back: () => void; skip: () => void; restore: () => void; restart: () => void; exit: () => void;
  answer: (v: 'same' | 'differs') => void;
  /** Object ids to highlight in the scene, and interface targets (`ui:name`). */
  objects: string[]; ui: string[];
  skipped: string[]; completed: string[];
}

interface Opts {
  enabled: boolean; layout: Layout; run: Run; refCol: string | null;
  /** Put the game into the step's starting state. Receives the run built by the engine and the mode it belongs to. */
  apply: (r: Run, mode: 'free' | 'challenge', challenge?: string) => void;
  onExit: () => void;
}

/**
 * Guide controller: where the player is, what they did since the step began, and whether the step's predicate holds.
 * It reads the real run; it never writes a result of its own.
 */
export function useGuide(o: Opts): GuideApi | null {
  const fp = useMemo(() => guideFingerprint(apartment), []);
  const saved = useMemo(() => (o.enabled ? loadGuide() : null), [o.enabled]);
  const stale = !!saved && saved.fp !== fp;
  const [stepId, setStepId] = useState<string>(() => (saved && !stale && stepById(saved.step) ? saved.step : GUIDE_STEPS[0].id));
  const [completed, setCompleted] = useState<string[]>(() => (saved && !stale ? saved.done : []));
  const [skipped, setSkipped] = useState<string[]>(() => (saved && !stale ? saved.skipped : []));
  const [finished, setFinished] = useState(false);
  const [facts, setFacts] = useState<GuideFact[]>([]);
  const base = useRef<{ states: Record<string, string>; moves: number }>({ states: o.run.states, moves: o.run.moves });
  const runRef = useRef(o.run); runRef.current = o.run;
  const optRef = useRef(o); optRef.current = o;
  const step = stepById(stepId) ?? GUIDE_STEPS[0];
  const index = GUIDE_STEPS.findIndex((s) => s.id === step.id);

  const persist = useCallback((id: string, done: string[], sk: string[]) => { saveGuide({ v: 1, fp, step: id, done, skipped: sk }); }, [fp]);
  const enter = useCallback((id: string, fresh: boolean) => {
    const st = stepById(id)!;
    setStepId(id); setFacts([]); setFinished(false);
    if (fresh) {
      const r = applyCheckpoint(optRef.current.layout, st.checkpoint);
      base.current = { states: r.states, moves: r.moves };
      optRef.current.apply(r, st.checkpoint.mode, st.checkpoint.challenge);
    } else base.current = { states: runRef.current.states, moves: runRef.current.moves };
  }, []);

  // Opening the guide: resume the saved step from a coherent checkpoint, or start at the first step.
  const started = useRef(false);
  useEffect(() => {
    if (!o.enabled || started.current) return;
    started.current = true;
    if (stale) clearGuide();
    saveInvite('started');
    enter(stepById(saved && !stale ? saved.step : '') ? saved!.step : GUIDE_STEPS[0].id, true);
  }, [o.enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const emit = useCallback((f: GuideFact) => setFacts((fs) => {
    // identical facts add nothing; the list stays short
    if (fs.some((x) => JSON.stringify(x) === JSON.stringify(f))) return fs;
    return [...fs.slice(-60), f];
  }), []);

  const done = useMemo(() => o.enabled && !finished && evalGuide(step.done, { layout: o.layout, run: o.run, facts, base: base.current, refCol: o.refCol }), [o.enabled, o.layout, o.run, facts, step, finished, o.refCol]);

  const go = useCallback((i: number, fresh: boolean, markDone?: 'done' | 'skipped') => {
    let d = completed, sk = skipped;
    if (markDone === 'done' && !d.includes(step.id)) d = [...d, step.id];
    if (markDone === 'skipped' && !sk.includes(step.id)) sk = [...sk, step.id];
    setCompleted(d); setSkipped(sk);
    if (i >= GUIDE_STEPS.length) { setFinished(true); persist(GUIDE_STEPS[GUIDE_STEPS.length - 1].id, d, sk); return; }
    const id = GUIDE_STEPS[Math.max(0, i)].id;
    persist(id, d, sk);
    enter(id, fresh || !!GUIDE_STEPS[Math.max(0, i)].resetOnEnter);
  }, [completed, skipped, step.id, persist, enter]);

  const api: GuideApi | null = o.enabled ? {
    step, index, total: GUIDE_STEPS.length, done, finished, stale, facts, emit,
    next: () => go(index + 1, false, 'done'),
    back: () => go(index - 1, true),
    skip: () => go(index + 1, true, 'skipped'),
    restore: () => go(index, true),
    restart: () => { clearGuide(); setCompleted([]); setSkipped([]); persist(GUIDE_STEPS[0].id, [], []); enter(GUIDE_STEPS[0].id, true); },
    exit: o.onExit,
    answer: (v) => emit({ k: 'answer', v }),
    objects: step.target.filter((t) => !t.startsWith('ui:')), ui: step.target.filter((t) => t.startsWith('ui:')).map((t) => t.slice(3)),
    skipped, completed,
  } : null;
  return api;
}
