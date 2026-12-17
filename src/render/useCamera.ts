import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DWELL_MS as DWELL, EDGE_SPEED, edgeFactor, edgeMoving, idleEdge, stepEdge } from './edgePan';
import type { EdgeState } from './edgePan';

export interface Cam { cx: number; cy: number; z: number }
export interface CamOpts {
  world: { w: number; h: number };
  /** Region to frame when fitting and to confine panning to. Defaults to the whole world. */
  view?: { x: number; y: number; w: number; h: number };
  edgePan: boolean;
  /** Paused while dialogs are open or the pointer is over UI. */
  paused: boolean;
  reduced: boolean;
  dragButtons?: number[];
  touchPan?: boolean;
}

const MAX_ZOOM = 8;

export function useCamera(o: CamOpts) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [cam, setCamState] = useState<Cam>({ cx: o.world.w / 2, cy: o.world.h / 2, z: 1 });
  const camRef = useRef(cam);
  const sizeRef = useRef(size);
  const optRef = useRef(o);
  optRef.current = o;
  const wasFit = useRef(true);
  const dragged = useRef(false);

  const viewOf = () => optRef.current.view ?? { x: 0, y: 0, w: optRef.current.world.w, h: optRef.current.world.h };
  const fitOf = () => { const v = viewOf(); const s = sizeRef.current; return Math.min(s.w / v.w, s.h / v.h) * 0.97; };
  const vk = o.view ? `${o.view.x},${o.view.y},${o.view.w},${o.view.h}` : '';
  const fitZ = useMemo(() => { const v = o.view ?? { w: o.world.w, h: o.world.h }; return Math.min(size.w / v.w, size.h / v.h) * 0.97; }, [size, o.world.w, o.world.h, vk]); // eslint-disable-line react-hooks/exhaustive-deps

  const clampCam = useCallback((c: Cam): Cam => {
    const v = optRef.current.view ?? { x: 0, y: 0, w: optRef.current.world.w, h: optRef.current.world.h };
    const s = sizeRef.current;
    const fz = Math.min(s.w / v.w, s.h / v.h) * 0.97;
    const z = Math.min(Math.max(c.z, fz), fz * MAX_ZOOM);
    const vw = s.w / z, vh = s.h / z;
    const cx = vw >= v.w ? v.x + v.w / 2 : Math.min(Math.max(c.cx, v.x + vw / 2), v.x + v.w - vw / 2);
    const cy = vh >= v.h ? v.y + v.h / 2 : Math.min(Math.max(c.cy, v.y + vh / 2), v.y + v.h - vh / 2);
    return { cx, cy, z };
  }, []);

  const setCam = useCallback((c: Cam | ((p: Cam) => Cam)) => {
    const next = clampCam(typeof c === 'function' ? c(camRef.current) : c);
    camRef.current = next;
    setCamState(next);
  }, [clampCam]);

  const fit = useCallback(() => {
    const v = optRef.current.view ?? { x: 0, y: 0, w: optRef.current.world.w, h: optRef.current.world.h };
    const s = sizeRef.current;
    wasFit.current = true;
    setCam({ cx: v.x + v.w / 2, cy: v.y + v.h / 2, z: Math.min(s.w / v.w, s.h / v.h) * 0.97 });
  }, [setCam]);

  // Resize tracking; keep fitted view fitted.
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const s = { w: Math.max(100, r.width), h: Math.max(100, r.height) };
      sizeRef.current = s;
      setSize(s);
      if (wasFit.current) fit(); else setCam((c) => c);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el, fit, setCam]);

  // New world => refit.
  useEffect(() => { fit(); }, [o.world.w, o.world.h, vk, fit]);

  const zoomAt = useCallback((px: number, py: number, factor: number) => {
    setCam((c) => {
      const s = sizeRef.current;
      const wx = c.cx + (px - s.w / 2) / c.z, wy = c.cy + (py - s.h / 2) / c.z;
      const z = c.z * factor;
      const fz = fitOf();
      const zc = Math.min(Math.max(z, fz), fz * MAX_ZOOM);
      wasFit.current = zc <= fz * 1.001;
      return { z: zc, cx: wx - (px - s.w / 2) / zc, cy: wy - (py - s.h / 2) / zc };
    });
  }, [setCam]);

  const panBy = useCallback((dx: number, dy: number) => {
    wasFit.current = false;
    setCam((c) => ({ ...c, cx: c.cx + dx / c.z, cy: c.cy + dy / c.z }));
  }, [setCam]);

  const centerOn = useCallback((x: number, y: number, zoomTo?: number) => {
    wasFit.current = false;
    const fz = fitOf();
    setCam((c) => ({ cx: x, cy: y, z: Math.max(c.z, zoomTo ? fz * zoomTo : c.z) }));
  }, [setCam]);

  const toWorld = useCallback((clientX: number, clientY: number) => {
    const r = el?.getBoundingClientRect();
    const c = camRef.current, s = sizeRef.current;
    const px = clientX - (r?.left ?? 0), py = clientY - (r?.top ?? 0);
    return { x: c.cx + (px - s.w / 2) / c.z, y: c.cy + (py - s.h / 2) / c.z };
  }, [el]);

  // Pointer, wheel, keyboard.
  useEffect(() => {
    if (!el) return;
    const ptrs = new Map<number, { x: number; y: number }>();
    let drag: { x: number; y: number; moved: boolean; id: number } | null = null;
    let pinch: { d: number } | null = null;
    // edge pan state
    let dwellT = 0; let pend = { x: 0, y: 0 }; let st: EdgeState = idleEdge(); let raf = 0; let last = 0;

    /** Always a hard stop: no glide, no pending dwell, no queued frame. */
    const stopEdge = () => { window.clearTimeout(dwellT); dwellT = 0; st = idleEdge(); if (raf) { cancelAnimationFrame(raf); raf = 0; } };
    const loop = (t: number) => {
      raf = 0;
      const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
      last = t;
      st = stepEdge(st, dt, optRef.current.reduced);
      // Only touch React state when the camera really moves.
      if (edgeMoving(st)) panBy(st.vx * dt, st.vy * dt);
      if (st.tx !== 0 || st.ty !== 0) raf = requestAnimationFrame(loop);
    };
    const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } };

    const onMove = (e: PointerEvent) => {
      const o2 = optRef.current;
      if (ptrs.has(e.pointerId)) {
        const prev = ptrs.get(e.pointerId)!;
        ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (ptrs.size === 2) {
          const [a, b] = [...ptrs.values()];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          const r = el.getBoundingClientRect();
          if (pinch && d > 0) zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, d / pinch.d);
          pinch = { d };
          dragged.current = true;
          return;
        }
        if (drag && drag.id === e.pointerId) {
          const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
          if (!drag.moved && Math.hypot(dx, dy) > 6) { drag.moved = true; dragged.current = true; try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
          if (drag.moved) { panBy(-(e.clientX - prev.x), -(e.clientY - prev.y)); }
        }
        return;
      }
      if (e.pointerType !== 'mouse') return;
      // Edge pan: only mouse, only when zoomed, only with the pointer over drawing (not UI).
      const r = el.getBoundingClientRect();
      const overUi = (e.target as HTMLElement | null)?.closest?.('[data-ui]');
      const fz = fitOf();
      const zoomed = camRef.current.z > fz * 1.02;
      if (!o2.edgePan || o2.paused || overUi || !zoomed) { stopEdge(); return; }
      const px = e.clientX - r.left, py = e.clientY - r.top;
      const f = edgeFactor(px, py, r.width, r.height);
      if (!f.x && !f.y) { stopEdge(); return; }
      const tgt = { x: f.x * EDGE_SPEED, y: f.y * EDGE_SPEED };
      pend = tgt;
      if (st.tx !== 0 || st.ty !== 0) { st = { ...st, tx: tgt.x, ty: tgt.y }; return; }
      if (!dwellT) dwellT = window.setTimeout(() => { dwellT = 0; st = { ...st, tx: pend.x, ty: pend.y }; kick(); }, DWELL);
    };
    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('[data-ui]')) { stopEdge(); return; }
      stopEdge();
      dragged.current = false;
      const o2 = optRef.current;
      const btns = o2.dragButtons ?? [0, 1];
      const touchOk = e.pointerType === 'touch' ? o2.touchPan !== false : btns.includes(e.button);
      if (e.pointerType === 'touch' || btns.includes(e.button)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) }; drag = null; }
      else if (touchOk) drag = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
    };
    const onUp = (e: PointerEvent) => {
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (drag && drag.id === e.pointerId) drag = null;
      try { el.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    };
    const onLeave = () => stopEdge();
    const onHide = () => { if (document.hidden) stopEdge(); };
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('[data-scroll]')) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
    };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input,select,textarea')) return;
      const step = 90;
      const s = sizeRef.current;
      const k = e.key;
      if (k === 'ArrowLeft' || k === 'a') panBy(-step, 0);
      else if (k === 'ArrowRight' || k === 'd') panBy(step, 0);
      else if (k === 'ArrowUp' || k === 'w') panBy(0, -step);
      else if (k === 'ArrowDown' || k === 's') panBy(0, step);
      else if (k === '+' || k === '=') zoomAt(s.w / 2, s.h / 2, 1.25);
      else if (k === '-' || k === '_') zoomAt(s.w / 2, s.h / 2, 0.8);
      else if (k === '0' || k === 'Home') fit();
      else return;
      e.preventDefault();
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('keydown', onKey);
    window.addEventListener('blur', onLeave);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      stopEdge();
      window.removeEventListener('blur', onLeave); document.removeEventListener('visibilitychange', onHide); if (raf) cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp); el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('pointerleave', onLeave); el.removeEventListener('wheel', onWheel);
      el.removeEventListener('keydown', onKey);
    };
  }, [el, panBy, zoomAt, fit]);

  // Cancel edge pan the moment the host pauses it (dialogs, UI interaction).
  useEffect(() => { if (o.paused && el) el.dispatchEvent(new PointerEvent('pointerleave')); }, [o.paused, el]);

  return { cam, size, fitZ, fit, zoomAt, panBy, centerOn, toWorld, setEl, dragged, zoomed: cam.z > fitZ * 1.02 };
}
