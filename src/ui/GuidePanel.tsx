import { useEffect, useRef } from 'react';
import type { Lang, Layout } from '../engine/types';
import { GUIDE_STEPS, STEP_TEXT, STEP_TITLE } from '../engine/guide';
import { ctl, stateLabel } from '../engine/engine';
import type { GuideApi } from './useGuide';

/** Compact, non-modal guide panel. Interface targets are highlighted by `data-guide` values; objects by the scene. */
export function GuidePanel({ g, layout, lang, onHeight, onFocus }: { g: GuideApi; layout: Layout; lang: Lang; onHeight: (h: number) => void; onFocus: (id: string) => void }) {
  const T = (fi: string, en: string) => (lang === 'fi' ? fi : en);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => onHeight(el.offsetHeight));
    ro.observe(el); onHeight(el.offsetHeight);
    return () => { ro.disconnect(); onHeight(0); };
  }, [onHeight]);
  const uiKey = g.ui.join(',');
  useEffect(() => {
    const mark = () => {
      document.querySelectorAll('.guide-target').forEach((e) => e.classList.remove('guide-target'));
      for (const u of uiKey ? uiKey.split(',') : []) document.querySelectorAll(`[data-guide~="${u}"]`).forEach((e) => e.classList.add('guide-target'));
    };
    mark();
    const mo = new MutationObserver(mark);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { mo.disconnect(); document.querySelectorAll('.guide-target').forEach((e) => e.classList.remove('guide-target')); };
  }, [uiKey]);

  const describe = (id: string, req: string) => { const c = ctl(layout, id); return c ? `${id} ${c.name[lang]} → ${stateLabel(c, req)[lang]}` : id; };
  const n = g.step === 'done' ? GUIDE_STEPS.length : GUIDE_STEPS.indexOf(g.step) + 1;
  const setting = g.step === 'set' || g.step === 'return-set';
  return (
    <section ref={ref} className="guidepanel" data-ui="1" data-testid="guide" data-step={g.step} aria-label={T('Opastus', 'Guide')}>
      <div className="gp-body">
        <div className="gp-head">
          <span className="gp-stage" data-testid="guide-stage">{n}/{GUIDE_STEPS.length}</span>
          <b className="gp-title">{STEP_TITLE[g.step][lang]}</b>
          <span className="gp-bar" role="progressbar" aria-valuemin={0} aria-valuemax={GUIDE_STEPS.length} aria-valuenow={g.step === 'done' ? n : n - 1} aria-label={T('Opastuksen eteneminen', 'Guide progress')}>
            {GUIDE_STEPS.map((s, i) => <i key={s} className={i < n - 1 || g.step === 'done' ? 'd' : i === n - 1 ? 'c' : ''} />)}
          </span>
        </div>
        <p className="gp-text" role="status" data-testid="guide-text">{STEP_TEXT[g.step][lang]}</p>
        {g.step === 'set' && (
          <ul className="gp-list" data-testid="guide-outstanding">
            {g.left.map((m) => <li key={m.c} data-cid={m.c}><button aria-pressed={g.shown?.c === m.c} onClick={() => { g.focus(m.c); onFocus(m.c); }}>{describe(m.c, m.required)}</button></li>)}
          </ul>
        )}
        {g.step === 'return-set' && (
          <p className="gp-hint" data-testid="guide-left">{T(`Jäljellä: ${g.left.length}`, `Remaining: ${g.left.length}`)}{g.shown && <> · <b data-testid="guide-shown">{describe(g.shown.c, g.shown.required)}</b></>}</p>
        )}
        <div className="gp-btns">
          {setting && <button data-testid="guide-next-device" onClick={() => { const m = g.showNext(); if (m) onFocus(m.c); }}>{T('Näytä seuraava laite', 'Show the next device')}</button>}
          <button data-testid="guide-restart" onClick={g.restart}>{T('Aloita alusta', 'Start over')}</button>
          <button data-testid="guide-exit" className={g.step === 'done' ? 'primary' : ''} onClick={g.exit}>{T('Poistu', 'Exit')}</button>
        </div>
      </div>
    </section>
  );
}
