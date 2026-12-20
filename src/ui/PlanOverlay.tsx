import type { Lang, Layout } from '../engine/types';
import { fmtArea, fmtLen, fmtVolume, isCalibrated, lengthM, roomDims, spaceDims, spaceOf } from '../engine/plan';
import { AMBER, INK } from '../render/palette';

const pillW = (s: string) => s.length * 6.4 + 12;

/** Mitat: area and volume per logical room (once, on its largest cell) and per free cell, opening widths, all in world space. */
export function DimLabels({ layout, lang, z }: { layout: Layout; lang: Lang; z: number }) {
  if (!isCalibrated(layout)) return null;
  const k = 1 / z;
  const items: { key: string; x: number; y: number; text: string }[] = [];
  const fit = (opts: string[], wUnits: number) => opts.find((o) => o && pillW(o) <= wUnits * z - 6) ?? '';
  const done = new Set<string>();
  for (const r of layout.rooms) {
    const sp = spaceOf(layout, r.id);
    if (sp) {
      if (done.has(sp.id)) continue; done.add(sp.id);
      const cells = sp.cells.map((id) => layout.rooms.find((q) => q.id === id)).filter((q): q is NonNullable<typeof q> => !!q);
      const big = cells.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
      const d = spaceDims(layout, sp);
      const a = d.area === null ? '' : fmtArea(d.area, lang), v = d.volume === null ? '' : ` · ${fmtVolume(d.volume, lang)}`;
      items.push({ key: sp.id, x: big.x + big.w / 2, y: big.y + big.h / 2, text: fit([`${sp.name[lang]}: ${a}${v}`, `${a}${v}`, a], big.w) });
    } else {
      const d = roomDims(layout, r);
      const a = d.area === null ? '' : fmtArea(d.area, lang), v = d.volume === null ? '' : ` · ${fmtVolume(d.volume, lang)}`;
      items.push({ key: r.id, x: r.x + r.w / 2, y: r.y + r.h / 2, text: fit([`${a}${v}`, a], r.w) });
    }
  }
  return (
    <g data-testid="dim-layer" style={{ pointerEvents: 'none' }}>
      {items.filter((i) => i.text).map((i) => (
        <g key={i.key} transform={`translate(${i.x} ${i.y}) scale(${k})`} data-dim={i.key}>
          <rect x={-pillW(i.text) / 2} y={-9} width={pillW(i.text)} height={18} rx={9} fill="#FBF6E8" stroke={INK} strokeWidth={1} opacity={0.92} />
          <text textAnchor="middle" y={4} fontSize={11} fill={INK} fontFamily="ui-monospace, monospace">{i.text}</text>
        </g>
      ))}
      {layout.openings.map((o) => {
        const m = lengthM(layout, o.len); if (m === null) return null;
        const cx = o.dir === 'h' ? o.x + o.len / 2 : o.x, cy = o.dir === 'h' ? o.y : o.y + o.len / 2;
        const text = `${fmtLen(m, lang)}${o.h ? ` × ${fmtLen(o.h, lang)}` : ''}`;
        if (o.len * z < pillW(text) * 0.6) return null;
        return (
          <g key={o.id} transform={`translate(${cx} ${cy + (o.dir === 'h' ? -16 * k : 0)}) scale(${k})`} data-dim={`op:${o.id}`}>
            <rect x={(o.dir === 'v' ? 8 : -pillW(text) / 2)} y={-8} width={pillW(text)} height={16} rx={8} fill="#FBF6E8" stroke={AMBER} strokeWidth={1} opacity={0.92} />
            <text x={o.dir === 'v' ? 8 + pillW(text) / 2 : 0} textAnchor="middle" y={3.5} fontSize={10} fill={INK} fontFamily="ui-monospace, monospace">{text}</text>
          </g>
        );
      })}
    </g>
  );
}

/** Scale bar: drawn only for a calibrated plan. Length is a round number of metres near 120 screen pixels. */
export function ScaleBar({ layout, lang, z }: { layout: Layout; lang: Lang; z: number }) {
  if (!isCalibrated(layout)) return null;
  const s = layout.scale as number;
  const target = 120 / z * s; // metres for ~120 px
  const steps = [0.5, 1, 2, 5, 10, 20, 50];
  const m = steps.reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a));
  const len = m / s;
  const x = 20 / z, y = layout.world.h - 20 / z;
  return (
    <g data-testid="scale-bar" data-metres={m} style={{ pointerEvents: 'none' }}>
      <line x1={x} y1={y} x2={x + len} y2={y} stroke={INK} strokeWidth={3 / z} />
      <line x1={x} y1={y - 5 / z} x2={x} y2={y + 5 / z} stroke={INK} strokeWidth={2 / z} />
      <line x1={x + len} y1={y - 5 / z} x2={x + len} y2={y + 5 / z} stroke={INK} strokeWidth={2 / z} />
      <text x={x + len / 2} y={y - 8 / z} textAnchor="middle" fontSize={12 / z} fill={INK} fontFamily="ui-monospace, monospace">{fmtLen(m, lang).replace(/,00|\.00/, '')}</text>
    </g>
  );
}
