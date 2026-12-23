import { useEffect, useRef, useState } from 'react';
import type { Lang, Layout, Run } from '../engine/types';
import { deviceState, eventStatus, hasClosure, hasEventResponse, manualClosed, paramsOf, PHASE_LABEL } from '../engine/devices';
import { stateLabel } from '../engine/engine';
import { envMoving } from '../engine/physics';
import { localAir } from '../engine/atmosphere';

/**
 * Tilanteet: free-play situations. Today it holds the Vastavirtaustesti (synthetic reverse-flow test). It is not
 * shown for a shelter with no equipment that reacts to it. `hidden` withholds states while the shelter is dark.
 */
export function Situations({ layout, run, lang, hidden, onStart }: { layout: Layout; run: Run; lang: Lang; hidden: boolean; onStart: () => void }) {
  const T = (fi: string, en: string) => (lang === 'fi' ? fi : en);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const devices = layout.controls.filter((c) => hasEventResponse(c.kind));
  if (!devices.length) return null;
  const st = eventStatus(layout.controls, run.simMs, run.reverseAt, envMoving(layout, run));
  const busy = st.phase === 'active' || st.phase === 'recovery';
  const status = st.phase === 'active' ? T(`Vastavirtaus käynnissä, ${st.left} s`, `Reverse flow running, ${st.left} s`)
    : st.phase === 'recovery' ? T(`Palautuminen${st.left ? `, ${st.left} s` : ''}`, `Recovering${st.left ? `, ${st.left} s` : ''}`)
      : st.phase === 'done' ? T('Palautunut', 'Recovered') : '';
  return (
    <span className="situations" ref={ref}>
      <button data-testid="situations-btn" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(!open)}>{T('Tilanteet', 'Situations')} ▾</button>
      {status && <span className="pnote" role="status" data-testid="event-status" data-phase={st.phase}>{status}</span>}
      {open && (
        <div className="menu sitmenu" data-ui="1" data-testid="situations-menu">
          <b>{T('Vastavirtaustesti', 'Reverse-flow test')}</b>
          <p>{T('Synteettinen vastavirtaus ulkoa päin. Pelin testitilanne, ei todellinen ilmiö.', 'A synthetic reverse flow from outside. A game test, not a real phenomenon.')}</p>
          <ul data-testid="event-devices">
            {devices.map((c) => {
              let text = '';
              if (!hidden) {
                if (c.kind === 'wallvent') text = stateLabel(c, run.states[c.id])[lang];
                else {
                  const d = deviceState(c, localAir(layout, run, c.id).p, run.simMs, run.reverseAt, manualClosed(c, run.states));
                  text = PHASE_LABEL[d.phase][lang];
                  if (d.manual) text = stateLabel(c, 'closed')[lang];
                  else if (hasClosure(c.kind) && d.phase !== 'open' && paramsOf(c).recovery === 'manual') text += T(' (ei palaudu itsestään)', ' (does not recover by itself)');
                }
              }
              return <li key={c.id} data-cid={c.id}>{c.id} {c.name[lang]}{text && <>: <b>{text}</b></>}</li>;
            })}
          </ul>
          {status && <p data-testid="event-status-menu">{status}</p>}
          <button className="primary" data-testid="event-btn" disabled={busy} onClick={onStart}>{T('Käynnistä vastavirtaustesti', 'Start the reverse-flow test')}</button>
        </div>
      )}
    </span>
  );
}
