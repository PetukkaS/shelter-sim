import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { InfoPanel } from './InfoPanel';
import type { Lang, Layout, Run } from '../engine/types';
import { activate, triggerEvent, cycleState, powerState, requestMode, restartRun, setOutage, setState, shuffleChallenges, startRun, tick } from '../engine/engine';
import { Scene } from '../render/Scene';
import { useCamera } from '../render/useCamera';
import { contentBounds } from '../render/bounds';
import { listUser, loadDark, loadSave, loadView, saveDark, saveView, writeSave } from '../storage';
import { ViewToggle } from './ViewToggle';
import { analyse } from '../engine/network';
import { hasSim, powerAvailable } from '../engine/physics';
import { Situations } from './Situations';
import { reasonText } from './status';
import type { DarkPref, SaveBlob, ViewPref } from '../storage';
import { Inspector } from './Inspector';
import { LineCardDoc } from './LineCardDoc';
import { Instruments } from './Instruments';
import { ModeBar } from './ModeBar';
import { useFlashlight } from './useFlashlight';
import { NamesSelect } from './NamesSelect';
import { GuidePanel } from './GuidePanel';
import { LayerPanel, MapOverlay } from './MapLayers';
import type { MapLayer } from './MapLayers';
import { RoomCard } from './RoomCard';
import { pulse as markerPulse } from '../engine/zones';
import { initialOccupants, moveOccupants, setOccupants } from '../engine/occupancy';
import { clearHistory } from '../engine/history';
import { zoneGraph } from '../engine/zones';
import { timeMoving } from '../engine/engine';
import { SpeedControls } from './SpeedControls';
import { PeoplePanel, SummaryBar } from './PeoplePanel';
import type { Dock, OccAction } from './PeoplePanel';
import { HistoryPanel } from './HistoryPanel';
import { useGuide } from './useGuide';
import { useSimClock } from './useSimClock';
import type { SimClock } from './useSimClock';
import { startGuideRun } from '../engine/guide';
import type { NamesMode } from '../engine/names';
import { loadNames, saveNames } from '../storage';
import { tr } from '../i18n';

interface Props {
  layout: Layout; lang: Lang; persist: boolean; paused: boolean; mode: 'free' | 'challenge';
  onModeChange: (m: 'free' | 'challenge') => void; banner?: React.ReactNode;
  /** Called with a message when a save fails, and with null when a later save succeeds. */
  onStorageError?: (message: string | null) => void;
  /** Opastus: the game runs the guide on a copy of the apartment. Nothing is persisted and the previous session is untouched. */
  guide?: { onExit: () => void };
}

declare global { interface Window { __suojasim?: { advance: (ms: number) => void; run: () => Run; manual: boolean; flush: () => void; renders: () => number; lit: () => string[] | null; layout: () => Layout; clock: () => SimClock; occupy: (zone: string, n: number) => void } } }

/** A callback whose identity never changes, so that the memoised scene is not redrawn for it. */
function useStable<A extends unknown[], R>(fn: (...a: A) => R): (...a: A) => R {
  const ref = useRef(fn); ref.current = fn;
  return useCallback((...a: A) => ref.current(...a), []);
}

/** Upper bound on how stale the stored copy may be while the game is running. */
export const SAVE_INTERVAL_MS = 250;

