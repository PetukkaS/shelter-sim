import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Lang, Layout, Run } from '../engine/types';
import { STEP_MS, activate, cycleState, powerState, requestMode, restartRun, setOutage, setState, shuffleChallenges, startRun, tick, timeMoving } from '../engine/engine';
import { Scene } from '../render/Scene';
import { useCamera } from '../render/useCamera';
import { contentBounds } from '../render/bounds';
import { listUser, loadDark, loadSave, loadView, saveDark, saveView, writeSave } from '../storage';
import type { DarkPref, SaveBlob, ViewPref } from '../storage';
import { Inspector } from './Inspector';
import { Legend } from './Legend';
import { LineCard, LocatorMap } from './LineCard';
import { LineCards } from './Lines';
import { Hud } from './Hud';
import { tr } from '../i18n';

interface Props {
  layout: Layout; lang: Lang; persist: boolean; paused: boolean; mode: 'free' | 'challenge';
  onModeChange: (m: 'free' | 'challenge') => void; banner?: React.ReactNode;
  /** Called with a message when a save fails, and with null when a later save succeeds. */
  onStorageError?: (message: string | null) => void;
}

declare global { interface Window { __suojasim?: { advance: (ms: number) => void; run: () => Run; manual: boolean; flush: () => void; renders: () => number } } }

/** Upper bound on how stale the stored copy may be while the game is running. */
export const SAVE_INTERVAL_MS = 250;

