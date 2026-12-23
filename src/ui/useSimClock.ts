import { useCallback, useEffect, useRef, useState } from 'react';
import { STEP_MS } from '../engine/engine';
import { FRAME_MS, advanceWithin, allowedSpeeds, owedAfter, speedFor } from '../engine/clock';
import type { Speed } from '../engine/clock';
import type { Layout, Run } from '../engine/types';

interface Options {
  layout: Layout; run: Run; guided: boolean;
  /** Stopped from outside (another view is open). */
  held: boolean;
  /** `?manualClock`: tests advance time themselves. */
  manual: boolean;
  /** Store a computed step. `base` is the run it started from. When the state has moved on, run `ms` again from the newer one. */
  commit: (base: Run, next: Run, ms: number) => void;
}
export interface SimClock {
  /** Speed in use: 0 while paused, 1 where the chosen speed is not allowed. */
  speed: Speed;
  /** 0 pauses. Any other value also resumes. */
  setSpeed: (s: Speed) => void;
  paused: boolean; setPaused: (p: boolean) => void;
  allowed: readonly Speed[];
  /** Simulated seconds per real second lately. Below `speed` when the device cannot keep up, 0 when nothing moves. */
  actual: () => number;
}

/** The single clock of the game: fixed steps, a bounded amount of work per update, nothing at all while the run is idle. */
export function useSimClock({ layout, run, guided, held, manual, commit }: Options): SimClock {
  const [chosen, setChosen] = useState<Exclude<Speed, 0>>(1);
  const [paused, setPaused] = useState(false);
  const speed: Speed = paused ? 0 : speedFor(run, chosen, guided);
  const live = useRef({ run, speed, held, commit }); live.current = { run, speed, held, commit };
  const actual = useRef(0);
  useEffect(() => {
    if (manual) return;
    let raf = 0, last = performance.now(), real = 0, owed = 0, at: Speed = 1;
    const loop = (t: number) => {
      const { run: base, speed: s, held: h } = live.current;
      real += Math.max(0, t - last); last = t;
      if (document.hidden || h || s === 0) { real = 0; owed = 0; actual.current = 0; }
      else if (real >= FRAME_MS) {
        if (s !== at) { owed = 0; at = s; }
        owed = owedAfter(owed, real, s);
        const a = advanceWithin(layout, base, owed);
        actual.current += (a.doneMs / real - actual.current) * 0.2;
        if (a.doneMs > 0) { live.current.commit(base, a.run, a.doneMs); live.current.run = a.run; }
        owed %= STEP_MS; real = 0;
      }
      raf = requestAnimationFrame(loop);
    };
    const vis = () => { last = performance.now(); };
    document.addEventListener('visibilitychange', vis);
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vis); };
  }, [layout, manual]);
  const setSpeed = useCallback((s: Speed) => { setPaused(s === 0); if (s !== 0) setChosen(s); }, []);
  return { speed, setSpeed, paused, setPaused, allowed: allowedSpeeds(run, guided), actual: () => actual.current };
}