export function Game({ layout, lang, persist, paused, mode: modeProp, onModeChange: onModeProp, banner, onStorageError, guide }: Props) {
  const [gMode, setGMode] = useState<'free' | 'challenge'>('free');
  const mode = guide ? gMode : modeProp;
  const onModeChange = guide ? setGMode : onModeProp;
  const saved = useMemo(() => (persist ? loadSave(layout) : null), [layout, persist]);
  const hasCh = layout.challenges.length > 0;
  const effMode: 'free' | 'challenge' = hasCh ? mode : 'free';
  const [free, setFree] = useState<Run>(() => saved?.blob.free ?? (guide ? startGuideRun(layout) : startRun(layout)));
  const baseOrder = useMemo(() => layout.challenges.map((c) => c.id), [layout]);
  const [order, setOrder] = useState<string[]>(saved?.blob.order.length ? saved.blob.order : baseOrder);
  const [idx, setIdx] = useState(saved?.blob.idx ?? 0);
  const [seed, setSeed] = useState(1);
  const [ch, setCh] = useState<Run | null>(() => saved?.blob.ch ?? null);
  const [refCol, setRefCol] = useState<string | null>(saved?.blob.refCol ?? null);
  const [done, setDone] = useState<string[]>(saved?.blob.done ?? []);
  const [docOpen, setDocOpen] = useState(false);
  const [docCab, setDocCab] = useState<string | undefined>(undefined);
  const [hover, setHover] = useState<string | null>(null);
  const [openSel, setOpenSel] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [layer, setLayer] = useState<MapLayer>('plan');
  const [roomSel, setRoomSel] = useState<string | null>(null);
  const [dock, setDock] = useState<Dock>(null);
  const [histRoom, setHistRoom] = useState('');
  const [pinned, setPinned] = useState<string | null>(null);
  const [infoMode, setInfoMode] = useState(false);
  // Nimet: the guide uses full names without touching the stored preference, so the previous choice is back afterwards.
  const [names, setNamesState] = useState<NamesMode>(() => (guide ? 'full' : loadNames()));
  const setNames = (v: NamesMode) => { setNamesState(v); if (!guide) saveNames(v); };
  const [dark, setDarkState] = useState<DarkPref>(() => loadDark());
  const setDark = (d: DarkPref) => { setDarkState(d); saveDark(d); };
  const reduced = useMemo(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const manual = useMemo(() => new URLSearchParams(location.search).has('manualClock'), []);
  const renders = useRef(0); renders.current++;

  const bounds = useMemo(() => contentBounds(layout), [layout]);
  const [view, setView] = useState<ViewPref>(() => loadView());
  const cam = useCamera({ world: layout.world, view: bounds, edgePan: !paused && !openSel && !docOpen, paused: paused || docOpen, reduced });
  const camRef = useRef(cam.cam); camRef.current = cam.cam;
  const sizeRef = useRef(cam.size); sizeRef.current = cam.size;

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

  /* ------------------------------------------------------------ Opastus
   * The guide reads the real run. It only resets the exercise; it never writes a result. */
  const resetGuide = () => {
    setOpenSel(null); setSelected(null); setPinned(null); setInfoMode(false); setDocOpen(false); setRefCol(null);
    setRoomSel(null); setLayer('plan'); setFree(startGuideRun(layout)); setGMode('free'); window.setTimeout(cam.fit, 60);
  };
  const g = useGuide({ enabled: !!guide, layout, run, refCol, reset: resetGuide, onExit: () => guide?.onExit() });

  // Historical completion: remembered per challenge, separate from any live state.
  useEffect(() => {
    if (effMode === 'challenge' && ch?.challengeId && ch.status === 'won') setDone((d) => (d.includes(ch.challengeId!) ? d : [...d, ch.challengeId!]));
  }, [effMode, ch?.challengeId, ch?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ------------------------------------------------------------ simulated time
   * One fixed-step clock for whichever run is on screen, in free play and in challenges alike. The environment
   * (pressure, temperature) evolves whether or not Aktivoi has been pressed. It keeps running while the line card
   * is open and stops only when the player pauses it. Idle frames cost nothing: no state update unless something moves. */
  const runRef = useRef(run); runRef.current = run;
  const effRef = useRef(effMode); effRef.current = effMode;
  const advance = useCallback((ms: number) => { if (effRef.current === 'challenge') setCh((r) => (r ? tick(layout, r, ms) : r)); else setFree((r) => tick(layout, r, ms)); }, [layout]);
  const clock = useSimClock({
    layout, run, guided: !!guide, held: paused, manual,
    // An action of the player that is still queued must not be overwritten by a step computed before it.
    commit: (base, next, ms) => { const step = (r: Run) => (r === base ? next : tick(layout, r, ms)); if (effMode === 'challenge') setCh((r) => (r ? step(r) : r)); else setFree(step); },
  });
  const clockRef = useRef(clock); clockRef.current = clock;

  /* ---------------------------------------------------------------- persistence
   * Writes are scheduled once and never cancelled by later updates. The latest state is read at write time, and
   * flushed on pagehide, hiding and unmount. */
  const latest = useRef<SaveBlob>({ mode: effMode, free, ch, order, idx, refCol, done });
  latest.current = { mode: effMode, free, ch, order, idx, refCol, done };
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
  }, [persist, effMode, free, ch, order, idx, refCol, done, flush]);
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', hide);
    return () => { window.removeEventListener('pagehide', flush); window.removeEventListener('beforeunload', flush); document.removeEventListener('visibilitychange', hide); flush(); };
  }, [flush]);

  /* ------------------------------------------------------------ light and visibility */
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);
  const setStage = useCallback((el: HTMLDivElement | null) => { cam.setEl(el); setStageEl(el); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const fl = useFlashlight({ stage: stageEl, layout, power, dark, camRef, sizeRef });
  const lit = fl.lit;
  useEffect(() => {
    window.__suojasim = { manual, run: () => runRef.current, advance, flush, renders: () => renders.current, lit: () => (fl.lit ? [...fl.lit] : null), layout: () => layout, clock: () => clockRef.current, occupy: (zone, n) => update((r) => setOccupants(layout, r, zone, n)) };
    return () => { delete window.__suojasim; };
  }, [manual, advance, flush, fl.lit, update, layout]);
  // Nothing may stay hovered, selected or open once its object is no longer lit.
  useEffect(() => {
    if (!lit) return;
    if (selected && !lit.has(selected)) setSelected(null);
    if (hover && !lit.has(hover)) setHover(null);
    if (pinned && !lit.has(pinned)) setPinned(null);
    if (openSel && !lit.has(openSel)) setOpenSel(null);
  }, [lit, selected, hover, openSel, pinned]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { setPinned(null); setHover(null); setInfoMode(false); setRoomSel(null); } };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, []);

  const startAt = (i: number, ord = order) => { setIdx(i); setCh(startRun(layout, ord[i])); setOpenSel(null); setSelected(null); };
  // With the info button on, a tap or click only shows information. It never changes equipment.
  const onToggle = useStable((cid: string) => { if (infoMode) { setPinned(cid); return; } update((r) => cycleState(layout, r, cid)); });
  const onPick = useStable((cid: string, sid: string) => { if (infoMode) return; update((r) => setState(layout, r, cid, sid)); });
  const setOpenGuard = useStable((id: string | null) => { if (infoMode && id) { setPinned(id); setOpenSel(null); return; } setOpenSel(id); });
  const onSelect = useStable((id: string | null) => { setSelected(id); if (id) setRoomSel(null); if (infoMode && id) setPinned(id); });
  const onOcc = useStable((a: OccAction) => update((r) => {
    if (a.t === 'set') return setOccupants(layout, r, a.zone, a.n);
    if (a.t === 'move') return moveOccupants(layout, r, a.from, a.to, a.n);
    const target = a.t === 'example' ? initialOccupants(layout) : {};
    return zoneGraph(layout).zones.reduce((acc, z) => setOccupants(layout, acc, z.id, target[z.id] ?? 0), r);
  }));
  /** A volume picked in a list: show its card and follow it in the history. */
  const showRoom = useStable((zone: string) => {
    const cell = zoneGraph(layout).zones.find((z) => z.id === zone)?.cells[0];
    setSelected(null); setHistRoom(zone); if (cell) setRoomSel(cell);
  });
  const returnFocus = useRef<string | null>(null);
  const onCabinet = useStable((id: string) => { g?.cabinetOpened(id); returnFocus.current = id; setDocCab(id); setSelected(null); setOpenSel(null); setDocOpen(true); });
  const closeDoc = () => {
    // The pointer that closes the card must not also operate whatever lies underneath it.
    cam.dragged.current = true; window.setTimeout(() => { cam.dragged.current = false; }, 400);
    setDocOpen(false);
    window.setTimeout(() => { const id = returnFocus.current; const el = id ? document.querySelector<SVGGElement>(`[data-testid=stage] g.ctl[data-cid="${id}"]`) : null; (el ?? stageEl)?.focus?.(); }, 30);
  };
  useEffect(() => { setSelected(null); setPinned(null); setHover(null); setRoomSel(null); }, [layout]);
  const total = order.length;
  const onSceneFocus = useStable((id: string | null) => { setHover(id); if (id && power !== 'normal') { const c = layout.controls.find((x) => x.id === id); if (c) fl.aimAtWorld(c.x, c.y); } });
  const pickRoom = useStable((cell: string) => { setRoomSel(cell); setHistRoom(zoneGraph(layout).zoneOf[cell] ?? ''); });

  const solvedBefore = !!run.challengeId && done.includes(run.challengeId);
  const simControls = (hasPower || hasSim(layout)) ? (
    <>
      <SpeedControls clock={clock} simMs={run.simMs} resting={!timeMoving(layout, run)} lang={lang} />
      {hasPower && effMode === 'free' && !g && (
        <button className={power !== 'normal' ? 'on' : ''} aria-pressed={power !== 'normal'} data-testid="outage-btn" data-guide="blackout" onClick={() => update((r) => setOutage(r, !r.outage))}>{tr(lang, 'blackout')}</button>
      )}
      {effMode === 'free' && !g && <Situations layout={layout} run={run} lang={lang} hidden={power !== 'normal'} onStart={() => update((r) => triggerEvent(layout, r))} />}
      {power !== 'normal' && (
        <>
          <button className={fl.lampOn ? 'on' : ''} aria-pressed={fl.lampOn} data-testid="lamp-btn" data-guide="lamp" onClick={() => fl.setLampOn(!fl.lampOn)} title={tr(lang, 'darkHelp')}>{tr(lang, 'flashlight')}</button>
          <button className={fl.aim ? 'on' : ''} aria-pressed={fl.aim} data-testid="aim-btn" data-guide="lamp" onClick={() => fl.setAim(!fl.aim)} title={tr(lang, 'darkHelp')}>{tr(lang, 'aimKeys')}</button>
          <button onClick={() => setDark(dark === 'full' ? 'reduced' : 'full')} aria-pressed={dark === 'reduced'} data-testid="reduced-btn">{tr(lang, 'reducedDark')}</button>
          <span className="pnote" role="status" data-testid="outage-note"><b>{power === 'partial' ? tr(lang, 'partialPower') : tr(lang, 'outage')}</b> {power === 'partial' ? tr(lang, 'partialNote') : tr(lang, 'outageNote')}</span>
        </>
      )}
    </>
  ) : null;

  // A command that changed an object but has no effect in the drawn network is explained next to the object.
  const noEffect = useMemo(() => {
    const lc = run.lastChanged; if (!lc || !layout.net) return null;
    const an = analyse(layout, run.states, powerAvailable(layout, run));
    const r = an.reason[lc.id]; const c = layout.controls.find((x) => x.id === lc.id);
    return r && ['unpowered', 'no-source', 'no-sink', 'disconnected'].includes(r) && c ? { id: lc.id, text: reasonText(r, lang), n: lc.n } : null;
  }, [layout, run.states, run.lastChanged, run.outage, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const cranking = layout.controls.filter((c) => run.states[c.id] === 'crank');
  const guideKey = g ? g.objects.join(',') : '';
  const guideObjs = useMemo(() => (guideKey ? new Set(guideKey.split(',')) : undefined), [guideKey]);
  const focusObject = (id: string) => {
    const t = layout.controls.find((c) => c.id === id);
    if (t) cam.centerOn(t.x, t.y, cam.size.w < 600 ? 1.15 : 1.5);
  };
  // The first instruction brings the cabinet into view; later steps show the whole shelter again.
  const stepId = g?.step;
  useEffect(() => {
    if (!stepId || cam.size.w < 100) return;
    // Settle first: the guide panel changes the stage height just after a step begins.
    const h = window.setTimeout(() => (stepId === 'cabinet' ? focusObject('LK1') : cam.fit()), 120);
    return () => window.clearTimeout(h);
  }, [stepId, cam.size.w < 100]); // eslint-disable-line react-hooks/exhaustive-deps
  const [guideH, setGuideH] = useState(0);
  const guideRings = g && g.objects.length ? (
    <g style={{ pointerEvents: 'none' }}>
      {layout.controls.filter((c) => g.objects.includes(c.id)).map((c) => (
        <circle key={c.id} className={`guide-ring ${g.shown?.c === c.id ? 'next' : ''}`} data-testid="guide-ring" data-cid={c.id} cx={c.x} cy={c.y} r={34} />
      ))}
    </g>
  ) : undefined;
  const selectedVisible = selected && (!lit || lit.has(selected)) ? selected : null;
  return (
    <div className={`workspace ${g ? 'guided' : ''}`} style={g ? ({ '--guide-h': `${guideH}px` } as React.CSSProperties) : undefined}>
      <ModeBar layout={layout} lang={lang} run={run} mode={effMode} index={idx} total={total} seed={seed} solvedBefore={solvedBefore} sim={simControls}
        onRequest={(m) => update((r) => requestMode(r, m))}
        onActivate={() => update((r) => activate(layout, r).run)}
        onRetry={() => { setCh(restartRun(layout, run)); setOpenSel(null); setSelected(null); }}
        onNext={() => startAt((idx + 1) % Math.max(1, total))}
        onShuffle={() => { const s = seed + 1; setSeed(s); const o = shuffleChallenges(layout, s * 7919); if (!o.length) return; setOrder(o); startAt(0, o); }}
        onReset={() => { if (g) { g.restart(); return; } setFree(startRun(layout)); setOpenSel(null); setSelected(null); }} />
      {cranking.length > 0 && (
        <div className="crankbar" role="status" data-testid="crank-bar" data-ui="1">
          {cranking.map((c) => (
            <span key={c.id} data-crank={c.id}>
              <b>{lang === 'fi' ? 'Veivaus käynnissä' : 'Cranking'} · {c.id}</b>
              <button onClick={() => update((r) => setState(layout, r, c.id, 'manual'))}>{lang === 'fi' ? 'Lopeta veivaus' : 'Stop cranking'}</button>
            </span>
          ))}
        </div>
      )}
      {!g && <SummaryBar layout={layout} run={run} lang={lang} dock={dock} setDock={setDock} />}
      <div className={`main ${dock && !g ? 'docked' : ''}`}>
        <div className="stage" ref={setStage} tabIndex={-1} data-testid="stage" data-power={power} data-aim={fl.aim ? '1' : undefined}>
          <Scene layout={layout} run={run} lang={lang} cam={cam.cam} size={cam.size} fitZ={cam.fitZ}
            hover={hover} setHover={onSceneFocus} onControl={onToggle} onPick={onPick}
            open={openSel} setOpen={setOpenGuard} dragged={cam.dragged}
            view={view} reducedMotion={reduced} names={names} keepLabels={guideObjs} highlight={guideObjs} selected={selectedVisible} onSelect={onSelect}
            onRoom={g ? undefined : pickRoom} roomSelected={roomSel} onCabinet={onCabinet}
            power={power} dark={dark} camRef={camRef} sizeRef={sizeRef} beam={fl.beam} lit={lit} cabinetOpen={docOpen}
            worldOverlay={g ? guideRings : layer !== 'plan' ? <MapOverlay layout={layout} run={run} lang={lang} z={cam.cam.z} layer={layer} selected={selectedVisible} /> : undefined} />
          {banner}
          {noEffect && <div className="noeffect" role="status" data-ui="1" data-testid="no-effect" key={noEffect.n}><b>{noEffect.id}</b> {noEffect.text}</div>}
          <InfoPanel layout={layout} run={run} lang={lang} hover={hover && (!lit || lit.has(hover)) ? hover : null} pinned={pinned && (!lit || lit.has(pinned)) ? pinned : null} cam={cam.cam} size={cam.size} onPin={setPinned} />
          {roomSel && !selectedVisible && !lit && <RoomCard layout={layout} run={run} lang={lang} id={roomSel} onClose={() => setRoomSel(null)} onOcc={g ? undefined : onOcc} />}
          {selectedVisible && <Inspector layout={layout} lang={lang} run={run} id={selectedVisible} onClose={() => setSelected(null)} onSet={onPick} onCabinet={onCabinet} />}
          <ViewToggle lang={lang} view={view} onChange={(v) => { setView(v); saveView(v); }} />
          <NamesSelect lang={lang} value={names} onChange={setNames} />
          {!g && <LayerPanel layout={layout} run={run} lang={lang} layer={layer} setLayer={(v) => { setLayer(v); if (v !== 'zones') setSelected(null); setRoomSel(null); }} selected={selectedVisible} pulseFn={(zn) => markerPulse(layout, zn)} onMarker={(fn) => update((r) => { const next = fn(r.marker); const { marker: _m, ...rest } = r; void _m; return next ? { ...rest, marker: next } : rest; })} />}
          <button className="infotoggle" data-ui="1" data-testid="info-btn" data-guide="info" aria-pressed={infoMode} aria-label={lang === 'fi' ? 'Näytä tiedot' : 'Show info'} title={lang === 'fi' ? 'Näytä tiedot' : 'Show info'} onClick={() => { setInfoMode(!infoMode); setOpenSel(null); }}>ⓘ</button>
          <div className="zoombox" data-ui="1">
            <button onClick={() => cam.zoomAt(cam.size.w / 2, cam.size.h / 2, 1.3)} aria-label={tr(lang, 'zoomIn')} title={tr(lang, 'zoomIn')}>+</button>
            <button onClick={() => cam.zoomAt(cam.size.w / 2, cam.size.h / 2, 1 / 1.3)} aria-label={tr(lang, 'zoomOut')} title={tr(lang, 'zoomOut')}>−</button>
            <button onClick={cam.fit} aria-label={tr(lang, 'fit')} title={`${tr(lang, 'fit')} (0)`}>⌂</button>
          </div>
        </div>
        {dock && !g && (
          <aside className="dock" data-ui="1" data-testid="dock">
            <div className="dock-head"><b>{dock === 'people' ? (lang === 'fi' ? 'Henkilöt tiloittain' : 'People by space') : (lang === 'fi' ? 'Ympäristön historia' : 'Environment history')}</b><button className="icon" onClick={() => setDock(null)} aria-label={tr(lang, 'close')} title={tr(lang, 'close')}>×</button></div>
            {dock === 'people'
              ? <PeoplePanel layout={layout} run={run} lang={lang} on={onOcc} onRoom={showRoom} />
              : <HistoryPanel layout={layout} run={run} lang={lang} room={histRoom} setRoom={setHistRoom} onReset={() => update((r) => clearHistory(layout, r))} />}
          </aside>
        )}
        <Instruments layout={layout} run={run} lang={lang} />
      </div>
      {docOpen && layout.lines?.length ? <LineCardDoc layout={layout} cabinet={docCab} lang={lang} refCol={refCol} setRefCol={setRefCol} onClose={closeDoc} /> : null}
      {g && <GuidePanel g={g} layout={layout} lang={lang} onHeight={setGuideH} onFocus={focusObject} />}
    </div>
  );
}
