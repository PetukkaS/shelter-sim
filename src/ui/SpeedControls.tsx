import { useEffect, useRef, useState } from 'react';
import { SPEEDS } from '../engine/clock';
import type { Lang } from '../engine/types';
import type { SimClock } from './useSimClock';
import { fmtNum } from '../engine/plan';
import { tr } from '../i18n';
import { L, fmtElapsed } from './format';

/** How often the real speed is looked at, ms. */
const LOOK_MS = 1000;

/**
 * Pause and simulation speed, with the elapsed simulated time. The real speed is shown only when it stays clearly below
 * the chosen one; it is looked at once a second, so it causes no rendering of its own otherwise.
 */
export function SpeedControls({ clock, simMs, resting, lang }: { clock: SimClock; simMs: number; /** Nothing changes, so time stands. */ resting: boolean; lang: Lang }) {
  const [slow, setSlow] = useState<number | null>(null);
  const ref = useRef({ clock, resting }); ref.current = { clock, resting };
  useEffect(() => {
    let low = 0;
    const h = window.setInterval(() => {
      const { clock: c, resting: r } = ref.current;
      const real = c.actual(), behind = c.speed > 1 && !r && !document.hidden && real > 0 && real < c.speed * 0.85;
      low = behind ? low + 1 : 0;
      setSlow(low >= 2 ? Math.round(real) : null);
    }, LOOK_MS);
    return () => window.clearInterval(h);
  }, []);
  return (
    <span className="speedbox">
      <span className="speeds" role="group" aria-label={L(lang, 'Simulaation nopeus', 'Simulation speed')}>
        <button onClick={() => clock.setPaused(!clock.paused)} aria-pressed={clock.paused} data-testid="clock-btn">{clock.paused ? tr(lang, 'resume') : tr(lang, 'pause')}</button>
        {SPEEDS.filter((s) => s > 0).map((s) => (
          <button key={s} data-testid={`speed-${s}`} aria-pressed={clock.speed === s} disabled={!clock.allowed.includes(s)}
            title={clock.allowed.includes(s) ? undefined : L(lang, 'Haasteissa ja opastuksessa vain 1×', 'Challenges and the guide run at 1× only')}
            onClick={() => clock.setSpeed(s)}>{s}×</button>
        ))}
      </span>
      <span className="simtime" data-testid="sim-time" title={L(lang, 'Simuloitu aika', 'Simulated time')}>{fmtElapsed(simMs)}</span>
      {slow !== null && clock.speed > slow && <span className="simslow" data-testid="sim-slow" role="status">{L(lang, `toteutuu ~${fmtNum(slow, lang, 0)}×`, `running at ~${slow}×`)}</span>}
      {resting && clock.speed > 0 && <span className="simrest" data-testid="sim-rest" title={L(lang, 'Mikään ei muutu, joten aika seisoo.', 'Nothing changes, so time stands still.')}>{L(lang, 'vakaa tila', 'steady')}</span>}
    </span>
  );
}
