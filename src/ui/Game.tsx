import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Lang, Layout, Run } from '../engine/types';
import { activate, cycleState, requestMode, restartRun, setState, shuffleChallenges, startRun, tick } from '../engine/engine';
import { Scene } from '../render/Scene';
import { useCamera } from '../render/useCamera';
import { loadSave, writeSave } from '../storage';
import { LineCard, LocatorMap } from './LineCard';
import { Hud } from './Hud';
import { tr } from '../i18n';

interface Props {
  layout: Layout; lang: Lang; persist: boolean; paused: boolean; mode: 'free' | 'challenge';
  onModeChange: (m: 'free' | 'challenge') => void; banner?: React.ReactNode;
}

declare global { interface Window { __suojasim?: { advance: (ms: number) => void; run: () => Run; manual: boolean } } }

export function Game({ layout, lang, persist, paused, mode, onModeChange, banner }: Props) {
  const saved = useMemo(() => (persist ? loadSave(layout) : null), [layout, persist]);
  const [free, setFree] = useState<Run>(() => saved?.free ?? startRun(layout));
  const baseOrder = useMemo(() => layout.challenges.map((c) => c.id), [layout]);
  const [order, setOrder] = useState<string[]>(saved?.order.length ? saved.order : baseOrder);
  const [idx, setIdx] = useState(saved?.idx ?? 0);
  const [seed, setSeed] = useState(1);
  const [ch, setCh] = useState<Run | null>(() => saved?.ch ?? null);
  const [refCol, setRefCol] = useState<string | null>(saved?.refCol ?? null);
  const [cardOpen, setCardOpen] = useState(() => typeof window === 'undefined' || window.innerWidth > 820);
  const [overview, setOverview] = useState(!!layout.overview);
  const [hover, setHover] = useState<string | null>(null);
  const [openSel, setOpenSel] = useState<string | null>(null);
  const reduced = useMemo(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const manual = useMemo(() => new URLSearchParams(location.search).has('manualClock'), []);

  const cam = useCamera({ world: layout.world, edgePan: !paused && !openSel, paused, reduced });

  useEffect(() => { if (saved?.mode && saved.mode !== mode) onModeChange(saved.mode); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Challenge run exists whenever challenge mode is open.
  useEffect(() => {
    if (mode === 'challenge' && !ch && order.length) setCh(startRun(layout, order[Math.min(idx, order.length - 1)]));
  }, [mode, ch, order, idx, layout]);

  const run: Run = mode === 'challenge' && ch ? ch : free;
  const update = useCallback((fn: (r: Run) => Run) => {
    if (mode === 'challenge') setCh((r) => (r ? fn(r) : r)); else setFree((r) => fn(r));
  }, [mode]);

  // Fixed-step clock; paused when the tab is hidden. Tests can inject time with ?manualClock.
  const hasMeter = mode === 'challenge' && !!ch && !!layout.challenges.find((c) => c.id === ch.challengeId)?.meter;
  useEffect(() => {
    if (!hasMeter || manual) return;
    let raf = 0; let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(250, t - last); last = t;
      if (!document.hidden) setCh((r) => (r ? tick(layout, r, dt) : r));
      raf = requestAnimationFrame(loop);
    };
    const vis = () => { last = performance.now(); };
    document.addEventListener('visibilitychange', vis);
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vis); };
  }, [hasMeter, layout, manual]);

  const runRef = useRef(run); runRef.current = run;
  useEffect(() => {
    window.__suojasim = { manual, run: () => runRef.current, advance: (ms: number) => setCh((r) => (r ? tick(layout, r, ms) : r)) };
    return () => { delete window.__suojasim; };
  }, [layout, manual]);

  // Local save, independent per layout.
  useEffect(() => {
    if (!persist) return;
    const t = window.setTimeout(() => writeSave(layout.id, { mode, free, ch, order, idx, refCol }), 250);
    return () => window.clearTimeout(t);
  }, [persist, layout.id, mode, free, ch, order, idx, refCol]);

  const startAt = (i: number, ord = order) => { setIdx(i); setCh(startRun(layout, ord[i])); setOpenSel(null); };
  const onToggle = (cid: string) => update((r) => cycleState(layout, r, cid));
  const onPick = (cid: string, sid: string) => update((r) => setState(layout, r, cid, sid));
  const focusOn = (id: string | null, x: number, y: number) => { cam.centerOn(x, y, id ? 1.6 : undefined); if (id) setHover(id); };

  const highlight = useMemo(() => new Set<string>(), []);
  const total = order.length;

  return (
    <div className="workspace">
      <div className="main">
      <div className="stage" ref={cam.setEl} tabIndex={-1} data-testid="stage">
        <Scene layout={layout} run={run} lang={lang} cam={cam.cam} size={cam.size} fitZ={cam.fitZ}
          hover={hover} setHover={setHover} onControl={onToggle} onPick={onPick}
          open={openSel} setOpen={setOpenSel} dragged={cam.dragged} highlight={highlight} />
        {banner}
        <div className="zoombox" data-ui="1">
          <button onClick={() => cam.zoomAt(cam.size.w / 2, cam.size.h / 2, 1.3)} aria-label={tr(lang, 'zoomIn')} title={tr(lang, 'zoomIn')}>+</button>
          <button onClick={() => cam.zoomAt(cam.size.w / 2, cam.size.h / 2, 1 / 1.3)} aria-label={tr(lang, 'zoomOut')} title={tr(lang, 'zoomOut')}>−</button>
          <button onClick={cam.fit} aria-label={tr(lang, 'fit')} title={`${tr(lang, 'fit')} (0)`}>⌂</button>
          {layout.overview && <button className={overview ? 'on' : ''} onClick={() => setOverview(!overview)} aria-pressed={overview} title={tr(lang, 'overview')}>▦</button>}
          {!cardOpen && <button onClick={() => setCardOpen(true)} aria-label={tr(lang, 'expand')} title={tr(lang, 'expand')}>☰</button>}
        </div>
        {layout.overview && overview && (
          <div className="overview" data-ui="1">
            <LocatorMap layout={layout} lang={lang} run={run} refCol={refCol} hover={hover} setHover={setHover} cam={cam.cam} size={cam.size} onPick={focusOn} />
          </div>
        )}
      </div>
        <Hud layout={layout} lang={lang} run={run} mode={mode} refCol={refCol}
          onRequest={(m) => update((r) => requestMode(r, m))}
          onActivate={() => update((r) => activate(layout, r).run)}
          onRetry={() => { setCh(restartRun(layout, run)); setOpenSel(null); }}
          onNext={() => startAt((idx + 1) % Math.max(1, total))}
          onShuffle={() => { const s = seed + 1; setSeed(s); const o = shuffleChallenges(layout, s * 7919); setOrder(o); startAt(0, o); }}
          onReset={() => { setFree(startRun(layout)); setOpenSel(null); }}
          index={idx} total={total} seed={seed} />
      </div>
      <LineCard layout={layout} lang={lang} run={run} refCol={refCol} setRefCol={setRefCol} hover={hover} setHover={setHover}
        open={cardOpen} setOpen={setCardOpen} cam={cam.cam} size={cam.size} onPick={focusOn} />
    </div>
  );
}

