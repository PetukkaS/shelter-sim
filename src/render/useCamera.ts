import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface Cam { cx: number; cy: number; z: number }
export interface CamOpts {
  world: { w: number; h: number };
  edgePan: boolean;
  /** Paused while dialogs are open or the pointer is over UI. */
  paused: boolean;
  reduced: boolean;
  dragButtons?: number[];
  touchPan?: boolean;
}

const MAX_ZOOM = 8;
const EDGE = 56;
const DWELL = 380;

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

  const fitZ = useMemo(() => Math.min(size.w / o.world.w, size.h / o.world.h) * 0.97, [size, o.world.w, o.world.h]);

  const clampCam = useCallback((c: Cam): Cam => {
    const { world } = optRef.current;
    const s = sizeRef.current;
    const fz = Math.min(s.w / world.w, s.h / world.h) * 0.97;
    const z = Math.min(Math.max(c.z, fz), fz * MAX_ZOOM);
    const vw = s.w / z, vh = s.h / z;
    const cx = vw >= world.w ? world.w / 2 : Math.min(Math.max(c.cx, vw / 2), world.w - vw / 2);
    const cy = vh >= world.h ? world.h / 2 : Math.min(Math.max(c.cy, vh / 2), world.h - vh / 2);
    return { cx, cy, z };
  }, []);

  const setCam = useCallback((c: Cam | ((p: Cam) => Cam)) => {
    const next = clampCam(typeof c === 'function' ? c(camRef.current) : c);
    camRef.current = next;
    setCamState(next);
  }, [clampCam]);

  const fit = useCallback(() => {
    const { world } = optRef.current;
    const s = sizeRef.current;
    wasFit.current = true;
    setCam({ cx: world.w / 2, cy: world.h / 2, z: Math.min(s.w / world.w, s.h / world.h) * 0.97 });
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
  useEffect(() => { fit(); }, [o.world.w, o.world.h, fit]);

  const zoomAt = useCallback((px: number, py: number, factor: number) => {
    setCam((c) => {
      const s = sizeRef.current;
      const wx = c.cx + (px - s.w / 2) / c.z, wy = c.cy + (py - s.h / 2) / c.z;
      const z = c.z * factor;
      const fz = Math.min(s.w / optRef.current.world.w, s.h / optRef.current.world.h) * 0.97;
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
    const s = sizeRef.current;
    const fz = Math.min(s.w / optRef.current.world.w, s.h / optRef.current.world.h) * 0.97;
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
    let dwellT = 0; let pend = { x: 0, y: 0 }; let vx = 0, vy = 0; let target = { x: 0, y: 0 }; let raf = 0; let last = 0; let active = false;

    const stopEdge = (hard = false) => { window.clearTimeout(dwellT); dwellT = 0; target = { x: 0, y: 0 }; active = false; if (hard) { vx = 0; vy = 0; } };
    const loop = (t: number) => {
      raf = 0;
      const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
      last = t;
      const k = optRef.current.reduced ? 1 : 1 - Math.exp(-dt * 9);
      vx += (target.x - vx) * k; vy += (target.y - vy) * k;
      if (Math.abs(vx) > 0.5 || Math.abs(vy) > 0.5) panBy(vx * dt, vy * dt);
      if (active || Math.abs(vx) > 1 || Math.abs(vy) > 1) raf = requestAnimationFrame(loop);
      else { vx = 0; vy = 0; }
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
      const s = sizeRef.current;
      const fz = Math.min(s.w / o2.world.w, s.h / o2.world.h) * 0.97;
      const zoomed = camRef.current.z > fz * 1.02;
      if (!o2.edgePan || o2.paused || overUi || !zoomed) { stopEdge(!!overUi || o2.paused); return; }
      const px = e.clientX - r.left, py = e.clientY - r.top;
      const ex = px < EDGE ? -(1 - px / EDGE) : px > r.width - EDGE ? 1 - (r.width - px) / EDGE : 0;
      const ey = py < EDGE ? -(1 - py / EDGE) : py > r.height - EDGE ? 1 - (r.height - py) / EDGE : 0;
      if (!ex && !ey) { stopEdge(); return; }
      const speed = 520;
      const tgt = { x: ex * speed, y: ey * speed };
      pend = tgt;
      if (active) { target = tgt; return; }
      if (!dwellT) dwellT = window.setTimeout(() => { dwellT = 0; active = true; target = pend; kick(); }, DWELL);
    };
    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('[data-ui]')) { stopEdge(true); return; }
      stopEdge(true);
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
    const onLeave = () => stopEdge(true);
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
    return () => {
      stopEdge(); if (raf) cancelAnimationFrame(raf);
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
