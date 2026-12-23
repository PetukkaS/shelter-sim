import { useEffect, useState } from 'react';
import type { Control, Lang, Layout, Run } from '../engine/types';
import { stateLabel } from '../engine/engine';
import { tipFor } from '../engine/equipment';

interface Props {
  layout: Layout; run: Run; lang: Lang; hover: string | null; pinned: string | null;
  cam: { cx: number; cy: number; z: number }; size: { w: number; h: number };
  onPin: (id: string | null) => void;
}
const HOVER_DELAY_MS = 400;
/** An unpinned panel stays this long after the pointer leaves the object, so that the pointer can reach its buttons. */
const LEAVE_GRACE_MS = 500;

/** Equipment information. Hover shows it after a short delay, a pin keeps it while the pointer moves. Docked to the edge
 *  away from the object so it never covers it. Pointer events pass through everywhere except its own buttons. */
export function InfoPanel({ layout, run, lang, hover, pinned, cam, size, onPin }: Props) {
  const [ready, setReady] = useState<string | null>(null);
  const [onButtons, setOnButtons] = useState(false);
  useEffect(() => {
    if (!hover && onButtons) return;
    const t = window.setTimeout(() => setReady(hover), hover ? HOVER_DELAY_MS : LEAVE_GRACE_MS);
    return () => window.clearTimeout(t);
  }, [hover, onButtons]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setReady(null); setOnButtons(false); } };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  // closing a pinned panel closes it at once
  const close = () => { setReady(null); setOnButtons(false); onPin(null); };
  const id = pinned ?? ready;
  const c: Control | undefined = id ? layout.controls.find((x) => x.id === id) : undefined;
  if (!c) return null;
  const tip = tipFor(c, stateLabel(c, run.states[c.id] ?? c.initial));
  const sy = (c.y - cam.cy) * cam.z + size.h / 2, sx = (c.x - cam.cx) * cam.z + size.w / 2;
  const narrow = size.w < 600;
  const dock = `${sy > size.h / 2 ? 'top' : 'bottom'}${narrow ? '' : sx > size.w / 2 ? ' left' : ' right'}`;
  const T = (fi: string, en: string) => (lang === 'fi' ? fi : en);
  return (
    <aside className={`infopanel ${dock}`} data-ui="1" data-testid="info-panel" data-for={c.id} data-pinned={pinned === c.id ? '1' : undefined} style={{ pointerEvents: pinned ? 'auto' : 'none' }}
      aria-label={T('Laitteen tiedot', 'Equipment information')}>
      <div className="ip-head">
        <b><span className="rid">{c.id}</span> {tip.title[lang]}</b>
        <span className="ip-btns" style={{ pointerEvents: 'auto' }} onPointerEnter={() => setOnButtons(true)} onPointerLeave={() => setOnButtons(false)}>
          <button data-testid="info-pin" aria-pressed={pinned === c.id} onClick={() => { if (pinned === c.id) onPin(null); else { setReady(c.id); onPin(c.id); } }}>{pinned === c.id ? T('Irrota', 'Unpin') : T('Kiinnitä', 'Pin')}</button>
          {pinned === c.id && <button data-testid="info-close" aria-label={T('Sulje', 'Close')} onClick={close}>✕</button>}
        </span>
      </div>
      {tip.lines.map((l, i) => <p key={i}>{l[lang]}</p>)}
    </aside>
  );
}
