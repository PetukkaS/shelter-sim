import { useCallback, useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import type { Beam } from '../render/Darkness';
import type { Cam } from '../render/useCamera';
import { litControls, beamRadius } from '../engine/lighting';
import type { PowerState } from '../engine/engine';
import type { Layout } from '../engine/types';
import { DARK_BOOST } from '../render/Darkness';

const KEY_STEP = 28;

/**
 * Flashlight and visibility for the blackout.
 *  - pointer: the beam follows mouse, pen and touch inside the stage (touch: drag or tap to aim it)
 *  - keyboard: with the stage focused, `F` toggles the lamp and `L` toggles aiming it with the arrow keys / WASD
 *    (Shift moves faster). While aiming, those keys do not pan the camera.
 *  - visibility: `lit` is the set of objects the player can currently see; it is recomputed from the same lighting
 *    functions the renderer uses, a few times per second and whenever power or the lamp changes.
 */
export function useFlashlight(o: {
  stage: HTMLElement | null; layout: Layout; power: PowerState; dark: 'full' | 'reduced';
  camRef: MutableRefObject<Cam>; sizeRef: MutableRefObject<{ w: number; h: number }>;
}) {
  const beam = useRef<Beam>({ sx: 0, sy: 0, on: true, has: false });
  const [lampOn, setLampOn] = useState(true);
  const [aim, setAim] = useState(false);
  const [lit, setLit] = useState<Set<string> | null>(null);
  const dark = o.power !== 'normal';
  const ref = useRef({ ...o, lampOn }); ref.current = { ...o, lampOn };

  const compute = useCallback(() => {
    const r = ref.current;
    if (r.power === 'normal') { setLit((p) => (p === null ? p : null)); return; }
    const b = beam.current;
    const c = r.camRef.current, s = r.sizeRef.current;
    const src = b.on && b.has ? { x: c.cx + (b.sx - s.w / 2) / c.z, y: c.cy + (b.sy - s.h / 2) / c.z, r: beamRadius(c.z) * DARK_BOOST[r.dark] } : null;
    // Fixed lights are scaled by the same boost the renderer applies.
    const lay: Layout = r.dark === 'reduced' ? { ...r.layout, lights: (r.layout.lights ?? []).map((l) => ({ ...l, r: l.r * DARK_BOOST.reduced })) } : r.layout;
    const next = litControls(lay, r.power, src);
    setLit((prev) => (prev && prev.size === next.size && [...next].every((id) => prev.has(id)) ? prev : next));
  }, []);

  useEffect(() => { beam.current.on = lampOn; compute(); }, [lampOn, compute, o.power, o.dark, o.layout]);

  useEffect(() => {
    const el = o.stage;
    if (!el || !dark) return;
    const place = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t && t.closest && t.closest('[data-ui]')) return;
      const r = el.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      beam.current.sx = e.clientX - r.left; beam.current.sy = e.clientY - r.top; beam.current.has = true;
    };
    el.addEventListener('pointermove', place, { passive: true });
    el.addEventListener('pointerdown', place, { passive: true });
    const id = window.setInterval(compute, 90);
    return () => { el.removeEventListener('pointermove', place); el.removeEventListener('pointerdown', place); window.clearInterval(id); };
  }, [o.stage, dark, compute]);

  // Keyboard: F lamp, L aim mode, arrows/WASD move the beam while aiming. Captured before the camera sees the keys.
  const aimRef = useRef(aim); aimRef.current = aim;
  useEffect(() => {
    const el = o.stage;
    if (!el || !dark) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t || !el.contains(t) || t.closest('input,select,textarea')) return;
      const k = e.key.toLowerCase();
      if (k === 'f') { setLampOn((v) => !v); e.preventDefault(); e.stopPropagation(); return; }
      if (k === 'l') {
        setAim((v) => !v);
        if (!beam.current.has) { const s = ref.current.sizeRef.current; beam.current.sx = s.w / 2; beam.current.sy = s.h / 2; beam.current.has = true; }
        e.preventDefault(); e.stopPropagation(); return;
      }
      if (!aimRef.current) return;
      const step = KEY_STEP * (e.shiftKey ? 3 : 1);
      const s = ref.current.sizeRef.current;
      let dx = 0, dy = 0;
      if (k === 'arrowleft' || k === 'a') dx = -step; else if (k === 'arrowright' || k === 'd') dx = step;
      else if (k === 'arrowup' || k === 'w') dy = -step; else if (k === 'arrowdown' || k === 's') dy = step;
      else if (k === 'escape') { setAim(false); return; }
      else return;
      beam.current.sx = Math.min(s.w, Math.max(0, beam.current.sx + dx)); beam.current.sy = Math.min(s.h, Math.max(0, beam.current.sy + dy)); beam.current.has = true;
      e.preventDefault(); e.stopPropagation();
      compute();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [o.stage, dark, compute]);

  /** Aim the beam at a world point (used when a lit object takes focus, so focus never leaves the light). */
  const aimAtWorld = useCallback((x: number, y: number) => {
    const c = ref.current.camRef.current, s = ref.current.sizeRef.current;
    beam.current.sx = (x - c.cx) * c.z + s.w / 2; beam.current.sy = (y - c.cy) * c.z + s.h / 2; beam.current.has = true;
  }, []);
  return { beam, lampOn, setLampOn, aim, setAim, lit, aimAtWorld, recompute: compute };
}
