import { useEffect, useRef, useState } from 'react';
import type { Lang, Layout } from '../engine/types';
import { fillText } from '../engine/guide';
import type { GuideApi } from './useGuide';

/**
 * Compact guide panel: one short instruction, progress, a hint, previous, skip and exit. It is not modal and holds no
 * focus: the player can use every other control while it is open. Targets are highlighted by `data-guide` classes.
 */
export function GuidePanel({ g, layout, lang, onHeight }: { g: GuideApi; layout: Layout; lang: Lang; onHeight: (h: number) => void }) {
  const T = (fi: string, en: string) => (lang === 'fi' ? fi : en);
  const [hint, setHint] = useState(false);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { setHint(false); }, [g.step.id, g.finished]);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => onHeight(el.offsetHeight));
    ro.observe(el); onHeight(el.offsetHeight);
    return () => { ro.disconnect(); onHeight(0); };
  }, [onHeight]);
  // Highlight interface targets of the step with a class; objects are highlighted by the scene.
  useEffect(() => {
    const mark = () => {
      document.querySelectorAll('.guide-target').forEach((e) => e.classList.remove('guide-target'));
      if (g.finished) return;
      for (const u of g.ui) document.querySelectorAll(`[data-guide~="${u}"]`).forEach((e) => e.classList.add('guide-target'));
    };
    mark();
    const mo = new MutationObserver(mark);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { mo.disconnect(); document.querySelectorAll('.guide-target').forEach((e) => e.classList.remove('guide-target')); };
  }, [g.ui.join(','), g.finished, g.step.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const txt = fillText(layout, g.step.text)[lang];
  const last = g.index === g.total - 1;
  return (
    <section ref={ref} className="guidepanel" data-ui="1" data-testid="guide" data-step={g.step.id} data-done={g.done ? '1' : undefined} aria-label={T('Opastus', 'Guide')}>
      {g.finished ? (
        <div className="gp-body">
          <b className="gp-title" data-testid="guide-finished">{T('Opastus valmis', 'Guide complete')}</b>
          <p>{T('Voit jatkaa vapaasti, aloittaa opastuksen alusta tai palata edelliseen peliin.', 'You can carry on freely, replay the guide, or return to your previous game.')}</p>
          <div className="gp-btns">
            <button onClick={g.restart} data-testid="guide-restart">{T('Aloita alusta', 'Start over')}</button>
            <button className="primary" onClick={g.exit} data-testid="guide-exit">{T('Poistu', 'Exit')}</button>
          </div>
        </div>
      ) : (
        <div className="gp-body">
          <div className="gp-head">
            <span className="gp-stage" data-testid="guide-stage">{g.index + 1}/{g.total}</span>
            <b className="gp-title">{g.step.title[lang]}</b>
            <span className="gp-bar" role="progressbar" aria-valuemin={0} aria-valuemax={g.total} aria-valuenow={g.index + (g.done ? 1 : 0)} aria-label={T('Opastuksen eteneminen', 'Guide progress')}>
              {Array.from({ length: g.total }, (_, i) => <i key={i} className={i < g.index ? 'd' : i === g.index ? 'c' : ''} />)}
            </span>
          </div>
          <p className="gp-text" data-testid="guide-text">{txt}</p>
          {g.step.compare && (
            <div className="gp-cmp" role="group" aria-label={T('Vertailu', 'Comparison')}>
              <button data-testid="guide-same" onClick={() => g.answer('same')}>{T('Sama tila', 'Same state')}</button>
              <button data-testid="guide-differs" onClick={() => { g.answer('differs'); }}>{T('Eri tila', 'Different state')}</button>
              {g.facts.some((f) => f.k === 'answer') && !g.done && <small role="status" data-testid="guide-retry">{T('Tarkista nykyinen tila kohteen tiedoista ja vertaa uudelleen.', 'Check the current state in the object information and compare again.')}</small>}
            </div>
          )}
          {hint && <p className="gp-hint" data-testid="guide-hint">{g.step.hint[lang]}</p>}
          {g.done && <p className="gp-ok" role="status" data-testid="guide-ok">✓ {T('Valmis', 'Done')}</p>}
          <div className="gp-btns">
            <button onClick={g.back} disabled={g.index === 0} data-testid="guide-back">{T('Edellinen', 'Previous')}</button>
            <button onClick={() => setHint(!hint)} aria-pressed={hint} data-testid="guide-hintbtn">{T('Vihje', 'Hint')}</button>
            <button onClick={g.restore} data-testid="guide-restore" title={T('Palauta tämän vaiheen alkutila', 'Restore the start of this step')}>{T('Palauta vaihe', 'Reset step')}</button>
            <button onClick={g.skip} data-testid="guide-skip">{last ? T('Ohita ja lopeta', 'Skip and finish') : T('Ohita', 'Skip')}</button>
            <button className="primary" onClick={g.next} disabled={!g.done} data-testid="guide-next">{last ? T('Valmis', 'Finish') : T('Seuraava', 'Next')}</button>
            <button onClick={g.exit} data-testid="guide-exit">{T('Poistu', 'Exit')}</button>
          </div>
        </div>
      )}
    </section>
  );
}
