import { useEffect, useRef } from 'react';
import type { Layout } from '../engine/types';
import type { PowerState } from '../engine/engine';
import type { Cam } from './useCamera';

/**
 * Blackout layer. One SVG mask: a dark sheet above the scenery with soft holes for emergency lights, the backup
 * subset (only with the generator running), the selected object, and a cursor beam. The beam moves through refs and
 * requestAnimationFrame, so the scene never re-renders for pointer movement. The layer ignores pointer events.
 */
export function Darkness({ layout, power, cam, size, dark, selected }: {
  layout: Layout; power: PowerState; cam: Cam; size: { w: number; h: number }; dark: 'full' | 'reduced'; selected: { x: number; y: number } | null;
}) {
  const beam = useRef<SVGCircleElement>(null);
  const tgt = useRef<{ x: number; y: number } | null>(null);
  const camRef = useRef({ cam, size }); camRef.current = { cam, size };
  const on = power !== 'normal';

  useEffect(() => {
    if (!on) return;
    const svg = beam.current?.ownerSVGElement;
    const onMove = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t && t.closest && t.closest('[data-ui]')) return; // freeze at the last valid point over UI
      const r = svg?.getBoundingClientRect();
      if (!r || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      const { cam: c, size: s } = camRef.current;
      tgt.current = { x: c.cx + (e.clientX - r.left - s.w / 2) / c.z, y: c.cy + (e.clientY - r.top - s.h / 2) / c.z };
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });
    let raf = 0;
    const loop = () => {
      const b = beam.current; const t = tgt.current;
      if (b && t) { b.setAttribute('cx', String(t.x)); b.setAttribute('cy', String(t.y)); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerdown', onMove); cancelAnimationFrame(raf); };
  }, [on]);

  if (!on) return null;
  const { w, h } = layout.world;
  const pad = 3000;
  const z = Math.max(0.2, cam.z);
  // The beam keeps a readable screen radius across zoom levels.
  const beamR = Math.min(Math.max(70, 110 / z), 260);
  const lit = (layout.lights ?? []).filter((l) => !l.backup || power === 'partial');
  return (
    <g data-testid="darkness" data-power={power} style={{ pointerEvents: 'none' }}>
      <defs>
        <radialGradient id="beamG"><stop offset="0" stopColor="#000" stopOpacity="1" /><stop offset="0.55" stopColor="#000" stopOpacity="0.85" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
        <radialGradient id="poolG"><stop offset="0" stopColor="#000" stopOpacity="0.95" /><stop offset="0.6" stopColor="#000" stopOpacity="0.6" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
        <mask id="darkMask" maskUnits="userSpaceOnUse" x={-pad} y={-pad} width={w + pad * 2} height={h + pad * 2}>
          <rect x={-pad} y={-pad} width={w + pad * 2} height={h + pad * 2} fill="#fff" />
          {lit.map((l) => <circle key={l.id} cx={l.x} cy={l.y} r={l.r} fill="url(#poolG)" />)}
          {selected && <circle cx={selected.x} cy={selected.y} r={46} fill="url(#poolG)" />}
          <circle ref={beam} cx={-9999} cy={-9999} r={beamR} fill="url(#beamG)" />
        </mask>
      </defs>
      <rect x={-pad} y={-pad} width={w + pad * 2} height={h + pad * 2} fill="#0B0F14" opacity={dark === 'reduced' ? 0.5 : 0.86} mask="url(#darkMask)" />
      {lit.map((l) => <circle key={'g' + l.id} cx={l.x} cy={l.y} r={5} fill={l.backup ? '#FFE9A8' : '#FFD27A'} opacity={0.9} />)}
    </g>
  );
}
