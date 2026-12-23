/** World-space room shading of v1.8: atmospheric volumes, occupant density, CO2 and the two sides of a wall object. */
import type { Lang, Layout, Run } from '../engine/types';
import { zoneGraph } from '../engine/zones';
import type { Zone } from '../engine/zones';
import { occupancyReadings } from '../engine/occupancy';
import { co2Readings } from '../engine/co2';
import { fmtNum } from '../engine/plan';
import { controlBox } from '../engine/geometry';
import { INK, MONO } from '../render/palette';
import { connectionOf } from './connection';
import { L, fmtPpm } from './format';

export const ZONE_COLOURS = ['#4F8F8B', '#C08A2E', '#7C6AA8', '#8A9A3B', '#B0604A', '#4A76A8', '#A55F86', '#6E7F69'];
export const DENSITY_RGB = '140, 74, 31';
export const CO2_RGB = '91, 58, 134';
/** Fixed tops of the two scales, so a shade always means the same value. */
export const DENSITY_TOP = 2;
export const CO2_TOP = 5000;
export const densityAlpha = (perM2: number): number => (perM2 > 0 ? 0.1 + 0.5 * Math.min(1, perM2 / DENSITY_TOP) : 0);
export const co2Alpha = (ppm: number, outdoor: number): number => 0.04 + 0.56 * Math.min(1, Math.max(0, (ppm - outdoor) / Math.max(1, CO2_TOP - outdoor)));

const cellsOf = (l: Layout, z: Zone) => z.cells.map((c) => l.rooms.find((q) => q.id === c)!);

