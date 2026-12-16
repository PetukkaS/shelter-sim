import { useState } from 'react';
import type { Lang, Layout, Run } from '../engine/types';
import { challengeOf, modeMatches, transitionOf } from '../engine/engine';
import type { Transition } from '../engine/engine';
import { lt, tr } from '../i18n';
import type { UiKey } from '../i18n';

const TKEY: Record<Transition, UiKey> = { none: 'tNone', configuring: 'tConfiguring', settling: 'tSettling', ready: 'tReady', active: 'tActive', broken: 'tBroken' };

interface Props {
  layout: Layout; lang: Lang; run: Run; mode: 'free' | 'challenge'; refCol: string | null;
  onRequest: (m: string | null) => void; onActivate: () => void; onRetry: () => void; onNext: () => void; onShuffle: () => void; onReset: () => void;
  index: number; total: number; seed: number;
}

export function Hud(p: Props) {
  const { layout, lang, run } = p;
  const [detail, setDetail] = useState(false);
  const ch = challengeOf(layout, run);
  const active = layout.modes.find((m) => m.id === run.activeMode);
  const tr0 = transitionOf(layout, run);
  const meter = ch?.meter;
  const val = meter ? run.meters[meter.id] ?? 0 : 0;
  const fails = run.failures;
  const nm = (id: string | null) => layout.modes.find((m) => m.id === id)?.name[lang] ?? tr(lang, 'none');

  return (
    <section className="hud" data-ui="1" aria-label={tr(lang, p.mode === 'challenge' ? 'challenge' : 'free')}>
      {fails && fails.length > 0 && (
        <div className="fail" role="alert">
          <b>{tr(lang, 'why')}</b>
          {fails.map((f, i) => <p key={i}>{f.text[lang]}</p>)}
          <button className="link" onClick={() => setDetail(!detail)} aria-expanded={detail}>{tr(lang, 'details')} {detail ? '▴' : '▾'}</button>
          {detail && <ul>{fails.flatMap((f, i) => f.detail.map((d, j) => <li key={`${i}-${j}`}>{d[lang]}</li>))}</ul>}
        </div>
      )}
      {run.status === 'won' && <div className="win" role="status">✓ {tr(lang, 'solved')}: {lt(lang, ch?.title)} · {run.moves} {tr(lang, 'moves')}</div>}
      <div className="hud-row">
        {p.mode === 'challenge' && ch && (
          <div className="ctitle">
            <span className="k">{p.index + 1}/{p.total}</span>
            <strong>{lt(lang, ch.title)}</strong>
          </div>
        )}
        <div className="trio" aria-live="polite">
          <div className="cell"><span className="k">{tr(lang, 'activeMode')}</span><b className={active ? 'on' : ''}>{active ? active.name[lang] : tr(lang, 'none')}</b></div>
          <div className="cell">
            <span className="k">{tr(lang, 'requestedMode')}</span>
            <span className="chips" role="group" aria-label={tr(lang, 'requestedMode')}>
              {layout.modes.map((m) => (
                <button key={m.id} className={`chip ${run.requestedMode === m.id ? 'sel' : ''}`} aria-pressed={run.requestedMode === m.id}
                  onClick={() => p.onRequest(run.requestedMode === m.id ? null : m.id)}>{m.name[lang]}</button>
              ))}
            </span>
          </div>
          <div className="cell"><span className="k">{tr(lang, 'transition')}</span><b data-t={tr0}>{tr(lang, TKEY[tr0])}</b></div>
        </div>
        {meter && (
          <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={meter.max} aria-valuenow={Math.floor(val)} aria-label={meter.label[lang]}>
            <span className="k">{meter.label[lang]} {Math.floor(val)}/{meter.max}</span>
            <div className="bar">
              <i style={{ width: `${(val / meter.max) * 100}%` }} className={val >= meter.threshold ? 'hi' : ''} />
              <u style={{ left: `${(meter.threshold / meter.max) * 100}%`, width: `${100 - (meter.threshold / meter.max) * 100}%` }} title={`${tr(lang, 'threshold')} ${meter.threshold}`} />
            </div>
            <span className="k">{tr(lang, 'threshold')} {meter.threshold}</span>
          </div>
        )}
        {ch?.milestones?.map((m) => (
          <div key={m.id} className={`ms ${run.latched[m.id] ? 'done' : ''}`}>
            <span className="box">{run.latched[m.id] ? '✓' : ''}</span> {tr(lang, 'milestone')}: {m.label[lang]}
          </div>
        ))}
        <div className="btns">
          <button className="primary" onClick={p.onActivate} disabled={!run.requestedMode}>{tr(lang, 'activate')}</button>
          {p.mode === 'challenge' ? (
            <>
              <button onClick={p.onRetry}>{tr(lang, 'retry')}</button>
              <button onClick={p.onNext} className={run.status === 'won' ? 'primary' : ''}>{tr(lang, 'next')}</button>
              <button onClick={p.onShuffle} title={`#${p.seed}`}>{tr(lang, 'shuffle')}</button>
            </>
          ) : <button onClick={p.onReset}>{tr(lang, 'reset')}</button>}
        </div>
      </div>
      {p.mode === 'free' && p.refCol && (
        <div className="hint">{tr(lang, 'reference')}: <b>{nm(p.refCol)}</b> {modeMatches(layout, run, p.refCol) ? '✓' : ''}</div>
      )}
    </section>
  );
}
