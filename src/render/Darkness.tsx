import { useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';
import type { Layout } from '../engine/types';
import type { PowerState } from '../engine/engine';
import { FALLOFF_STOPS, beamRadius, fixedSources } from '../engine/lighting';
import type { Cam } from './useCamera';

/** Screen-space flashlight state shared by the renderer and the interaction layer. */
export interface Beam { sx: number; sy: number; on: boolean; has: boolean }
export const DARK_BOOST = { full: 1, reduced: 1.3 } as const;

/**
 * Blackout veil. Everything physical (architecture, furniture, equipment, labels, outlines) is drawn first and this
 * opaque veil is drawn over it with soft holes for each burning light and the flashlight. Where the veil is opaque the
 * scene underneath cannot be seen at all, and where a hole fades out the objects emerge gradually, so a partly lit
 * object is only partly visible. Controls are never drawn above the veil. The layer ignores pointer events.
 *
 * Falloff comes from engine/lighting.ts, the same numbers the interaction layer uses to decide what is inspectable.
 * The beam moves through refs and requestAnimationFrame, so the scene never re-renders for pointer movement.
 */
export function Darkness({ layout, power, camRef, sizeRef, beam, dark }: {
  layout: Layout; power: PowerState; camRef: MutableRefObject<Cam>; sizeRef: MutableRefObject<{ w: number; h: number }>; beam: MutableRefObject<Beam>; dark: 'full' | 'reduced';
}) {
  const hole = useRef<SVGCircleElement>(null);
  const glow = useRef<SVGCircleElement>(null);
  const on = power !== 'normal';
  const boost = DARK_BOOST[dark];

  useEffect(() => {
    if (!on) return;
    let raf = 0;
    const loop = () => {
      const b = beam.current, h = hole.current, g = glow.current;
      if (h && g) {
        if (b.has && b.on) {
          const c = camRef.current, s = sizeRef.current;
          const x = c.cx + (b.sx - s.w / 2) / c.z, y = c.cy + (b.sy - s.h / 2) / c.z;
          const r = String(beamRadius(c.z) * boost);
          for (const el of [h, g]) { el.setAttribute('cx', String(x)); el.setAttribute('cy', String(y)); el.setAttribute('r', r); el.style.display = ''; }
        } else { h.style.display = 'none'; g.style.display = 'none'; }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [on, boost, beam, camRef, sizeRef]);

  if (!on) return null;
  const { w, h } = layout.world;
  const pad = 3000;
  const lights = fixedSources(layout, power);
  const stops = (rgb: string, k: number) => FALLOFF_STOPS.map(([t, f]) => <stop key={t} offset={t} stopColor={rgb} stopOpacity={f * k} />);
  return (
    <g data-testid="darkness" data-power={power} data-dark={dark} style={{ pointerEvents: 'none' }}>
      <defs>
        <radialGradient id="dk-hole">{stops('#000', 1)}</radialGradient>
        <radialGradient id="dk-warm">{stops('#FFC873', 0.2)}</radialGradient>
        <radialGradient id="dk-cool">{stops('#DCE8FF', 0.12)}</radialGradient>
        <mask id="dk-mask" maskUnits="userSpaceOnUse" x={-pad} y={-pad} width={w + pad * 2} height={h + pad * 2}>
          <rect x={-pad} y={-pad} width={w + pad * 2} height={h + pad * 2} fill="#fff" />
          {lights.map((l, i) => <circle key={i} cx={l.x} cy={l.y} r={l.r * boost} fill="url(#dk-hole)" />)}
          <circle ref={hole} cx={-9999} cy={-9999} r={100} fill="url(#dk-hole)" style={{ display: 'none' }} />
        </mask>
      </defs>
      <rect x={-pad} y={-pad} width={w + pad * 2} height={h + pad * 2} fill="#04060A" mask="url(#dk-mask)" />
      {/* reduced darkness: the plan of the rooms stays faintly readable. No equipment, furniture, label or state is drawn here. */}
      {dark === 'reduced' && (
        <g fill="none" stroke="#8FA6BF" strokeWidth={3} opacity={0.32}>
          {layout.rooms.map((r) => <rect key={r.id} x={r.x} y={r.y} width={r.w} height={r.h} />)}
          {layout.walls.map((s) => <line key={s.id} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />)}
        </g>
      )}
      {lights.map((l, i) => <circle key={'w' + i} cx={l.x} cy={l.y} r={l.r * boost} fill="url(#dk-warm)" />)}
      <circle ref={glow} cx={-9999} cy={-9999} r={100} fill="url(#dk-cool)" style={{ display: 'none' }} />
      {(layout.lights ?? []).filter((l) => !l.backup || power === 'partial').map((l) => (
        <g key={'f' + l.id}><circle cx={l.x} cy={l.y} r={9} fill="#FFD27A" opacity={0.25} /><circle cx={l.x} cy={l.y} r={4} fill={l.backup ? '#FFF1C4' : '#FFE3A1'} /></g>
      ))}
    </g>
  );
}