/** A place in the volume where a label of this half size covers no equipment. */
export function freeSpot(layout: Layout, z: Zone, hw: number, hh: number): { x: number; y: number } {
  const r = cellsOf(layout, z).reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
  const boxes = layout.controls.map((c) => { const b = controlBox(c); return { x: c.x, y: c.y + b.lcy, w: b.w / 2 + 4, h: b.h / 2 + 4 }; });
  for (const fy of [0.5, 0.7, 0.3, 0.85, 0.15]) for (const fx of [0.5, 0.3, 0.7, 0.15, 0.85]) {
    const x = r.x + r.w * fx, y = r.y + r.h * fy;
    if (!boxes.some((b) => Math.abs(b.x - x) < b.w + hw && Math.abs(b.y - y) < b.h + hh)) return { x, y };
  }
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

function Pill({ at, s, text, id, testid, width }: { at: { x: number; y: number }; s: number; text: string; id: string; testid: string; width?: number }) {
  const w = width ?? Math.max(30, text.length * 7.4 + 12);
  return (
    <g transform={`translate(${at.x} ${at.y}) scale(${s})`} data-zone-label={id}>
      <rect x={-w / 2} y={-10} width={w} height={20} rx={4} fill="#FBF6E8" stroke={INK} strokeWidth={0.9} opacity={0.96} />
      <text textAnchor="middle" y={4.2} fontSize={11.5} fontWeight={700} fill={INK} fontFamily={MONO} data-testid={testid}>{text}</text>
    </g>
  );
}

/** Every independent atmospheric volume in its own quiet colour, numbered. `dim` fades them when a device is selected. */
export function VolumeShade({ layout, s, lang, dim }: { layout: Layout; s: number; lang: Lang; dim?: boolean }) {
  const g = zoneGraph(layout);
  return (
    <g data-testid="zones-layer">
      {g.zones.map((z, i) => cellsOf(layout, z).map((r) => (
        <rect key={r.id} data-volume={z.id} x={r.x} y={r.y} width={r.w} height={r.h} fill={ZONE_COLOURS[i % ZONE_COLOURS.length]} fillOpacity={dim ? 0.1 : 0.3} style={{ mixBlendMode: 'multiply' }} />
      )))}
      {!dim && g.zones.map((z, i) => <Pill key={z.id} at={freeSpot(layout, z, 16 * s, 11 * s)} s={s} id={z.id} testid={`zone-no-${z.id}`} text={z.cells.length > 1 ? `${i + 1} · ${L(lang, 'yhdistetty', 'merged')}` : String(i + 1)} />)}
    </g>
  );
}

/** The volumes on the two sides of a wall object, outlined, with their names. */
export function ConnectionShade({ layout, id, s, lang }: { layout: Layout; id: string; s: number; lang: Lang }) {
  const c = layout.controls.find((x) => x.id === id);
  if (!c) return null;
  const { volumes, ok } = connectionOf(layout, c);
  const g = zoneGraph(layout);
  const sides = [volumes.front, volumes.back];
  const same = volumes.front?.id === volumes.back?.id;
  return (
    <g data-testid="connection-shade" data-connects={volumes.connects} style={{ pointerEvents: 'none' }}>
      {sides.map((side, k) => {
        if (!side || side.kind === 'outside' || (k === 1 && same)) return null;
        const z = g.zones.find((q) => q.id === side.id); if (!z) return null;
        const col = !ok ? '#B4452F' : k === 0 ? '#2F7D74' : '#B9781B';
        return (
          <g key={k} data-side={k === 0 ? 'front' : 'back'} data-volume={z.id}>
            {cellsOf(layout, z).map((r) => <rect key={r.id} x={r.x + 7} y={r.y + 7} width={Math.max(0, r.w - 14)} height={Math.max(0, r.h - 14)} fill={col} fillOpacity={0.18} stroke={col} strokeWidth={3 * s} strokeDasharray={k === 1 ? `${9 * s} ${5 * s}` : undefined} />)}
            <Pill at={freeSpot(layout, z, 50 * s, 12 * s)} s={s} id={z.id} testid={`side-${k === 0 ? 'front' : 'back'}`} text={z.name[lang]} />
          </g>
        );
      })}
      <circle cx={c.x} cy={c.y} r={36} fill="none" stroke={ok ? '#2F7D74' : '#B4452F'} strokeWidth={2.5 * s} />
    </g>
  );
}

export function DensityShade({ layout, run, lang, s }: { layout: Layout; run: Run; lang: Lang; s: number }) {
  const g = zoneGraph(layout), rooms = occupancyReadings(layout, run).rooms;
  return (
    <g data-testid="density-layer">
      {g.zones.map((z) => {
        const q = rooms.find((r) => r.id === z.id)!, d = q.area > 0 ? q.occupants / q.area : 0;
        return cellsOf(layout, z).map((r) => <rect key={r.id} data-density-tint={z.id} data-value={d.toFixed(3)} x={r.x} y={r.y} width={r.w} height={r.h} fill={`rgb(${DENSITY_RGB})`} fillOpacity={densityAlpha(d)} style={{ mixBlendMode: 'multiply' }} />);
      })}
      {g.zones.map((z) => {
        const q = rooms.find((r) => r.id === z.id)!, d = q.area > 0 ? q.occupants / q.area : 0;
        return <Pill key={z.id} at={freeSpot(layout, z, 36 * s, 11 * s)} s={s} id={z.id} testid={`zone-density-${z.id}`} text={`${fmtNum(d, lang, 2)}/m²`} />;
      })}
    </g>
  );
}

/** CO2 as one hue of growing strength with the reading printed. A layout without a drawn network is one volume. */
export function Co2Shade({ layout, run, lang, s, compact }: { layout: Layout; run: Run; lang: Lang; s: number; /** Small screens: the number alone, the legend and summary carry the unit. */ compact?: boolean }) {
  const g = zoneGraph(layout), read = co2Readings(layout, run);
  if (!read) return null;
  const single = !layout.net;
  const ppmOf = (z: Zone) => (single ? read.rooms[0]?.ppm : read.rooms.find((r) => r.id === z.id)?.ppm) ?? read.outdoorPpm;
  return (
    <g data-testid="co2-layer" data-lumped={single ? '1' : undefined}>
      {g.zones.map((z) => cellsOf(layout, z).map((r) => <rect key={r.id} data-co2-tint={z.id} data-ppm={ppmOf(z).toFixed(1)} x={r.x} y={r.y} width={r.w} height={r.h} fill={`rgb(${CO2_RGB})`} fillOpacity={co2Alpha(ppmOf(z), read.outdoorPpm)} style={{ mixBlendMode: 'multiply' }} />))}
      {(single ? g.zones.slice(0, 1) : g.zones).map((z) => <Pill key={z.id} at={freeSpot(layout, z, (compact ? 24 : 40) * s, 11 * s)} s={s} id={z.id} testid={`zone-co2-${z.id}`} width={compact ? 46 : 78} text={compact ? fmtPpm(ppmOf(z), lang) : `${fmtPpm(ppmOf(z), lang)} ppm`} />)}
    </g>
  );
}