export function Game({ layout, lang, persist, paused, mode, onModeChange, banner, onStorageError }: Props) {
  const saved = useMemo(() => (persist ? loadSave(layout) : null), [layout, persist]);
  const hasCh = layout.challenges.length > 0;
  const effMode: 'free' | 'challenge' = hasCh ? mode : 'free';
  const [free, setFree] = useState<Run>(() => saved?.blob.free ?? startRun(layout));
  const baseOrder = useMemo(() => layout.challenges.map((c) => c.id), [layout]);
  const [order, setOrder] = useState<string[]>(saved?.blob.order.length ? saved.blob.order : baseOrder);
  const [idx, setIdx] = useState(saved?.blob.idx ?? 0);
  const [seed, setSeed] = useState(1);
  const [ch, setCh] = useState<Run | null>(() => saved?.blob.ch ?? null);
  const [refCol, setRefCol] = useState<string | null>(saved?.blob.refCol ?? null);
  const [cardOpen, setCardOpen] = useState(() => typeof window === 'undefined' || window.innerWidth > 820);
  const [overview, setOverview] = useState(!!layout.overview);
  const [hover, setHover] = useState<string | null>(null);
  const [openSel, setOpenSel] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setViewState] = useState<ViewPref>(() => loadView());
  const [legend, setLegend] = useState(false);
  const [dark, setDarkState] = useState<DarkPref>(() => loadDark());
  const setDark = (d: DarkPref) => { setDarkState(d); saveDark(d); };
  const [lineId, setLineId] = useState<string | null>(layout.lines?.[0]?.id ?? null);
  const [sheetH, setSheetH] = useState<number | null>(null);
  const setView = (v: ViewPref) => { setViewState(v); saveView(v); };
  const reduced = useMemo(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const manual = useMemo(() => new URLSearchParams(location.search).has('manualClock'), []);
  const renders = useRef(0); renders.current++;

  const bounds = useMemo(() => contentBounds(layout), [layout]);
  const cam = useCamera({ world: layout.world, view: bounds, edgePan: !paused && !openSel, paused, reduced });

  // Restore the saved tab, but never a challenge tab for a layout without challenges.
  useEffect(() => { if (saved?.blob.mode && saved.blob.mode !== mode) onModeChange(saved.blob.mode); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!hasCh && mode === 'challenge') onModeChange('free'); }, [hasCh, mode, onModeChange]);

  // Challenge run exists whenever challenge mode is open.
  useEffect(() => {
    if (effMode === 'challenge' && !ch && order.length) setCh(startRun(layout, order[Math.min(idx, order.length - 1)]));
  }, [effMode, ch, order, idx, layout]);

  const run: Run = effMode === 'challenge' && ch ? ch : free;
  const power = powerState(layout, run);
  const hasPower = !!layout.lights?.length;
  const update = useCallback((fn: (r: Run) => Run) => {
    if (effMode === 'challenge') setCh((r) => (r ? fn(r) : r)); else setFree((r) => fn(r));
  }, [effMode]);

  // Fixed-step clock. Idle frames cost nothing: no state update unless the meter would actually move.
  const chRef = useRef(ch); chRef.current = ch;
  const hasMeter = effMode === 'challenge' && !!ch && !!layout.challenges.find((c) => c.id === ch.challengeId && (c.meter || c.blackoutAt !== undefined));
  const [clockPaused, setClockPaused] = useState(false);
  const pausedRef = useRef(false); pausedRef.current = clockPaused;
  useEffect(() => {
    if (!hasMeter || manual) return;
    let raf = 0; let last = performance.now(); let pend = 0;
    const loop = (t: number) => {
      const dt = Math.min(250, t - last); last = t;
      if (!document.hidden && !pausedRef.current) {
        pend += dt;
        if (pend >= STEP_MS) {
          const n = pend - (pend % STEP_MS); pend -= n;
          const cur = chRef.current;
          if (cur && timeMoving(layout, cur)) setCh((r) => (r ? tick(layout, r, n) : r));
        }
      }
      raf = requestAnimationFrame(loop);
    };
    const vis = () => { last = performance.now(); };
    document.addEventListener('visibilitychange', vis);
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vis); };
  }, [hasMeter, layout, manual]);

  /* ---------------------------------------------------------------- persistence
   * Writes are scheduled once and never cancelled by later updates (the old debounce was starved by the
   * animation clock). The latest state is read at write time, and flushed on pagehide, hiding and unmount. */
  const latest = useRef<SaveBlob>({ mode: effMode, free, ch, order, idx, refCol });
  latest.current = { mode: effMode, free, ch, order, idx, refCol };
  const layoutRef = useRef(layout); layoutRef.current = layout;
  const persistRef = useRef(persist); persistRef.current = persist;
  const errRef = useRef(onStorageError); errRef.current = onStorageError;
  const dirty = useRef(false);
  const timer = useRef(0);
  const flush = useCallback(() => {
    window.clearTimeout(timer.current); timer.current = 0;
    if (!persistRef.current || !dirty.current) return;
    const l = layoutRef.current;
    if (!l.bundled && !listUser().some((u) => u.id === l.id)) { dirty.current = false; return; } // deleted layouts must not be resurrected
    const r = writeSave(layoutRef.current, latest.current);
    if (r.ok) { dirty.current = false; errRef.current?.(null); } else errRef.current?.(r.error);
  }, []);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!persist) return;
    dirty.current = true;
    if (!timer.current) timer.current = window.setTimeout(flush, SAVE_INTERVAL_MS);
  }, [persist, effMode, free, ch, order, idx, refCol, flush]);
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', hide);
    return () => { window.removeEventListener('pagehide', flush); window.removeEventListener('beforeunload', flush); document.removeEventListener('visibilitychange', hide); flush(); };
  }, [flush]);

  const runRef = useRef(run); runRef.current = run;
  useEffect(() => {
    window.__suojasim = { manual, run: () => runRef.current, advance: (ms: number) => setCh((r) => (r ? tick(layout, r, ms) : r)), flush, renders: () => renders.current };
    return () => { delete window.__suojasim; };
  }, [layout, manual, flush]);

  const startAt = (i: number, ord = order) => { setIdx(i); setCh(startRun(layout, ord[i])); setOpenSel(null); };
  const onToggle = (cid: string) => update((r) => cycleState(layout, r, cid));
  const onPick = (cid: string, sid: string) => update((r) => setState(layout, r, cid, sid));
  const focusOn = (id: string | null, x: number, y: number) => { cam.centerOn(x, y, id ? 1.6 : undefined); if (id) { setHover(id); setSelected(id); } };

  const onCabinet = (id: string) => {
    const ln = layout.lines?.find((l) => l.cabinet === id);
    setSelected(id); if (ln) setLineId(ln.id); setCardOpen(true);
  };
  const dragSheet = (e: React.PointerEvent) => {
    const el = (e.currentTarget as HTMLElement).closest('.workspace') as HTMLElement | null;
    if (!el) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => { const r = el.getBoundingClientRect(); setSheetH(Math.round(Math.min(80, Math.max(18, ((r.bottom - ev.clientY) / r.height) * 100)))); };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const highlight = useMemo(() => new Set<string>(), []);
  useEffect(() => { setSelected(null); }, [layout]);
  const total = order.length;

  return (
    <div className="workspace">
      <div className="main">
      <div className="stage" ref={cam.setEl} tabIndex={-1} data-testid="stage">
        <Scene layout={layout} run={run} lang={lang} cam={cam.cam} size={cam.size} fitZ={cam.fitZ}
          hover={hover} setHover={setHover} onControl={onToggle} onPick={onPick}
          open={openSel} setOpen={setOpenSel} dragged={cam.dragged} highlight={highlight}
          view={view} selected={selected} onSelect={setSelected} onCabinet={onCabinet} power={power} dark={dark} />
        {banner}
        <div className="viewsw" data-ui="1" role="group" aria-label={tr(lang, 'views')}>
          {(['kuva', 'tunnukset', 'piirustus'] as const).map((v) => (
            <button key={v} data-view={v} className={view === v ? 'on' : ''} aria-pressed={view === v} onClick={() => setView(v)}>
              {tr(lang, v === 'kuva' ? 'viewKuva' : v === 'tunnukset' ? 'viewTunnukset' : 'viewPiirustus')}
            </button>
          ))}
          <button data-testid="legend-btn" className={legend ? 'on' : ''} aria-pressed={legend} onClick={() => setLegend(!legend)}>{tr(lang, 'legend')}</button>
        </div>
        {hasPower && (
          <div className="powerbox" data-ui="1" data-testid="powerbox">
            {effMode === 'free' && (
              <button className={power !== 'normal' ? 'on' : ''} aria-pressed={power !== 'normal'} data-testid="outage-btn" onClick={() => update((r) => setOutage(r, !r.outage))}>{tr(lang, 'blackout')}</button>
            )}
            {power !== 'normal' && (
              <div className="pnote" role="status" data-testid="outage-note">
                <b>{power === 'partial' ? tr(lang, 'partialPower') : tr(lang, 'outage')}</b>
                <span>{power === 'partial' ? tr(lang, 'partialNote') : tr(lang, 'outageNote')}</span>
                <button onClick={() => setDark(dark === 'full' ? 'reduced' : 'full')} aria-pressed={dark === 'reduced'}>{tr(lang, 'reducedDark')}</button>
                {effMode === 'challenge' && <button onClick={() => setClockPaused(!clockPaused)} aria-pressed={clockPaused}>{clockPaused ? tr(lang, 'resume') : tr(lang, 'pause')}</button>}
              </div>
            )}
          </div>
        )}
        {legend && <Legend layout={layout} lang={lang} onClose={() => setLegend(false)} />}
        {selected && <Inspector layout={layout} lang={lang} run={run} id={selected} onClose={() => setSelected(null)} onSet={onPick} onCabinet={onCabinet} />}
        <div className="zoombox" data-ui="1">
          <button onClick={() => cam.zoomAt(cam.size.w / 2, cam.size.h / 2, 1.3)} aria-label={tr(lang, 'zoomIn')} title={tr(lang, 'zoomIn')}>+</button>
          <button onClick={() => cam.zoomAt(cam.size.w / 2, cam.size.h / 2, 1 / 1.3)} aria-label={tr(lang, 'zoomOut')} title={tr(lang, 'zoomOut')}>−</button>
          <button onClick={cam.fit} aria-label={tr(lang, 'fit')} title={`${tr(lang, 'fit')} (0)`}>⌂</button>
          {layout.overview && <button className={overview ? 'on' : ''} onClick={() => setOverview(!overview)} aria-pressed={overview} title={tr(lang, 'overview')}>▦</button>}
          {!cardOpen && <button data-testid="card-btn" onClick={() => setCardOpen(true)} aria-label={tr(lang, 'expand')} title={tr(lang, 'expand')}>☰</button>}
        </div>
        {layout.overview && overview && (
          <div className="overview" data-ui="1">
            <LocatorMap layout={layout} lang={lang} run={run} refCol={refCol} hover={hover} setHover={setHover} cam={cam.cam} size={cam.size} onPick={focusOn} />
          </div>
        )}
      </div>
        <Hud layout={layout} lang={lang} run={run} mode={effMode} refCol={refCol}
          onRequest={(m) => update((r) => requestMode(r, m))}
          onActivate={() => update((r) => activate(layout, r).run)}
          onRetry={() => { setCh(restartRun(layout, run)); setOpenSel(null); }}
          onNext={() => startAt((idx + 1) % Math.max(1, total))}
          onShuffle={() => { const s = seed + 1; setSeed(s); const o = shuffleChallenges(layout, s * 7919); if (!o.length) return; setOrder(o); startAt(0, o); }}
          onReset={() => { setFree(startRun(layout)); setOpenSel(null); }}
          index={idx} total={total} seed={seed} />
      </div>
      {layout.lines?.length ? (cardOpen && (
        <aside className="card sheet" data-ui="1" data-scroll="1" aria-label={tr(lang, 'card')} style={sheetH ? ({ '--sheet': `${sheetH}%` } as React.CSSProperties) : undefined}>
          <div className="sheet-handle" role="separator" aria-orientation="horizontal" aria-label={tr(lang, 'resize')} onPointerDown={dragSheet} />
          <LineCards layout={layout} lang={lang} run={run} refCol={refCol} setRefCol={setRefCol} lineId={lineId} setLineId={setLineId}
            selected={selected} onSelect={(id) => setSelected(id)} hover={hover} setHover={setHover} setOpen={setCardOpen} cam={cam.cam} size={cam.size} onFocus={focusOn} />
        </aside>
      )) : (
        <LineCard layout={layout} lang={lang} run={run} refCol={refCol} setRefCol={setRefCol} hover={hover} setHover={setHover}
          open={cardOpen} setOpen={setCardOpen} cam={cam.cam} size={cam.size} onPick={focusOn} />
      )}
    </div>
  );
}
