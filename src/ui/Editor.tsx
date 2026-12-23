import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PRESETS, presetById } from '../engine/drive';
import type { ControlKind, DecorKind, Lang, Layout, Medium } from '../engine/types';
import { CONTROL_KINDS, DECOR_KINDS, FAMILIES, connOf, isInertKind, isWallDevKind } from '../engine/kinds';
import { Catalogue, KindPreview } from './Catalogue';
import {
  GRID, assignLine, bestSuggestion, addControl, addDecor, blankLayout, clone, deleteControl, duplicateItem, edgeCoords, editableCopy,
  newLayoutId, rotate90, snapVal, uniqueId,
} from '../engine/editorOps';
import { validateLayout } from '../engine/validate';
import { exportJson, importJson, roundTrips } from '../engine/io';
import { Scene, controlBox } from '../render/Scene';
import { ControlSymbol, DecorSymbol } from '../render/symbols';
import { useCamera } from '../render/useCamera';
import { BUNDLED } from '../data';
import { getUnreadableDraft, getUser, listUser, loadDraft, putUser, saveDraft } from '../storage';
import { LIMITS, clampText, textOk } from '../engine/limits';
import { AMBER, INK, TEAL } from '../render/palette';
import { canJoin, followNet, insertBend, insertInline, moveBend, moveJunction, moveSegment, reattach, removeBend, removeEdge, removeJunction, runAt, targetsOf } from '../engine/netOps';
import { edgePoints, endpointPos } from '../engine/netgeo';
import { apertureClash, detach, mount, orphans, rotFor, sharedBoundaries, sharedCut, snapToWall, syncAnchors } from '../engine/walls';
import { OPENING_DEFAULT, OPENING_MAX, OPENING_MIN, WALL_SNAP_PX, addOpeningAt, followOpenings, placeOpening, snapOpening, spanOpening } from '../engine/aperture';
import type { OpeningSnap } from '../engine/aperture';
import { divideRooms, settleEdit } from '../engine/partition';
import { DimLabels, ScaleBar } from './PlanOverlay';
import { calibrate, fmtLen, lengthM, moveSharedWall, overlappingRooms, parseDecimal, partitionAt, sharedWith, splitRoom, wallRange } from '../engine/plan';
import type { Partition } from '../engine/plan';
import type { WallSnap } from '../engine/walls';
import { SNAP_PX, useWiring } from './useWiring';
import { ViewToggle } from './ViewToggle';
import { backupDraft, loadView, saveView } from '../storage';
import { ConnectionShade, VolumeShade } from './ZoneLayers';
import { connectionOf, joinsSpaces } from './connection';
import type { ViewPref } from '../storage';
import { ChallengesPanel, CheckPanel, GroupsPanel, LinesPanel, ModesPanel, PropsPanel, tt } from './EditorPanels';
import type { Sel, Tab } from './EditorPanels';

type Tool = 'select' | 'room' | 'wall' | 'partition' | 'calibrate' | 'opening' | 'place' | 'duct' | 'water' | 'sewer';
const WIRE_MEDIUM: Partial<Record<Tool, Medium>> = { duct: 'air', water: 'water', sewer: 'sewer' };
type Place = { type: 'control'; kind: ControlKind; preset?: string } | { type: 'decor'; kind: DecorKind };
interface Drag {
  mode: 'move' | 'resize' | 'room' | 'wall' | 'partition' | 'handle'; start: { x: number; y: number }; base: Layout; sel: Sel | null; handle?: string;
  cur: Layout | null; pid: number;
}

interface Props {
  lang: Lang; active: boolean; seed: { layout: Layout | null; n: number };
  onPlay: (l: Layout) => void; onSaved: () => void;
}

