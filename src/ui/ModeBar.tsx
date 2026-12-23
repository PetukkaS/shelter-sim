import { useState } from 'react';
import type { ReactNode } from 'react';
import type { Lang, Layout, Run } from '../engine/types';
import { challengeOf, transitionOf } from '../engine/engine';
import type { Transition } from '../engine/engine';
import { lt, tr } from '../i18n';
import type { UiKey } from '../i18n';

const TKEY: Record<Transition, UiKey> = { none: 'tNone', requested: 'tRequested', active: 'tActive', broken: 'tBroken' };

interface Props {
  layout: Layout; lang: Lang; run: Run; mode: 'free' | 'challenge';
  onRequest: (m: string | null) => void; onActivate: () => void; onRetry: () => void; onNext: () => void; onShuffle: () => void; onReset: () => void;
  index: number; total: number; seed: number; solvedBefore: boolean;
  /** Simulation and lighting controls (pause, blackout, flashlight ...). */
  sim?: ReactNode;
}

/**
 * Operating mode controls, directly under the main navigation. They show the requested mode, the actual mode and the
 * request state only. Nothing here says whether the equipment configuration is right.
 */
export function ModeBar(p: Props) {
  const { layout, lang, run } = p;
  const [detail, setDetail] = useState(false);
  const ch = challengeOf(layout, run);
  const active = layout.modes.find((m) => m.id === run.activeMode);
  const t = transitionOf(layout, run);
  const fails = run.failures;
  return (
    <section className="modebar" data-ui="1" data-guide="modebar" data-testid="modebar" aria-label={tr(lang, p.mode === 'challenge' ? 'challenge' : 'free')}>
      <div className="mb-row">
        {p.mode === 'challenge' && ch && (
          <div className="mb-cell mb-title">
            <span className="k">{p.index + 1}/{p.total}{p.solvedBefore ? ` · ${tr(lang, 'completed')}` : ''}</span>
            <strong>{lt(lang, ch.title)}</strong>
          </div>
        )}
        <div className="mb-cell" aria-live="polite">
          <span className="k">{tr(lang, 'activeMode')}</span>
          <b className={`mb-val ${active ? 'on' : ''}`} data-testid="active-mode">{active ? active.name[lang] : tr(lang, 'none')}</b>
        </div>
        <div className="mb-cell mb-req">
          <span className="k">{tr(lang, 'requestedMode')}</span>
          <span className="chips" role="group" aria-label={tr(lang, 'requestedMode')}>
            {layout.modes.map((m) => (
              <button key={m.id} className={`chip ${run.requestedMode === m.id ? 'sel' : ''}`} data-mode={m.id} data-guide={`mode-${m.id}`} aria-pressed={run.requestedMode === m.id}
                onClick={() => p.onRequest(run.requestedMode === m.id ? null : m.id)}>{m.name[lang]}</button>
            ))}
          </span>
        </div>
        <div className="mb-cell" aria-live="polite"><span className="k">{tr(lang, 'transition')}</span><b className="mb-val" data-t={t} data-testid="transition">{tr(lang, TKEY[t])}</b></div>
        <div className="mb-cell mb-btns">
          <button className="primary" data-testid="activate" data-guide="activate" onClick={p.onActivate} disabled={!run.requestedMode}>{tr(lang, 'activate')}</button>
          {p.mode === 'challenge' ? (
            <>
              <button onClick={p.onRetry}>{tr(lang, 'retry')}</button>
              <button onClick={p.onNext} className={run.status === 'won' ? 'primary' : ''}>{tr(lang, 'next')}</button>
              <button onClick={p.onShuffle} title={`#${p.seed}`}>{tr(lang, 'shuffle')}</button>
            </>
          ) : <button onClick={p.onReset}>{tr(lang, 'reset')}</button>}
        </div>
      </div>
      {p.sim && <div className="mb-row mb-sim" data-testid="simbar"><span className="k">{tr(lang, 'simulation')}</span>{p.sim}</div>}
      {fails && fails.length > 0 && (
        <div className="fail" role="alert" data-testid="fail">
          <b>{tr(lang, 'why')}</b>
          {fails.map((f, i) => <span key={i}> {f.text[lang]}</span>)}
          {fails.some((f) => f.detail.length) && <button className="link" onClick={() => setDetail(!detail)} aria-expanded={detail}>{tr(lang, 'details')}</button>}
          {detail && <ul>{fails.flatMap((f, i) => f.detail.map((d, j) => <li key={`${i}-${j}`}>{d[lang]}</li>))}</ul>}
        </div>
      )}
      {run.status === 'won' && <div className="win" role="status" data-testid="win">✓ {tr(lang, 'solved')}: {lt(lang, ch?.title)} · {run.moves} {tr(lang, 'moves')}</div>}
      {ch?.milestones?.map((m) => (
        <span key={m.id} className={`ms ${run.latched[m.id] ? 'done' : ''}`}><span className="box">{run.latched[m.id] ? '✓' : ''}</span> {tr(lang, 'milestone')}: {m.label[lang]}</span>
      ))}
    </section>
  );
}