export function Editor({ lang, active, seed, onPlay, onSaved }: Props) {
  const t = tt(lang);
  /** Said when opening a layout divided its rooms, so that nothing changes unnoticed. */
  function divided(from: Layout) {
    backupDraft(from);
    return { kind: 'ok' as const, text: t('Seinät jakavat nyt huoneet omiksi tiloikseen. Kumoa palauttaa aiemman pohjan.', 'Walls now divide rooms into separate spaces. Undo restores the earlier drawing.'), action: { label: t('Lataa alkuperäinen', 'Download the original'), run: () => downloadText(exportJson(from), 'alkuperainen.suoja.json') } };
  }
  const initial = useRef<ReturnType<typeof loadDraft> | null>(null);
  if (!initial.current) initial.current = loadDraft();
  /** A stored draft of an earlier version whose walls divide rooms: the original stays one Undo away and is backed up. */
  const [opened] = useState(() => { const from = initial.current!.layout ?? blankLayout(); return { from, layout: divideRooms(from) }; });
  const [draft, setDraft] = useState<Layout>(opened.layout);
  const [past, setPast] = useState<Layout[]>(() => (opened.layout === opened.from ? [] : [opened.from]));
  const [future, setFuture] = useState<Layout[]>([]);
  const [live, setLive] = useState<Layout | null>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [place, setPlace] = useState<Place | null>(null);
  const [sel, setSel] = useState<Sel | null>(null);
  const [grid, setGrid] = useState(true);
  const [tab, setTab] = useState<Tab>('props');
  const [pose, setPose] = useState<{ axis: 'h' | 'v'; rev: boolean; mirror: boolean }>({ axis: 'h', rev: false, mirror: false });
  const [wallGhost, setWallGhost] = useState<{ snap: WallSnap | null; ok: boolean; why: string } | null>(null);
  const [touchPlace, setTouchPlace] = useState(false);
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null);
  const [dims, setDims] = useState(true);
  const [openW, setOpenW] = useState(OPENING_DEFAULT);
  /** Translucent Aukko preview: while placing, or while dragging an existing opening. */
  const [openGhost, setOpenGhost] = useState<OpeningSnap | null>(null);
  const [pdir, setPdir] = useState<'h' | 'v'>('v');
  const [partPrev, setPartPrev] = useState<{ part: Partition | null; dir: 'h' | 'v' } | null>(null);
  const [calPts, setCalPts] = useState<{ x: number; y: number }[]>([]);
  const [calDlg, setCalDlg] = useState<{ a: { x: number; y: number }; b: { x: number; y: number } } | null>(null);
  const [calText, setCalText] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string; action?: { label: string; run: () => void } } | null>(() => initial.current?.recovered
    ? { kind: 'err', text: tt(lang)('Tallennettua luonnosta ei voitu lukea. Alkuperäinen teksti on säilytetty.', 'The stored draft could not be read. The original text has been kept.'), action: { label: tt(lang)('Lataa tiedostona', 'Download'), run: () => downloadText(initial.current?.recovered ?? getUnreadableDraft() ?? '', 'luonnos-palautus.json') } }
    : opened.layout !== opened.from ? divided(opened.from) : null);
  const [volumes, setVolumes] = useState(false);
  const [dialog, setDialog] = useState<null | 'saveas' | 'new'>(null);
  const [showCat, setShowCat] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [newMenu, setNewMenu] = useState(false);
  const drag = useRef<Drag | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const reduced = useMemo(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const shown = live ?? draft;
  const issues = useMemo(() => validateLayout(draft), [draft]);

  const cam = useCamera({ world: shown.world, edgePan: false, paused: !!dialog, reduced, dragButtons: [1], touchPan: false });
  const camRef = useRef(cam); camRef.current = cam;

  const [pendingOrphan, setPendingOrphan] = useState<{ next: Layout; ids: string[] } | null>(null);
  const apply = useCallback((next: Layout) => {
    setPast((p) => [...p.slice(-79), draft]);
    setFuture([]);
    setDraft(settleEdit(draft, next));
  }, [draft]);
  /** Every edit goes through here. Wall-mounted objects that would lose their wall stop the edit until the user decides. */
  const commit = useCallback((next: Layout) => {
    const synced = syncAnchors(followNet(draft, followOpenings(draft, next)));
    const before = new Set(orphans(draft));
    const lost = orphans(synced).filter((id) => !before.has(id));
    if (lost.length) { setPendingOrphan({ next: synced, ids: lost }); return; }
    apply(next);
  }, [draft, apply]);
  const undo = useCallback(() => { setPast((p) => { if (!p.length) return p; setFuture((f) => [draft, ...f]); setDraft(p[p.length - 1]); return p.slice(0, -1); }); setLive(null); }, [draft]);
  const redo = useCallback(() => { setFuture((f) => { if (!f.length) return f; setPast((p) => [...p, draft]); setDraft(f[0]); return f.slice(1); }); setLive(null); }, [draft]);

  const [view, setView] = useState<ViewPref>(() => loadView());
  const wireMedium = WIRE_MEDIUM[tool] ?? null;
  const wiring = useWiring({
    medium: wireMedium, draft, commit, z: cam.cam.z, grid, lang,
    say: (kind, text) => setMsg({ kind, text }),
    onDone: (id) => setSel({ type: 'edge', id }),
  });

  // Autosave
  // Draft autosave: pending text is flushed on page hide and unmount, and failures are shown.
  const draftRef = useRef(draft); draftRef.current = draft;
  const draftDirty = useRef(false);
  const flushDraft = useCallback(() => {
    if (!draftDirty.current) return;
    const r = saveDraft(draftRef.current);
    if (r.ok) draftDirty.current = false; else setMsg({ kind: 'err', text: `${t('Luonnoksen automaattinen tallennus epäonnistui', 'Draft autosave failed')}: ${r.error}` });
  }, [t]);
  // Only a changed draft is written: opening the editor alone never replaces the stored one.
  const seenDraft = useRef(opened.layout);
  useEffect(() => {
    if (draft !== seenDraft.current) { seenDraft.current = draft; draftDirty.current = true; }
    if (!draftDirty.current) return;
    const h = window.setTimeout(flushDraft, 400); return () => window.clearTimeout(h);
  }, [draft, flushDraft]);
  useEffect(() => { window.addEventListener('pagehide', flushDraft); return () => { window.removeEventListener('pagehide', flushDraft); flushDraft(); }; }, [flushDraft]);
  // Duplicate seed from the Shelters menu
  const lastSeed = useRef(0); // 0, not seed.n: a duplicate requested before the editor first mounted must still apply
  useEffect(() => {
    if (seed.n !== lastSeed.current && seed.layout) {
      const from = editableCopy(seed.layout), next = divideRooms(from);
      lastSeed.current = seed.n; setDraft(next); setPast(next === from ? [] : [from]); setFuture([]); setSel(null);
      setMsg(next === from ? { kind: 'ok', text: t('Kopio luotu. Alkuperäinen pysyy ennallaan.', 'Copy created. The original is untouched.') } : divided(from));
    }
  }, [seed]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!active) return;
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input,select,textarea')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (wiring.key(e)) { e.preventDefault(); return; }
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      else if (e.key === 'Escape') { setTool('select'); setPlace(null); setGhost(null); drag.current = null; setLive(null); setPartPrev(null); setOpenGhost(null); setTouchPlace(false); setCalPts([]); wiring.cancel(); }
      else if (tool === 'partition' && e.key.toLowerCase() === 'r' && !mod) { setPdir((q) => (q === 'h' ? 'v' : 'h')); }
      else if (sel && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); remove(); }
      else if (placingWall && e.key.toLowerCase() === 'r' && !mod) { e.preventDefault(); if (e.shiftKey) setPose((q) => ({ ...q, rev: !q.rev })); else setPose((q) => ({ ...q, axis: q.axis === 'h' ? 'v' : 'h' })); }
      else if (placingWall && e.key.toLowerCase() === 'm' && !mod) setPose((q) => ({ ...q, mirror: !q.mirror }));
      else if (sel && e.key.toLowerCase() === 'r' && !mod) { rot(); }
      else if (sel && mod && e.key.toLowerCase() === 'd') { e.preventDefault(); dup(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const world = (e: { clientX: number; clientY: number }) => cam.toWorld(e.clientX, e.clientY);
  const tol = 10 / cam.cam.z;
  const snapPt = (p: { x: number; y: number }, exclude?: string, gridOverride?: number) => {
    const g = grid;
    const ex = edgeCoords(shown, 'x', exclude), ey = edgeCoords(shown, 'y', exclude);
    const sx = snapVal(p.x, g, ex, tol), sy = snapVal(p.y, g, ey, tol);
    return gridOverride ? { x: Math.round(sx / gridOverride) * gridOverride, y: Math.round(sy / gridOverride) * gridOverride } : { x: sx, y: sy };
  };

  const placingWall = tool === 'place' && place?.type === 'control' && !!CONTROL_KINDS[place.kind].wall;
  /** Live wall snap for the object being placed: nearest matching wall, pointer side kept, overlapping apertures rejected. */
  const wallSnapFor = (kind: ControlKind, p: { x: number; y: number }, ownerId?: string, keepSide?: 1 | -1) => {
    const ap = CONTROL_KINDS[kind].aperture ?? 0;
    const opt = { tol: WALL_SNAP_PX / cam.cam.z, flip: pose.rev, step: 5, half: ap / 2 };
    const snap = snapToWall(shown, p, { ...opt, axis: pose.axis }) ?? snapToWall(shown, p, opt);
    if (!snap) return { snap: null, ok: false, why: t('Vie osoitin seinän lähelle.', 'Move the pointer close to a wall.') };
    if (keepSide) snap.side = keepSide;
    if (apertureClash(shown, snap.dir, snap.x, snap.y, ap || CONTROL_KINDS[kind].w, ownerId)) return { snap, ok: false, why: t('Aukko menisi toisen aukon päälle.', 'The opening would overlap another opening.') };
    return { snap, ok: true, why: '' };
  };
  const placeWall = (kind: ControlKind, g: { snap: WallSnap | null; ok: boolean; why: string }) => {
    if (!g.snap || !g.ok) { setMsg({ kind: 'err', text: g.why }); return false; }
    const r = addControl(draft, kind, g.snap.x, g.snap.y, rotFor(g.snap.dir, g.snap.side));
    const withFlip = { ...r.layout, controls: r.layout.controls.map((c) => (c.id === r.id ? { ...c, ...(pose.mirror ? { flip: true } : {}) } : c)) };
    commit(mount(withFlip, r.id, g.snap)); setSel({ type: 'control', id: r.id }); setMsg(null);
    return true;
  };

  const openingWhy = (s: OpeningSnap | null) => (!s ? t('Vie osoitin riittävän pitkän seinän lähelle.', 'Move the pointer close to a wall that is long enough.')
    : s.conflict === 'opening' ? t('Aukko menisi toisen aukon päälle.', 'The opening would overlap another opening.')
      : s.conflict === 'equipment' ? t('Aukon kohdalla on ovi tai laite.', 'A door or a piece of equipment is in the way.') : '');
  const openingAt = (p: { x: number; y: number }) => snapOpening(draft, p, openW, WALL_SNAP_PX / cam.cam.z);
  const placeAukko = (s: OpeningSnap | null) => {
    if (!s || s.conflict) { setMsg({ kind: 'err', text: openingWhy(s) }); return; }
    const id = uniqueId(draft, 'aukko');
    commit(addOpeningAt(draft, s, id)); setSel({ type: 'opening', id }); setMsg(null);
    setOpenGhost(null); setTouchPlace(false); setTool('select'); setTab('props');
  };

  const remove = () => {
    if (!sel) return;
    if (sel.type === 'control') commit(deleteControl(draft, sel.id));
    else if (sel.type === 'room') commit({ ...draft, rooms: draft.rooms.filter((r) => r.id !== sel.id) });
    else if (sel.type === 'decor') commit({ ...draft, decor: draft.decor.filter((d) => d.id !== sel.id) });
    else if (sel.type === 'wall') commit({ ...draft, walls: draft.walls.filter((d) => d.id !== sel.id) });
    else if (sel.type === 'edge') commit(removeEdge(draft, sel.id));
    else if (sel.type === 'junction') commit(removeJunction(draft, sel.id));
    else commit({ ...draft, openings: draft.openings.filter((d) => d.id !== sel.id) });
    setSel(null);
  };
  const rot = () => {
    if (!sel) return;
    if (sel.type === 'control') {
      const cc = draft.controls.find((c) => c.id === sel.id);
      // A wall-mounted object keeps its wall: turning it reverses the side it faces.
      if (cc?.anchor) commit(mount(draft, cc.id, { ...cc.anchor, side: (cc.anchor.side === 1 ? -1 : 1) as 1 | -1 }));
      else commit({ ...draft, controls: draft.controls.map((c) => (c.id === sel.id ? { ...c, rot: rotate90(c.rot) } : c)) });
    }
    else if (sel.type === 'decor') commit({ ...draft, decor: draft.decor.map((c) => (c.id === sel.id ? { ...c, rot: rotate90(c.rot) } : c)) });
  };
  const dup = () => {
    if (!sel || (sel.type !== 'control' && sel.type !== 'room' && sel.type !== 'decor')) return;
    const r = duplicateItem(draft, sel.type, sel.id);
    if (r) { commit(r.layout); setSel({ type: sel.type, id: r.id }); }
  };

  /* ------------------------------ pointer interaction ------------------------------ */
  const hitOf = (target: EventTarget | null): { type: string; id: string; handle?: string } | null => {
    const el = (target as HTMLElement | null)?.closest?.('[data-hit]') as HTMLElement | null;
    return el ? { type: el.dataset.hit!, id: el.dataset.id!, handle: el.dataset.handle } : null;
  };

  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-ui]')) return;
    if (!e.isPrimary) return;
    const p = world(e);
    if (wireMedium) { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* not capturable */ } wiring.down(p, e.pointerId, { x: e.clientX, y: e.clientY }); return; }
    if (tool === 'select') {
      const h = hitOf(e.target);
      if (h?.handle && sel) {
        drag.current = { mode: 'handle', start: p, base: draft, sel, handle: h.handle, cur: null, pid: e.pointerId };
      } else if (h) {
        const s = { type: h.type as Sel['type'], id: h.id };
        setSel(s); setTab('props');
        drag.current = { mode: 'move', start: p, base: draft, sel: s, cur: null, pid: e.pointerId };
      } else setSel(null);
    } else if (tool === 'partition') {
      drag.current = { mode: 'partition', start: p, base: draft, sel: null, cur: null, pid: e.pointerId };
    } else if (tool === 'calibrate') {
      const s = snapPt(p);
      if (calPts.length === 0) setCalPts([s]);
      else if (Math.hypot(s.x - calPts[0].x, s.y - calPts[0].y) >= 10) { setCalDlg({ a: calPts[0], b: s }); setCalText(''); setCalPts([]); }
    } else if (tool === 'room' || tool === 'wall') {
      const s = snapPt(p);
      drag.current = { mode: tool, start: s, base: draft, sel: null, cur: null, pid: e.pointerId };
    } else if (tool === 'opening') {
      const g = openingAt(p);
      setOpenGhost(g);
      // A finger covers the preview: touch confirms with a button, mouse and pen place with one click.
      if (e.pointerType === 'touch') { setTouchPlace(true); return; }
      placeAukko(g);
    } else if (tool === 'place' && place) {
      const s = snapPt(p, undefined, GRID / 2);
      if (place.type === 'control' && CONTROL_KINDS[place.kind].wall) {
        const g = wallSnapFor(place.kind, p);
        setWallGhost(g);
        if (e.pointerType === 'touch') { setTouchPlace(true); return; }
        placeWall(place.kind, g);
      } else if (place.type === 'control') {
        let x = s.x, y = s.y, rotation: 0 | 90 | 180 | 270 = 0;
        if (place.kind === 'door') {
          let best: { d: number; o: Layout['openings'][number] } | null = null;
          for (const o of draft.openings) { const cx = o.dir === 'h' ? o.x + o.len / 2 : o.x, cy = o.dir === 'h' ? o.y : o.y + o.len / 2; const d = Math.hypot(cx - p.x, cy - p.y); if (d < 50 && (!best || d < best.d)) best = { d, o }; }
          if (best) { const o = best.o; x = o.dir === 'h' ? o.x + o.len / 2 : o.x; y = o.dir === 'h' ? o.y : o.y + o.len / 2; rotation = o.dir === 'h' ? 0 : 90; }
        }
        const r = addControl(draft, place.kind, x, y, rotation);
        let next = r.layout;
        const pre = place.type === 'control' && place.preset ? presetById(place.preset) : undefined;
        if (pre) next = { ...next, controls: next.controls.map((c) => (c.id === r.id ? { ...c, ...pre.patch } : c)) };
        // A two-port component dropped on a run of its medium joins that run.
        const ports = CONTROL_KINDS[place.kind].ports ?? [];
        if (ports.length === 2 && draft.net) {
          const on = runAt(draft, { x, y }, ports[0].medium, 12 / cam.cam.z);
          if (on) { const ins = insertInline(next, r.id, on.edge.id, on.seg, on.q); if (ins) { next = ins; setMsg({ kind: 'ok', text: t(`Asennettu linjaan ${on.edge.id}.`, `Inserted into run ${on.edge.id}.`) }); } }
        }
        commit(next); setSel({ type: 'control', id: r.id });
        if (isInertKind(place.kind)) {
          const sug = bestSuggestion(next, r.id);
          if (sug) setMsg({ kind: 'ok', text: t(`Lähin vapaa linja on ${sug.id}.`, `The nearest unassigned line is ${sug.id}.`), action: { label: t(`Yhdistä linjaan ${sug.id}`, `Assign to ${sug.id}`), run: () => { commit(assignLine(next, r.id, sug.id)); setMsg(null); } } });
          else setMsg({ kind: 'ok', text: t('Valitse tälle kaapille linja kohteen ominaisuuksista.', 'Pick a line for this cabinet in the object properties.') });
        }
      } else {
        const r = addDecor(draft, place.kind, s.x, s.y);
        commit(r.layout); setSel({ type: 'decor', id: r.id });
      }
    }
  };

  const onMove = (e: React.PointerEvent) => {
    const p = world(e);
    if (wireMedium) { wiring.move(p, { x: e.clientX, y: e.clientY }); return; }
    const d = drag.current;
    if (!d && placingWall && place?.type === 'control') { setWallGhost(wallSnapFor(place.kind, p)); return; }
    if (!d && tool === 'opening') { setOpenGhost(openingAt(p)); return; }
    if (!d && tool === 'partition') { setPartPrev({ part: partitionAt(draft, p, pdir), dir: pdir }); return; }
    if (!d) { if (tool !== 'select') setGhost(tool === 'place' ? snapPt(p, undefined, GRID / 2) : snapPt(p)); return; }
    if (e.pointerId !== d.pid) return;
    if ((e.target as HTMLElement).closest?.('[data-ui]') && d.mode !== 'move' && d.mode !== 'handle') return;
    const b = d.base;
    if (d.mode === 'partition') {
      const dx = p.x - d.start.x, dy = p.y - d.start.y;
      const dir = Math.hypot(dx, dy) * cam.cam.z < 8 ? pdir : Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
      setPartPrev({ part: partitionAt(b, d.start, dir), dir });
      d.cur = b; return;
    }
    if (d.mode === 'room') {
      const s = snapPt(p);
      const x = Math.min(d.start.x, s.x), y = Math.min(d.start.y, s.y), w = Math.abs(s.x - d.start.x), h = Math.abs(s.y - d.start.y);
      const prev = { ...b, rooms: [...b.rooms.filter((r) => r.id !== '_new'), { id: '_new', name: { fi: '', en: '' }, x, y, w, h, floor: 'concrete' as const }] };
      d.cur = prev; setLive(prev);
    } else if (d.mode === 'wall') {
      const s = snapPt(p);
      const horiz = Math.abs(s.x - d.start.x) >= Math.abs(s.y - d.start.y);
      const x2 = horiz ? s.x : d.start.x, y2 = horiz ? d.start.y : s.y;
      const prev = { ...b, walls: [...b.walls.filter((w) => w.id !== '_new'), { id: '_new', x1: d.start.x, y1: d.start.y, x2, y2 }] };
      d.cur = prev; setLive(prev);
    } else if (d.mode === 'move' && d.sel) {
      const dx = p.x - d.start.x, dy = p.y - d.start.y;
      if (!d.cur && Math.hypot(dx, dy) * cam.cam.z < 4) return;
      d.cur = syncAnchors(followNet(b, followOpenings(b, moveSel(b, d.sel, dx, dy)))); setLive(d.cur);
    } else if (d.mode === 'handle' && d.sel && d.handle) {
      const next = dragHandle(b, d.sel, d.handle, p);
      // A blocked resize keeps the last width that fitted.
      if (next === b && d.sel.type === 'opening') return;
      d.cur = syncAnchors(followNet(b, followOpenings(b, next))); setLive(d.cur);
    }
  };

  const snapG = (v: number, ax: 'x' | 'y', exclude?: string) => snapVal(v, grid, edgeCoords(shown, ax, exclude), tol);

  function moveSel(b: Layout, s: Sel, dx: number, dy: number): Layout {
    if (s.type === 'room') {
      const r = b.rooms.find((x) => x.id === s.id)!;
      const nx = snapG(r.x + dx, 'x', r.id), ny = snapG(r.y + dy, 'y', r.id);
      // also try snapping the far edges
      const fx = snapG(r.x + r.w + dx, 'x', r.id) - r.w, fy = snapG(r.y + r.h + dy, 'y', r.id) - r.h;
      const ex = Math.abs(nx - (r.x + dx)) <= Math.abs(fx - (r.x + dx)) ? nx : fx;
      const ey = Math.abs(ny - (r.y + dy)) <= Math.abs(fy - (r.y + dy)) ? ny : fy;
      const mx = ex - r.x, my = ey - r.y;
      const inside = (x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
      return {
        ...b,
        rooms: b.rooms.map((x) => (x.id === r.id ? { ...x, x: ex, y: ey } : x)),
        controls: b.controls.map((c) => (inside(c.x, c.y) ? { ...c, x: c.x + mx, y: c.y + my } : c)),
        decor: b.decor.map((c) => (c.kind !== 'indicator' && inside(c.x, c.y) ? { ...c, x: c.x + mx, y: c.y + my } : c)),
        openings: b.openings.map((o) => (inside(o.x, o.y) ? { ...o, x: o.x + mx, y: o.y + my } : o)),
      };
    }
    const q = (v: number) => (grid ? Math.round(v / (GRID / 2)) * (GRID / 2) : Math.round(v));
    if (s.type === 'boundary' || s.type === 'edge') return b;
    if (s.type === 'control') {
      const cc = b.controls.find((x) => x.id === s.id);
      if (cc?.anchor) {
        const ap = CONTROL_KINDS[cc.kind].aperture ?? 0;
        const base = { ...b, openings: b.openings.filter((o) => o.owner !== cc.id) };
        const startPos = { x: cc.x + dx, y: cc.y + dy };
        const snap = snapToWall(base, startPos, { tol: WALL_SNAP_PX / cam.cam.z, step: 5, half: ap / 2 });
        if (!snap || apertureClash(base, snap.dir, snap.x, snap.y, ap || CONTROL_KINDS[cc.kind].w, cc.id)) return b;
        return mount(base, cc.id, { ...snap, side: cc.anchor.side });
      }
    }
    if (s.type === 'junction') { const j = b.net?.junctions.find((x) => x.id === s.id); return j ? moveJunction(b, s.id, { x: q(j.x + dx), y: q(j.y + dy) }) : b; }
    if (s.type === 'control') return { ...b, controls: b.controls.map((c) => (c.id === s.id ? { ...c, x: q(c.x + dx), y: q(c.y + dy) } : c)) };
    if (s.type === 'decor') return { ...b, decor: b.decor.map((c) => (c.id === s.id ? { ...c, x: q(c.x + dx), y: q(c.y + dy) } : c)) };
    if (s.type === 'wall') return { ...b, walls: b.walls.map((w) => (w.id === s.id ? { ...w, x1: q(w.x1 + dx), x2: q(w.x2 + dx), y1: q(w.y1 + dy), y2: q(w.y2 + dy) } : w)) };
    const o = b.openings.find((x) => x.id === s.id);
    if (!o || o.owner) return b;
    const mid = { x: (o.dir === 'h' ? o.x + o.len / 2 : o.x) + dx, y: (o.dir === 'h' ? o.y : o.y + o.len / 2) + dy };
    const snap = snapOpening(b, mid, o.len, WALL_SNAP_PX / cam.cam.z, o.id);
    setOpenGhost(snap);
    return !snap || snap.conflict ? b : placeOpening(b, o.id, snap);
  }

  function dragHandle(b: Layout, s: Sel, h: string, p: { x: number; y: number }): Layout {
    if (s.type === 'edge') {
      const g = grid ? GRID : 0;
      if (h.startsWith('b')) return moveBend(b, s.id, Number(h.slice(1)), p, g);
      if (h.startsWith('s')) return moveSegment(b, s.id, Number(h.slice(1)), p, g);
      if (h === 'ea' || h === 'eb') {
        const e = b.net?.edges.find((x) => x.id === s.id); if (!e) return b;
        const end = h === 'ea' ? 'a' : 'b';
        let to: import('../engine/types').Endpoint = { x: Math.round(p.x / 10) * 10, y: Math.round(p.y / 10) * 10 };
        let bd = SNAP_PX / cam.cam.z;
        for (const tg of targetsOf(b)) { const d = Math.hypot(tg.x - p.x, tg.y - p.y); if (d <= bd && tg.medium === e.medium && canJoin(b, tg.end, e.medium, e.id) === 'ok') { bd = d; to = tg.end; } }
        const r = reattach(b, s.id, end, to);
        return 'layout' in r ? r.layout : b;
      }
    }
    if (s.type === 'opening') {
      const o = b.openings.find((x) => x.id === s.id); if (!o) return b;
      const at = Math.round((o.dir === 'h' ? p.x : p.y) / 5) * 5;
      const from = o.dir === 'h' ? o.x : o.y, to = from + o.len;
      const [a, z] = h === 'oa' ? [Math.min(at, to - OPENING_MIN), to] : [from, Math.max(at, from + OPENING_MIN)];
      return spanOpening(b, o.id, a, z - a) ?? b;
    }
    if (s.type === 'room') {
      const r = b.rooms.find((x) => x.id === s.id)!;
      let x1 = r.x, y1 = r.y, x2 = r.x + r.w, y2 = r.y + r.h;
      const sx = snapG(p.x, 'x', r.id), sy = snapG(p.y, 'y', r.id);
      if (h.includes('w')) x1 = Math.min(sx, x2 - 40);
      if (h.includes('e')) x2 = Math.max(sx, x1 + 40);
      if (h.includes('n')) y1 = Math.min(sy, y2 - 40);
      if (h.includes('s')) y2 = Math.max(sy, y1 + 40);
      return { ...b, rooms: b.rooms.map((x) => (x.id === r.id ? { ...x, x: x1, y: y1, w: x2 - x1, h: y2 - y1 } : x)) };
    }
    if (s.type === 'boundary' && h === 'bwall') {
      const sb = sharedBoundaries(b).find((x) => x.key === s.id); const rg = wallRange(b, s.id);
      if (!sb || !rg) return b;
      // Snap against the layout as it was when the drag began, without the dragged wall's own position.
      // Using the live layout made the wall cling to its previous step, so the result depended on render timing.
      const ax = sb.dir === 'v' ? 'x' : 'y';
      const raw = snapVal(sb.dir === 'v' ? p.x : p.y, grid, edgeCoords(b, ax).filter((v) => v !== sb.c), tol);
      const pos = Math.min(rg.max, Math.max(rg.min, raw));
      const r = moveSharedWall(b, s.id, pos);
      return r.ok ? r.layout : b;
    }
    if (s.type === 'wall') {
      return { ...b, walls: b.walls.map((w) => {
        if (w.id !== s.id) return w;
        const sp = snapPt(p);
        const horiz = w.y1 === w.y2;
        return h === 'p1' ? (horiz ? { ...w, x1: sp.x } : { ...w, y1: sp.y }) : (horiz ? { ...w, x2: sp.x } : { ...w, y2: sp.y });
      }) };
    }
    if (s.type === 'decor' && h === 'se') {
      const d = b.decor.find((x) => x.id === s.id)!;
      const k = DECOR_KINDS[d.kind];
      const sw = d.rot === 90 || d.rot === 270;
      const lw = Math.max(10, Math.round((2 * Math.abs(sw ? p.y - d.y : p.x - d.x)) / 5) * 5), lh = Math.max(10, Math.round((2 * Math.abs(sw ? p.x - d.x : p.y - d.y)) / 5) * 5);
      void k;
      return { ...b, decor: b.decor.map((x) => (x.id === d.id ? { ...x, w: lw, h: lh } : x)) };
    }
    if (s.type === 'control' && h === 'len') {
      const c = b.controls.find((x) => x.id === s.id)!;
      const ang = (c.rot * Math.PI) / 180;
      const proj = (p.x - c.x) * Math.cos(ang) + (p.y - c.y) * Math.sin(ang);
      return { ...b, controls: b.controls.map((x) => (x.id === c.id ? { ...x, len: Math.max(40, Math.round((2 * proj) / 10) * 10) } : x)) };
    }
    return b;
  }

  const onDbl = (e: React.MouseEvent) => {
    if (wireMedium) { if (wiring.drawing) wiring.finishOpen(); return; }
    if (tool !== 'select') return;
    const h = hitOf(e.target); const p = world(e);
    if (h?.handle?.startsWith('b') && sel?.type === 'edge') { commit(removeBend(draft, sel.id, Number(h.handle.slice(1)))); return; }
    if (h?.type === 'edge') {
      const on = runAt(draft, p, null, 14 / cam.cam.z);
      if (on && on.edge.id === h.id) { commit(insertBend(draft, on.edge.id, on.seg, { x: Math.round(on.q.x / 10) * 10, y: Math.round(on.q.y / 10) * 10 })); setSel({ type: 'edge', id: on.edge.id }); }
    }
  };
  const onUp = (e: React.PointerEvent) => {
    if (wireMedium) { wiring.up(world(e), e.pointerId); return; }
    const d = drag.current;
    if (!d || e.pointerId !== d.pid) return;
    drag.current = null;
    const cur = d.cur;
    setLive(null);
    if (tool === 'select') setOpenGhost(null);
    if (d.mode === 'partition') {
      const pp = partPrev; setPartPrev(null);
      if (pp?.part) {
        const r = splitRoom(draft, pp.part);
        if (r.ok) { commit(r.layout); setSel({ type: 'room', id: r.newId }); setMsg({ kind: 'ok', text: t('Huone jaettu väliseinällä. Kumoa palauttaa sen.', 'Room split by a partition. Undo restores it.') }); }
        else setMsg({ kind: 'err', text: t('Väliseinä jättäisi liian pienen huoneen.', 'The partition would leave a room that is too small.') });
      } else setMsg({ kind: 'err', text: t('Väliseinän on kuljettava huoneen läpi, eikä osia saa jäädä alle 40 yksikön.', 'A partition runs right across a room, and neither part may be under 40 units.') });
      return;
    }
    if (!cur) return;
    if (d.mode === 'room') {
      const r = cur.rooms.find((x) => x.id === '_new');
      if (r && r.w >= 40 && r.h >= 40) {
        const id = uniqueId(draft, 'huone');
        const n = draft.rooms.length + 1;
        commit({ ...draft, rooms: [...draft.rooms, { ...r, id, name: { fi: `Huone ${n}`, en: `Room ${n}` } }] });
        setSel({ type: 'room', id }); setTool('select');
      }
    } else if (d.mode === 'wall') {
      const w = cur.walls.find((x) => x.id === '_new');
      if (w && Math.hypot(w.x2 - w.x1, w.y2 - w.y1) >= 20) {
        const id = uniqueId(draft, 'seina');
        const next = { ...draft, walls: [...draft.walls, { ...w, id }] }, settled = settleEdit(draft, next);
        commit(next);
        if (settled.walls.some((x) => x.id === id)) setSel({ type: 'wall', id });
        else { setSel(null); setMsg({ kind: 'ok', text: t('Seinä jakaa huoneen: molemmilla puolilla on nyt oma tila. Kumoa palauttaa yhden huoneen.', 'The wall divides the room: each side is now a space of its own. Undo restores one room.') }); }
      }
    } else if (JSON.stringify(cur) !== JSON.stringify(d.base)) commit(cur);
  };

  /* ----------------------------------- overlay ----------------------------------- */
  const z = cam.cam.z;
  const handleR = 6 / z;
  const s = Math.max(0.6, z < 0.5 ? 0.75 / z : 1 / z);
  /** The object whose two sides are shown: the one being placed, else the selected one. */
  const placed = useMemo(() => {
    if (!placingWall || place?.type !== 'control' || !wallGhost?.snap || !wallGhost.ok) return null;
    const g = wallGhost.snap, r = addControl(draft, place.kind, g.x, g.y, rotFor(g.dir, g.side));
    const next = mount(r.layout, r.id, g), c = next.controls.find((q) => q.id === r.id)!;
    return joinsSpaces(c) ? { layout: next, id: r.id } : null;
  }, [draft, placingWall, place, wallGhost?.ok, wallGhost?.snap?.x, wallGhost?.snap?.y, wallGhost?.snap?.dir, wallGhost?.snap?.side]); // eslint-disable-line react-hooks/exhaustive-deps
  const picked = sel?.type === 'control' && tool === 'select' ? shown.controls.find((c) => c.id === sel.id) : undefined;
  const linked = placed ?? (picked && (joinsSpaces(picked) || (isWallDevKind(picked.kind) && connOf(picked) === 'wall')) ? { layout: shown, id: picked.id } : null);
  const link = linked ? connectionOf(linked.layout, linked.layout.controls.find((c) => c.id === linked.id)!) : null;
  const issueTargets = useMemo(() => new Set(issues.map((i) => i.target)), [issues]);
  const overlay = (
    <g>
      {grid && (
        <g style={{ pointerEvents: 'none' }}>
          <defs><pattern id="edgrid" width={GRID * 4} height={GRID * 4} patternUnits="userSpaceOnUse"><path d={`M${GRID * 4} 0H0V${GRID * 4}`} fill="none" stroke={TEAL} strokeWidth={0.6} opacity={0.4} /><circle cx={0} cy={0} r={1.1} fill={TEAL} opacity={0.5} /></pattern></defs>
          <rect width={shown.world.w} height={shown.world.h} fill="url(#edgrid)" opacity={z > 0.5 ? 1 : 0.4} />
        </g>
      )}
      {shown.rooms.filter((r) => r.id !== '_new').map((r) => (
        <g key={r.id}>
          <rect data-hit="room" data-id={r.id} x={r.x} y={r.y} width={r.w} height={r.h} fill="transparent" stroke="transparent" strokeWidth={12} pointerEvents={tool === 'select' ? 'all' : 'none'} style={{ cursor: 'move' }} />
        </g>
      ))}
      {shown.rooms.filter((r) => r.id === '_new').map((r) => <rect key="n" x={r.x} y={r.y} width={r.w} height={r.h} fill="rgba(81,123,120,.15)" stroke={TEAL} strokeWidth={2 / z} strokeDasharray={`${6 / z} ${4 / z}`} />)}
      {shown.walls.filter((w) => w.id === '_new').map((w) => <line key="nw" x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke={TEAL} strokeWidth={8} opacity={0.5} />)}
      {shown.walls.filter((w) => w.id !== '_new').map((w) => <line key={w.id} data-hit="wall" data-id={w.id} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke="transparent" strokeWidth={16} pointerEvents={tool === 'select' ? 'stroke' : 'none'} style={{ cursor: 'move' }} />)}
      {shown.decor.map((d) => {
        const k = DECOR_KINDS[d.kind]; const sw = d.rot === 90 || d.rot === 270; const w = d.w ?? k.w, h = d.h ?? k.h;
        return <rect key={d.id} data-hit="decor" data-id={d.id} x={d.x - (sw ? h : w) / 2} y={d.y - (sw ? w : h) / 2} width={sw ? h : w} height={sw ? w : h} fill="transparent" pointerEvents={tool === 'select' ? 'all' : 'none'} style={{ cursor: 'move' }} />;
      })}
      {/* Below the objects, so that a device mounted on a shared wall can be picked. */}
      {tool === 'select' && sharedBoundaries(shown).map((sb) => (
        <line key={sb.key} data-hit="boundary" data-id={sb.key} x1={sb.dir === 'v' ? sb.c : sb.a} y1={sb.dir === 'v' ? sb.a : sb.c} x2={sb.dir === 'v' ? sb.c : sb.b} y2={sb.dir === 'v' ? sb.b : sb.c} stroke={sel?.type === 'boundary' && sel.id === sb.key ? AMBER : 'transparent'} strokeOpacity={0.55}  strokeWidth={sel?.type === 'boundary' && sel.id === sb.key ? 14 : 16} pointerEvents={sel?.type === 'boundary' && sel.id === sb.key ? 'none' : 'stroke'} style={{ cursor: 'pointer' }} strokeDasharray={sharedCut(shown, sb.key) ? '8 6' : undefined} />
      ))}
      {shown.controls.map((c) => {
        const b = controlBox(c);
        return (
          <g key={c.id}>
            <rect data-hit="control" data-id={c.id} x={c.x - b.w / 2 - 4} y={c.y - b.h / 2 - 4} width={b.w + 8} height={b.h + 8} fill="transparent" pointerEvents={tool === 'select' ? 'all' : 'none'} style={{ cursor: 'move' }} />
            {issueTargets.has(c.id) && <g transform={`translate(${c.x + b.w / 2} ${c.y - b.h / 2}) scale(${1 / z})`} style={{ pointerEvents: 'none' }}><circle r={8} fill="#b4452f" stroke="#fff6e3" strokeWidth={1.4} /><text y={4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff6e3" fontFamily="Georgia,serif">!</text></g>}
          </g>
        );
      })}
      {shown.rooms.filter((r) => issueTargets.has(r.id)).map((r) => <g key={'i' + r.id} transform={`translate(${r.x + r.w - 12 / z} ${r.y + 14 / z}) scale(${1 / z})`} style={{ pointerEvents: 'none' }}><circle r={8} fill="#b4452f" stroke="#fff6e3" strokeWidth={1.4} /><text y={4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff6e3" fontFamily="Georgia,serif">!</text></g>)}
      {shown.net && tool === 'select' && shown.net.edges.map((e) => (
        <path key={e.id} data-hit="edge" data-id={e.id} d={edgePoints(shown, e).map((q, i) => `${i ? 'L' : 'M'}${q.x} ${q.y}`).join('')} fill="none" stroke="transparent" strokeWidth={Math.max(14, 12 / z)} strokeLinejoin="round" pointerEvents="stroke" style={{ cursor: 'pointer' }} />
      ))}
      {shown.net && tool === 'select' && shown.net.junctions.map((j) => <circle key={j.id} data-hit="junction" data-id={j.id} cx={j.x} cy={j.y} r={Math.max(9, 9 / z)} fill="transparent" pointerEvents="all" style={{ cursor: 'move' }} />)}
      {sel?.type === 'edge' && tool === 'select' && (() => {
        const e = shown.net?.edges.find((x) => x.id === sel.id); if (!e) return null;
        const pts = edgePoints(shown, e);
        const hs = 5 / z;
        return (
          <g>
            {pts.slice(0, -1).map((a, i) => { const b = pts[i + 1]; const len = Math.hypot(b.x - a.x, b.y - a.y); if (len < 24 / z) return null; return <rect key={'s' + i} data-hit="handle" data-id={e.id} data-handle={`s${i}`} x={(a.x + b.x) / 2 - hs} y={(a.y + b.y) / 2 - hs} width={hs * 2} height={hs * 2} rx={hs} fill="#fff" stroke={TEAL} strokeWidth={1.4 / z} style={{ cursor: a.y === b.y ? 'ns-resize' : 'ew-resize' }} />; })}
            {e.bends.map((q, i) => <rect key={'b' + i} data-hit="handle" data-id={e.id} data-handle={`b${i}`} data-bend={i} x={q.x - hs} y={q.y - hs} width={hs * 2} height={hs * 2} fill={AMBER} stroke={INK} strokeWidth={1.2 / z} style={{ cursor: 'move' }} />)}
            {(['a', 'b'] as const).map((end) => { const ep = endpointPos(shown, e[end]); if (!ep) return null; return <circle key={end} data-hit="handle" data-id={e.id} data-handle={`e${end}`} cx={ep.x} cy={ep.y} r={hs * 1.3} fill={'x' in e[end] ? '#fff' : AMBER} stroke={INK} strokeWidth={1.4 / z} style={{ cursor: 'grab' }} />; })}
          </g>
        );
      })()}
      {shown.openings.filter((o) => !o.owner).map((o) => <rect key={o.id} data-hit="opening" data-id={o.id} x={o.dir === 'h' ? o.x : o.x - 8} y={o.dir === 'h' ? o.y - 8 : o.y} width={o.dir === 'h' ? o.len : 16} height={o.dir === 'h' ? 16 : o.len} fill="rgba(217,154,54,.18)" stroke={AMBER} strokeWidth={1 / z} pointerEvents={tool === 'select' ? 'all' : 'none'} style={{ cursor: 'move' }} />)}
      {openGhost && (tool === 'opening' || tool === 'select') && (() => {
        const o = openGhost; const col = o.conflict ? '#B4452F' : '#2f7d4f'; const h = o.dir === 'h';
        const m = lengthM(draft, o.len);
        return (
          <g style={{ pointerEvents: 'none' }} data-testid="opening-ghost" data-ok={o.conflict ? '0' : '1'} data-dir={o.dir} data-x={o.x} data-y={o.y} data-len={o.len}>
            <rect x={h ? o.x : o.x - 9} y={h ? o.y - 9 : o.y} width={h ? o.len : 18} height={h ? 18 : o.len} fill={col} fillOpacity={0.3} stroke={col} strokeWidth={2 / z} />
            {[0, o.len].map((d) => <line key={d} x1={h ? o.x + d : o.x - 14} y1={h ? o.y - 14 : o.y + d} x2={h ? o.x + d : o.x + 14} y2={h ? o.y + 14 : o.y + d} stroke={col} strokeWidth={2.5 / z} />)}
            {m !== null && <text x={h ? o.x + o.len / 2 : o.x + 18} y={h ? o.y - 18 : o.y + o.len / 2} textAnchor={h ? 'middle' : 'start'} fontSize={12 / z} fill={INK}>{fmtLen(m, lang)}</text>}
          </g>
        );
      })()}
      {placingWall && place?.type === 'control' && wallGhost && (() => {
        const sn = wallGhost.snap; if (!sn) return null;
        const k = CONTROL_KINDS[place.kind]; const ap = k.aperture ?? 0;
        const rot0 = rotFor(sn.dir, sn.side);
        const col = wallGhost.ok ? '#2f7d4f' : '#B4452F';
        return (
          <g style={{ pointerEvents: 'none' }} data-testid="wall-ghost" data-ok={wallGhost.ok ? '1' : '0'}>
            {ap > 0 && <line x1={sn.dir === 'h' ? sn.x - ap / 2 : sn.x} y1={sn.dir === 'h' ? sn.y : sn.y - ap / 2} x2={sn.dir === 'h' ? sn.x + ap / 2 : sn.x} y2={sn.dir === 'h' ? sn.y : sn.y + ap / 2} stroke={col} strokeWidth={10} strokeOpacity={0.45} strokeLinecap="butt" />}
            <g transform={`translate(${sn.x} ${sn.y}) rotate(${rot0})`} opacity={0.7}>
              <g transform={pose.mirror ? 'scale(-1 1)' : undefined}>
                <ControlSymbol kind={place.kind} si={0} n={k.states.length} len={k.w} lang={lang} stateLabel={k.states[0].label[lang]} />
              </g>
            </g>
            <circle cx={sn.x} cy={sn.y} r={5 / z} fill="none" stroke={col} strokeWidth={2 / z} />
          </g>
        );
      })()}
      {dims && <DimLabels layout={shown} lang={lang} z={z} />}
      {dims && <ScaleBar layout={shown} lang={lang} z={z} />}
      {tool === 'room' && live && (() => {
        const nr = live.rooms.find((r) => r.id === '_new'); if (!nr) return null;
        const sh = sharedWith(draft, nr);
        const clash = overlappingRooms(live).filter((q) => q.includes('_new'));
        return (
          <g style={{ pointerEvents: 'none' }} data-testid="room-snap-preview" data-rect={`${nr.x},${nr.y},${nr.w},${nr.h}`} data-shared={sh.length} data-overlap={clash.length}>
            {sh.map((q, i) => <line key={i} x1={q.dir === 'v' ? q.c : q.a} y1={q.dir === 'v' ? q.a : q.c} x2={q.dir === 'v' ? q.c : q.b} y2={q.dir === 'v' ? q.b : q.c} stroke="#2f7d4f" strokeWidth={9 / z} strokeOpacity={0.7} strokeLinecap="round" />)}
            {sh.map((q, i) => { const m = lengthM(draft, q.b - q.a); return <text key={`t${i}`} x={q.dir === 'v' ? q.c + 8 / z : (q.a + q.b) / 2} y={q.dir === 'v' ? (q.a + q.b) / 2 : q.c - 8 / z} fontSize={12 / z} fill="#2f7d4f" textAnchor={q.dir === 'v' ? 'start' : 'middle'}>{t('Yhteinen seinä', 'Shared wall')}{m === null ? '' : ` ${fmtLen(m, lang)}`}</text>; })}
            {clash.length > 0 && <rect x={nr.x} y={nr.y} width={nr.w} height={nr.h} fill="#B4452F" fillOpacity={0.18} stroke="#B4452F" strokeWidth={2 / z} />}
          </g>
        );
      })()}
      {tool === 'partition' && partPrev && (() => {
        const pp = partPrev.part; if (!pp) return null;
        const r = draft.rooms.find((q) => q.id === pp.room); if (!r) return null;
        const x1 = pp.dir === 'v' ? pp.at : r.x, y1 = pp.dir === 'v' ? r.y : pp.at, x2 = pp.dir === 'v' ? pp.at : r.x + r.w, y2 = pp.dir === 'v' ? r.y + r.h : pp.at;
        const a = pp.dir === 'v' ? pp.at - r.x : pp.at - r.y, b = pp.dir === 'v' ? r.x + r.w - pp.at : r.y + r.h - pp.at;
        const la = lengthM(draft, a), lb = lengthM(draft, b);
        return (
          <g style={{ pointerEvents: 'none' }} data-testid="partition-preview" data-at={pp.at} data-dir={pp.dir}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={AMBER} strokeWidth={8 / z} strokeOpacity={0.8} strokeDasharray={`${10 / z} ${6 / z}`} />
            {la !== null && lb !== null && <text x={(x1 + x2) / 2 + (pp.dir === 'v' ? 8 / z : 0)} y={(y1 + y2) / 2 - (pp.dir === 'h' ? 8 / z : 0)} fontSize={12 / z} fill={INK}>{fmtLen(la, lang)} | {fmtLen(lb, lang)}</text>}
          </g>
        );
      })()}
      {tool === 'calibrate' && calPts.map((q, i) => <circle key={i} cx={q.x} cy={q.y} r={6 / z} fill={AMBER} stroke={INK} strokeWidth={1.5 / z} style={{ pointerEvents: 'none' }} />)}
      {tool === 'calibrate' && calPts.length === 1 && ghost && <line x1={calPts[0].x} y1={calPts[0].y} x2={ghost.x} y2={ghost.y} stroke={AMBER} strokeWidth={2 / z} strokeDasharray={`${6 / z} ${4 / z}`} style={{ pointerEvents: 'none' }} />}
      {wiring.overlay}
      {volumes && <VolumeShade layout={shown} s={s} lang={lang} dim={!!linked} />}
      {linked && <ConnectionShade layout={linked.layout} id={linked.id} s={s} lang={lang} />}
      {sel && tool === 'select' && <SelectionMarks sel={sel} layout={shown} z={z} hr={handleR} />}
      {ghost && tool === 'place' && place && (
        <g transform={`translate(${ghost.x} ${ghost.y})`} opacity={0.55} style={{ pointerEvents: 'none' }}>
          {place.type === 'control'
            ? <ControlSymbol kind={place.kind} si={0} n={CONTROL_KINDS[place.kind].states.length} len={CONTROL_KINDS[place.kind].w} lang={lang} stateLabel={CONTROL_KINDS[place.kind].states[0].label[lang]} />
            : <DecorSymbol kind={place.kind} w={DECOR_KINDS[place.kind].w} h={DECOR_KINDS[place.kind].h} modes={shown.modes} lang={lang} />}
        </g>
      )}
      {ghost && (tool === 'room' || tool === 'wall') && !drag.current && <g transform={`translate(${ghost.x} ${ghost.y})`} style={{ pointerEvents: 'none' }}><circle r={5 / z} fill={AMBER} stroke={INK} strokeWidth={1 / z} /></g>}
    </g>
  );

  /* ------------------------------------- file ops ------------------------------------- */
  const doExport = () => {
    const rt = roundTrips(draft);
    if (!rt.ok) { setMsg({ kind: 'err', text: `${t('Vienti estettiin: tiedosto ei latautuisi takaisin samanlaisena', 'Export blocked: the file would not load back identically')}: ${rt.error}` }); return; }
    downloadText(exportJson(draft), `${(draft.name.fi || 'suoja').replace(/[^\wÅÄÖåäö-]+/g, '-')}.suoja.json`);
    setMsg({ kind: 'ok', text: t('Vietiin JSON-tiedostoon.', 'Exported to a JSON file.') });
  };
  const doImportText = (text: string) => {
    const r = importJson(text);
    if (!r.ok) { setMsg({ kind: 'err', text: `${t('Tuonti hylättiin, luonnos säilyi ennallaan', 'Import rejected, your draft is unchanged')}: ${lang === 'fi' ? r.error : `${r.error} (Finnish parser detail)`}` }); return; }
    const l = r.layout;
    const bundledIds = new Set(BUNDLED.map((b) => b.id));
    commit({ ...l, id: bundledIds.has(l.id) || l.id === draft.id ? newLayoutId() : l.id });
    setSel(null);
    setMsg({ kind: 'ok', text: t('Tuotu. Voit kumota tuonnin.', 'Imported. You can undo the import.') });
  };
  const storeFail = (err: string) => setMsg({ kind: 'err', text: `${t('Tallennus epäonnistui, aiempi tallennus säilyi ennallaan', 'Save failed, the previous save is unchanged')}: ${err}` });
  /** Save only if the stored copy provably loads again; never claim success otherwise. */
  const persistLayout = (l: Layout): boolean => {
    const r = putUser(l);
    if (!r.ok) { storeFail(r.error); return false; }
    if (!getUser(l.id)) { storeFail(t('tallennettu suoja ei latautunut uudelleen', 'the saved shelter did not load back')); return false; }
    return true;
  };
  const doSaveAs = () => {
    const name = clampText(saveName) || clampText(draft.name.fi);
    if (!textOk(name)) { setMsg({ kind: 'err', text: t(`Nimen pituus on 1 - ${LIMITS.text} merkkiä.`, `The name must be 1 to ${LIMITS.text} characters.`) }); return; }
    const copy = { ...clone(draft), id: newLayoutId(), name: { fi: name, en: name } };
    if (!persistLayout(copy)) return;
    setDraft(copy); setDialog(null); onSaved();
    setMsg({ kind: 'ok', text: t(`Tallennettu nimellä "${name}".`, `Saved as "${name}".`) });
  };
  const doSave = () => {
    const exists = listUser().some((u) => u.id === draft.id) && getUser(draft.id);
    if (!exists) { setSaveName(clampText(draft.name.fi)); setDialog('saveas'); return; }
    if (persistLayout(draft)) { onSaved(); setMsg({ kind: 'ok', text: t('Tallennettu.', 'Saved.') }); }
  };
  const errors = issues.filter((i) => i.sev === 'error').length;
  const tryPlay = () => {
    if (errors) { setTab('check'); setMsg({ kind: 'err', text: t(`Korjaa ${errors} virhettä ennen pelaamista.`, `Fix ${errors} error(s) before playing.`) }); return; }
    onPlay(clone(draft));
  };

  const toolBtn = (k: Tool, fi: string, en: string, icon: string) => (
    <button className={`tool ${tool === k ? 'on' : ''}`} aria-pressed={tool === k} onClick={() => { setTool(k); if (k !== 'place') setPlace(null); setGhost(null); setOpenGhost(null); setTouchPlace(false); }} title={t(fi, en)}><span aria-hidden="true">{icon}</span> {t(fi, en)}</button>
  );

  return (
    <div className="editor" data-testid="editor">
      <div className="etools" data-ui="1">
        <div className="grp">
          {toolBtn('select', 'Valitse', 'Select', '⌖')}{toolBtn('room', 'Huone', 'Room', '▭')}{toolBtn('wall', 'Seinä', 'Wall', '▬')}{toolBtn('partition', 'Väliseinä', 'Partition', '┃')}{toolBtn('opening', 'Aukko', 'Opening', '⊓')}
        </div>
        <div className="grp" role="group" aria-label={t('Yhteydet', 'Connections')}>
          {toolBtn('duct', 'Kanava', 'Duct', '≋')}{toolBtn('water', 'Vesiputki', 'Water pipe', '≈')}{toolBtn('sewer', 'Viemäri', 'Sewer', '⌇')}
        </div>
        <div className="grp">
          <button className={`tool ${grid ? 'on' : ''}`} aria-pressed={grid} onClick={() => setGrid(!grid)}>▦ {t('Ruudukko', 'Grid')}</button>
          <button className={`tool ${volumes ? 'on' : ''}`} aria-pressed={volumes} data-testid="volumes-toggle" onClick={() => setVolumes(!volumes)}>▨ {t('Tilajako', 'Volumes')}</button>
          <button className={`tool ${dims ? 'on' : ''}`} aria-pressed={dims} data-testid="dims-toggle" onClick={() => setDims(!dims)}>㎡ {t('Mitat', 'Dimensions')}</button>
          {toolBtn('calibrate', 'Kalibroi', 'Calibrate', '⟷')}
          <button className="tool" onClick={undo} disabled={!past.length} title="Ctrl+Z">↶ {t('Kumoa', 'Undo')}</button>
          <button className="tool" onClick={redo} disabled={!future.length} title="Ctrl+Y">↷ {t('Tee uudelleen', 'Redo')}</button>
        </div>
        <div className="grp">
          <button className="tool" onClick={rot} disabled={!sel || (sel.type !== 'control' && sel.type !== 'decor')} title="R">⟳ 90°</button>
          <button className="tool" onClick={dup} disabled={!sel || !['control', 'room', 'decor'].includes(sel.type)} title="Ctrl+D">⧉ {t('Kopioi', 'Duplicate')}</button>
          <button className="tool" onClick={remove} disabled={!sel} title="Del">✕ {t('Poista', 'Delete')}</button>
        </div>
        <div className="grp right">
          <div className="menuwrap">
            <button className="tool" onClick={() => setNewMenu(!newMenu)} aria-expanded={newMenu}>{t('Uusi', 'New')} ▾</button>
            {newMenu && (
              <div className="menu left" role="menu">
                <button className="mmain" role="menuitem" onClick={() => { setNewMenu(false); setDraft(blankLayout()); setPast([]); setFuture([]); setSel(null); setMsg({ kind: 'ok', text: t('Uusi tyhjä suoja.', 'New blank shelter.') }); }}><b>{t('Tyhjä', 'Blank')}</b></button>
                <div className="mh">{t('Kopioi esimerkki', 'Duplicate example')}</div>
                {BUNDLED.map((b) => <button key={b.id} className="mmain" role="menuitem" onClick={() => { setNewMenu(false); setDraft(editableCopy(b)); setPast([]); setFuture([]); setSel(null); }}><b>{b.name[lang]}</b></button>)}
              </div>
            )}
          </div>
          <button className="tool" onClick={doSave}>{t('Tallenna', 'Save')}</button>
          <button className="tool" onClick={() => { setSaveName(clampText(draft.name.fi)); setDialog('saveas'); }}>{t('Tallenna nimellä', 'Save as')}</button>
          <button className="tool" onClick={doExport}>{t('Vie', 'Export')}</button>
          <button className="tool" onClick={() => fileRef.current?.click()}>{t('Tuo', 'Import')}</button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden data-testid="import-file" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) doImportText(await f.text()); }} />
          <button className="tool" data-testid="catalogue-btn" onClick={() => setShowCat(true)}>{t('Katalogi', 'Catalogue')}</button>
          <button className="tool primary" onClick={tryPlay} data-testid="play-draft">▶ {t('Pelaa', 'Play')}</button>
        </div>
      </div>
      <div className="palette" data-ui="1" data-scroll="1" aria-label={t('Esinepaletti', 'Prop palette')}>
        {Object.entries(FAMILIES).sort((a, b) => a[1].order - b[1].order).map(([fid, fam]) => {
          const kinds = (Object.keys(CONTROL_KINDS) as ControlKind[]).filter((k) => CONTROL_KINDS[k].family === fid && !CONTROL_KINDS[k].legacy);
          if (!kinds.length) return null;
          return (
            <div key={fid} className="pfam" data-family={fid}>
              <span className="plabel">{fam.name[lang]}</span>
              <div className="pfam-tiles">
              {PRESETS.filter((pr) => kinds.includes(pr.kind)).map((pr) => (
                <button key={pr.id} className={`ptile ${tool === 'place' && place?.type === 'control' && place.preset === pr.id ? 'on' : ''}`} data-preset-kind={pr.kind} data-preset={pr.id} title={pr.desc[lang]} aria-label={pr.name[lang]}
                  onClick={() => { setTool('place'); setPlace({ type: 'control', kind: pr.kind, preset: pr.id }); setGhost(null); }}>
                  <KindPreview kind={pr.kind} si={1} lang={lang} size={0.62} />
                  <span>{pr.name[lang]}</span>
                </button>
              ))}
              {kinds.map((k) => {
                const sp = CONTROL_KINDS[k];
                return (
                  <button key={k} className={`ptile ${tool === 'place' && place?.type === 'control' && place.kind === k ? 'on' : ''}`} data-kind={k} title={`${sp.name[lang]} (${sp.code})`} aria-label={sp.name[lang]}
                    onClick={() => { setTool('place'); setPlace({ type: 'control', kind: k }); setGhost(null); }}>
                    <KindPreview kind={k} si={Math.min(1, sp.states.length - 1)} lang={lang} size={0.62} />
                    <span>{sp.name[lang]}{sp.readonly ? ' ◔' : ''}</span>
                  </button>
                );
              })}
              </div>
            </div>
          );
        })}
        <span className="plabel">{t('Kalusteet', 'Furniture')}</span>
        {(Object.keys(DECOR_KINDS) as DecorKind[]).filter((k) => k !== 'court' && k !== 'indicator' && !DECOR_KINDS[k].legacy).map((k) => {
          const sp = DECOR_KINDS[k]; const w = Math.min(sp.w, 110) + 10, h = Math.min(Math.max(sp.h, 24), 60) + 10;
          return (
            <button key={k} className={`ptile ${tool === 'place' && place?.type === 'decor' && place.kind === k ? 'on' : ''}`} data-kind={k} title={sp.name[lang]} aria-label={sp.name[lang]}
              onClick={() => { setTool('place'); setPlace({ type: 'decor', kind: k }); setGhost(null); }}>
              <svg viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`} width="52" height="38"><DecorSymbol kind={k} w={Math.min(sp.w, 100)} h={Math.min(sp.h, 50)} /></svg>
              <span>{sp.name[lang]}</span>
            </button>
          );
        })}
      </div>
      <div className="ework">
        <div className={`stage tool-${tool}`} ref={cam.setEl} tabIndex={0} data-testid="stage" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={onDbl}
          onPointerLeave={(e) => { if (!drag.current) { setGhost(null); if (e.pointerType !== 'touch') setOpenGhost(null); } }} style={{ cursor: tool === 'select' ? 'default' : 'crosshair' }}>
          <Scene layout={shown} run={null} lang={lang} cam={cam.cam} size={cam.size} fitZ={cam.fitZ} hover={null} setHover={() => {}} open={null} setOpen={() => {}} dragged={cam.dragged} worldOverlay={overlay} interactive={false} view={view} netDetail reducedMotion={reduced} netEdge={sel?.type === 'edge' ? sel.id : null} selected={sel?.type === 'control' ? sel.id : null} />
          <ViewToggle lang={lang} view={view} onChange={(v) => { setView(v); saveView(v); }} />
          <div className="zoombox" data-ui="1">
            <button onClick={() => cam.zoomAt(cam.size.w / 2, cam.size.h / 2, 1.3)} aria-label="+">+</button>
            <button onClick={() => cam.zoomAt(cam.size.w / 2, cam.size.h / 2, 1 / 1.3)} aria-label="−">−</button>
            <button onClick={cam.fit} aria-label={t('Sovita', 'Fit')}>⌂</button>
          </div>
          {placingWall && (
            <div className="wirebar placebar" data-ui="1" data-testid="placebar">
              <button onClick={() => setPose((q) => ({ ...q, axis: q.axis === 'h' ? 'v' : 'h' }))} title="R">⟳ 90° <small>R</small></button>
              <button onClick={() => setPose((q) => ({ ...q, rev: !q.rev }))} title="Shift+R">⇅ {t('Toinen puoli', 'Other side')} <small>⇧R</small></button>
              <button className={pose.mirror ? 'on' : ''} aria-pressed={pose.mirror} onClick={() => setPose((q) => ({ ...q, mirror: !q.mirror }))} title="M">⇄ {t('Peilaa', 'Mirror')}</button>
              {touchPlace && <button className="primary" data-testid="place-confirm" onClick={() => { if (place?.type === 'control' && wallGhost && placeWall(place.kind, wallGhost)) setTouchPlace(false); }}>✓ {t('Aseta', 'Place')}</button>}
            </div>
          )}
          {tool === 'opening' && (
            <div className="wirebar placebar" data-ui="1" data-testid="openingbar">
              <label>{t('Leveys', 'Width')} <input type="number" min={OPENING_MIN} max={OPENING_MAX} step={10} value={openW} data-testid="opening-new-width" style={{ width: 70 }}
                onChange={(e) => { const n = Math.round(Number(e.target.value)); if (n >= OPENING_MIN && n <= OPENING_MAX) { setOpenW(n); setOpenGhost(null); } }} /></label>
              {lengthM(draft, openW) !== null && <small>{fmtLen(lengthM(draft, openW) as number, lang)}</small>}
              {touchPlace && openGhost && <button className="primary" data-testid="place-confirm" onClick={() => placeAukko(openGhost)}>✓ {t('Aseta', 'Place')}</button>}
              <button onClick={() => { setTool('select'); setOpenGhost(null); setTouchPlace(false); }}>{t('Peruuta', 'Cancel')} <small>Esc</small></button>
            </div>
          )}
          {openGhost?.conflict && <div className="status err" role="status" data-ui="1" data-testid="opening-why">{openingWhy(openGhost)}</div>}
          {placingWall && wallGhost && !wallGhost.ok && wallGhost.why && <div className="status err" role="status" data-ui="1" data-testid="wall-why">{wallGhost.why}</div>}
          {wiring.barOpen && (
            <div className="wirebar" data-ui="1" data-testid="wirebar">
              <button onClick={wiring.finishOpen}>{t('Valmis', 'Done')}</button>
              <button onClick={wiring.undoWaypoint}>{t('Poista mutka', 'Remove bend')}</button>
              <button onClick={wiring.cancel}>{t('Peruuta', 'Cancel')}</button>
            </div>
          )}
          {wiring.hoverMsg && <div className="status err" role="status" data-ui="1" data-testid="wire-why">{wiring.hoverMsg}</div>}
          {msg && <div className={`status ${msg.kind}`} role="status" data-ui="1" data-testid="status">{msg.text}{msg.action && <button className="link" onClick={msg.action.run}>{msg.action.label}</button>}<button className="link" onClick={() => setMsg(null)} aria-label="x">✕</button></div>}
          {link && linked && (
            <div className="conncard" data-ui="1" role="status" data-testid="conn-card" data-connects={link.volumes.connects}>
              <b>{linked.id}</b> <span data-testid="conn-path">{link.path[lang]}</span><br /><span className={link.ok ? '' : 'warn'}>{link.status[lang]}</span>
              {link.fix && !placed && <p>{link.fix[lang]}</p>}
            </div>
          )}
          <div className="hintbar" data-ui="1">{tool === 'partition' ? t('Napsauta tai vedä huoneen sisällä: väliseinä kulkee huoneen läpi. R vaihtaa suunnan.', 'Click or drag inside a room: the partition runs right across it. R switches direction.')
            : tool === 'calibrate' ? t('Napsauta kaksi pistettä, joiden todellinen etäisyys tiedät.', 'Click two points whose real distance you know.')
            : tool === 'room' ? t('Vedä suorakulmio huoneeksi. Reunat tarttuvat viereisiin huoneisiin.', 'Drag a rectangle to draw a room. Edges snap to neighbouring rooms.')
            : tool === 'wall' ? t('Vedä seinäsegmentti.', 'Drag a wall segment.') : tool === 'opening' ? t('Vie osoitin seinälle: esikatselu seuraa sitä. Napsautus asettaa pysyvän kulkuaukon, Esc peruu.', 'Move over a wall: the preview follows it. Click to place a permanent passage, Esc cancels.')
            : wireMedium ? (wiring.drawing ? t('Vapauta portin päälle tai napsauta mutkat. Enter: päätä avoimeen, Backspace: poista mutka, Esc: peru.', 'Release on a port, or click waypoints. Enter: end open, Backspace: remove bend, Esc: cancel.') : t('Vedä vihreästä portista toiseen porttiin tai olemassa olevaan linjaan (haara).', 'Drag from a highlighted port to another port or onto an existing run (branch).'))
            : tool === 'place' ? t('Napsauta piirrosta asettaaksesi. Esc lopettaa.', 'Click the drawing to place. Esc to stop.') : t('Valitse, siirrä tai muuta kokoa. Pyörä lähentää.', 'Select, move or resize. Wheel zooms.')}</div>
        </div>
        <aside className="epanel" data-ui="1" data-scroll="1">
          <div className="ptabs" role="tablist">
            {([['props', 'Kohde', 'Object'], ['groups', 'Ryhmät', 'Groups'], ['lines', 'Linjat', 'Lines'], ['modes', 'Tilat', 'Modes'], ['challenges', 'Haasteet', 'Challenges'], ['check', 'Tarkistus', 'Check']] as const).map(([k, fi, en]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t(fi, en)}{k === 'check' && issues.length > 0 && <b className={errors ? 'badge err' : 'badge'}>{issues.length}</b>}</button>
            ))}
          </div>
          <div className="pbody">
            <label className="fld namefld"><span>{t('Suojan nimi', 'Shelter name')}</span>
              <input type="text" aria-label="shelter-name" maxLength={LIMITS.text} value={draft.name.fi} onChange={(e) => setDraft({ ...draft, name: { fi: e.target.value, en: e.target.value } })} onBlur={() => { /* name edits are autosaved, not undoable */ }} />
            </label>
            {tab === 'props' && <PropsPanel lang={lang} draft={draft} commit={commit} sel={sel} setSel={setSel} issues={issues} />}
            {tab === 'groups' && <GroupsPanel lang={lang} draft={draft} commit={commit} sel={sel} setSel={setSel} issues={issues} />}
            {tab === 'lines' && <LinesPanel lang={lang} draft={draft} commit={commit} sel={sel} setSel={setSel} issues={issues} />}
            {tab === 'modes' && <ModesPanel lang={lang} draft={draft} commit={commit} sel={sel} setSel={setSel} issues={issues} />}
            {tab === 'challenges' && <ChallengesPanel lang={lang} draft={draft} commit={commit} sel={sel} setSel={setSel} issues={issues} />}
            {tab === 'check' && <CheckPanel lang={lang} draft={draft} commit={commit} sel={sel} setSel={setSel} issues={issues} goMode={setTab} />}
          </div>
        </aside>
      </div>
      {calDlg && (
        <div className="modal" data-ui="1" role="dialog" aria-modal="true" aria-label={t('Kalibrointi', 'Calibration')} data-testid="calib-dialog">
          <form className="dlg" onSubmit={(e) => {
            e.preventDefault();
            const m = parseDecimal(calText); const r = m === null ? null : calibrate(draft, calDlg.a, calDlg.b, m);
            if (!r) { setMsg({ kind: 'err', text: t('Anna etäisyys metreinä, esim. 4,5.', 'Enter the distance in metres, e.g. 4.5.') }); return; }
            commit(r); setCalDlg(null); setTool('select'); setMsg({ kind: 'ok', text: t(`Mittakaava: ${String(r.scale).replace('.', ',')} m / yksikkö.`, `Scale: ${r.scale} m per unit.`) });
          }}>
            <h3>{t('Kalibrointi', 'Calibration')}</h3>
            <p className="muted">{t('Kuinka monta metriä valittujen pisteiden välinen etäisyys on?', 'How many metres is the distance between the two points?')}</p>
            <input autoFocus data-testid="calib-input" inputMode="decimal" value={calText} onChange={(e) => setCalText(e.target.value)} aria-label={t('Etäisyys metreinä', 'Distance in metres')} />
            <div className="btnrow"><button type="button" className="t" onClick={() => setCalDlg(null)}>{t('Peruuta', 'Cancel')}</button><button type="submit" className="t primary" data-testid="calib-ok">{t('Aseta mittakaava', 'Set scale')}</button></div>
          </form>
        </div>
      )}
      {pendingOrphan && (
        <div className="modal" role="alertdialog" aria-modal="true" data-testid="orphan-dialog" data-ui="1">
          <div className="modal-box">
            <h3>{t('Seinällä on kiinnitettyjä kohteita', 'Wall-mounted objects would lose their wall')}</h3>
            <p>{t('Tämä muutos poistaisi seinän, jossa nämä kohteet ovat kiinni:', 'This change removes the wall these objects are mounted on:')} <b>{pendingOrphan.ids.join(', ')}</b></p>
            <p className="muted">{t('Voit peruuttaa muutoksen tai irrottaa kohteet. Irrotetut kohteet jäävät paikalleen ratkaisemattomina, ja niiden aukko poistuu.', 'Cancel the change, or detach them. Detached objects stay in place as unresolved and their opening is removed.')}</p>
            <div className="btnrow">
              <button className="t" data-testid="orphan-cancel" onClick={() => setPendingOrphan(null)}>{t('Peruuta muutos', 'Cancel change')}</button>
              <button className="t danger" data-testid="orphan-detach" onClick={() => { const po = pendingOrphan; setPendingOrphan(null); apply(detach(po.next, po.ids)); }}>{t('Irrota ja jatka', 'Detach and continue')}</button>
            </div>
          </div>
        </div>
      )}
      {showCat && (
        <div className="modal" data-ui="1" role="dialog" aria-modal="true" aria-label={t('Laitekatalogi', 'Equipment catalogue')} onClick={() => setShowCat(false)}>
          <div className="modal-box wide" onClick={(e) => e.stopPropagation()} data-scroll="1">
            <Catalogue lang={lang} onClose={() => setShowCat(false)} onPick={(kind) => { setTool('place'); setPlace({ type: 'control', kind }); setGhost(null); setShowCat(false); }} />
          </div>
        </div>
      )}
      {dialog === 'saveas' && (
        <div className="modal" data-ui="1" role="dialog" aria-modal="true" aria-label={t('Tallenna nimellä', 'Save as')}>
          <form className="dlg" onSubmit={(e) => { e.preventDefault(); doSaveAs(); }}>
            <h3>{t('Tallenna nimellä', 'Save as')}</h3>
            <p className="muted">{t('Tallennus luo uuden oman suojan. Mukana tulevat esimerkit eivät muutu.', 'Saving creates a new shelter of your own. Bundled examples never change.')}</p>
            <input autoFocus type="text" maxLength={LIMITS.text} value={saveName} onChange={(e) => setSaveName(e.target.value)} aria-label={t('Nimi', 'Name')} data-testid="saveas-name" />
            <div className="btnrow"><button type="submit" className="t primary" data-testid="saveas-ok">{t('Tallenna', 'Save')}</button><button type="button" className="t" onClick={() => setDialog(null)}>{t('Peruuta', 'Cancel')}</button></div>
          </form>
        </div>
      )}
    </div>
  );
}

function downloadText(text: string, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function SelectionMarks({ sel, layout, z, hr }: { sel: Sel; layout: Layout; z: number; hr: number }) {
  const stroke = { fill: 'none', stroke: AMBER, strokeWidth: 2 / z, strokeDasharray: `${6 / z} ${3 / z}`, pointerEvents: 'none' as const };
  const H = (id: string, x: number, y: number, cur: string) => <rect key={id} data-hit="handle" data-id={sel.id} data-handle={id} x={x - hr} y={y - hr} width={hr * 2} height={hr * 2} fill={AMBER} stroke={INK} strokeWidth={1 / z} pointerEvents="all" style={{ cursor: cur }} />;
  if (sel.type === 'room') {
    const r = layout.rooms.find((x) => x.id === sel.id); if (!r) return null;
    const xs = [r.x, r.x + r.w / 2, r.x + r.w], ys = [r.y, r.y + r.h / 2, r.y + r.h];
    return (
      <g>
        <rect x={r.x - 3} y={r.y - 3} width={r.w + 6} height={r.h + 6} {...stroke} />
        {H('nw', xs[0], ys[0], 'nwse-resize')}{H('n', xs[1], ys[0], 'ns-resize')}{H('ne', xs[2], ys[0], 'nesw-resize')}
        {H('e', xs[2], ys[1], 'ew-resize')}{H('se', xs[2], ys[2], 'nwse-resize')}{H('s', xs[1], ys[2], 'ns-resize')}
        {H('sw', xs[0], ys[2], 'nesw-resize')}{H('w', xs[0], ys[1], 'ew-resize')}
      </g>
    );
  }
  if (sel.type === 'control') {
    const c = layout.controls.find((x) => x.id === sel.id); if (!c) return null;
    const b = controlBox(c);
    const k = CONTROL_KINDS[c.kind];
    const ang = (c.rot * Math.PI) / 180;
    const half = (c.len ?? k.w) / 2;
    return (
      <g>
        <rect x={c.x - b.w / 2 - 4} y={c.y - b.h / 2 - 4} width={b.w + 8} height={b.h + 8} rx={4} {...stroke} />
        {k.extendable && H('len', c.x + Math.cos(ang) * half, c.y + Math.sin(ang) * half, 'ew-resize')}
      </g>
    );
  }
  if (sel.type === 'decor') {
    const d = layout.decor.find((x) => x.id === sel.id); if (!d) return null;
    const k = DECOR_KINDS[d.kind]; const w = d.w ?? k.w, h = d.h ?? k.h; const sw = d.rot === 90 || d.rot === 270;
    const bw = sw ? h : w, bh = sw ? w : h;
    return (
      <g>
        <rect x={d.x - bw / 2 - 3} y={d.y - bh / 2 - 3} width={bw + 6} height={bh + 6} rx={3} {...stroke} />
        {k.resizable && d.rot % 180 === 0 && H('se', d.x + bw / 2, d.y + bh / 2, 'nwse-resize')}
      </g>
    );
  }
  if (sel.type === 'wall') {
    const w = layout.walls.find((x) => x.id === sel.id); if (!w) return null;
    return <g><line x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke={AMBER} strokeWidth={13} opacity={0.35} pointerEvents="none" />{H('p1', w.x1, w.y1, 'move')}{H('p2', w.x2, w.y2, 'move')}</g>;
  }
  if (sel.type === 'boundary') {
    const sb = sharedBoundaries(layout).find((x) => x.key === sel.id); if (!sb) return null;
    const mx = sb.dir === 'v' ? sb.c : (sb.a + sb.b) / 2, my = sb.dir === 'v' ? (sb.a + sb.b) / 2 : sb.c;
    return <g>{H('bwall', mx, my, sb.dir === 'v' ? 'ew-resize' : 'ns-resize')}</g>;
  }
  const o = layout.openings.find((x) => x.id === sel.id); if (!o) return null;
  const h = o.dir === 'h';
  return (
    <g>
      <rect x={h ? o.x - 3 : o.x - 11} y={h ? o.y - 11 : o.y - 3} width={h ? o.len + 6 : 22} height={h ? 22 : o.len + 6} {...stroke} />
      {!o.owner && H('oa', o.x, o.y, h ? 'ew-resize' : 'ns-resize')}{!o.owner && H('ob', h ? o.x + o.len : o.x, h ? o.y : o.y + o.len, h ? 'ew-resize' : 'ns-resize')}
    </g>
  );
}
