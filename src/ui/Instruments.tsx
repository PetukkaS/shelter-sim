import type { Lang, Layout, Run } from '../engine/types';
import { hasSim, T_MAX, T_MIN, trendOf } from '../engine/physics';
import type { Trend } from '../engine/physics';
import { PA_PER_UNIT, referencePa, roomReadings } from '../engine/atmosphere';
import { INK, MONO } from '../render/palette';
import { tr } from '../i18n';

/**
 * Temperature and differential pressure. Restrained analogue dials in the manual's paper-and-ink style.
 * The pressure dial is in Pa. They show the simulated environment only: they never read equipment positions, mode requirements or the card.
 * Scales are relative and illustrative (see docs/SIMULATION.md).
 */
const A0 = -120, A1 = 120; // dial sweep in degrees from straight up
const R = 40;
const pt = (a: number, r: number) => [Math.sin((a * Math.PI) / 180) * r, -Math.cos((a * Math.PI) / 180) * r] as const;
const arc = (a0: number, a1: number, r: number) => { const [x0, y0] = pt(a0, r), [x1, y1] = pt(a1, r); return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; };

interface DialProps {
  id: string; title: string; sub: string; value: number; lo: number; hi: number; major: number; minor: number; label: (v: number) => string;
  reading: string; trend: Trend; trendText: string; zero?: number; note?: string;
}
function Dial(p: DialProps) {
  const ang = (v: number) => A0 + ((Math.min(p.hi, Math.max(p.lo, v)) - p.lo) / (p.hi - p.lo)) * (A1 - A0);
  const ticks: { v: number; major: boolean }[] = [];
  for (let v = p.lo; v <= p.hi + 1e-9; v += p.minor) ticks.push({ v: Math.round(v * 1000) / 1000, major: Math.abs(((v - p.lo) / p.major) - Math.round((v - p.lo) / p.major)) < 1e-6 });
  const needle = ang(p.value);
  return (
    <figure className="dial" data-testid={`dial-${p.id}`} data-value={p.value.toFixed(3)} role="meter" aria-label={`${p.title}: ${p.reading}`} aria-valuemin={p.lo} aria-valuemax={p.hi} aria-valuenow={Math.round(p.value * 100) / 100}>
      <svg viewBox="-56 -52 112 104" aria-hidden="true">
        <circle r={51} fill="#EFE5CB" stroke={INK} strokeWidth={1.6} /><circle r={47} fill="#FBF6E6" stroke={INK} strokeWidth={0.6} />
        <path d={arc(A0, A1, R + 3)} fill="none" stroke={INK} strokeWidth={0.7} />
        {ticks.map((t) => { const a = ang(t.v); const [x0, y0] = pt(a, R + 3), [x1, y1] = pt(a, R - (t.major ? 6 : 3)); return <path key={t.v} d={`M${x0} ${y0}L${x1} ${y1}`} stroke={INK} strokeWidth={t.major ? 1.3 : 0.55} />; })}
        {ticks.filter((t) => t.major).map((t) => { const [x, y] = pt(ang(t.v), R - 14); return <text key={t.v} x={x} y={y + 2.6} textAnchor="middle" fontFamily={MONO} fontSize={7} fill={INK}>{p.label(t.v)}</text>; })}
        {p.zero !== undefined && (() => { const [x0, y0] = pt(ang(p.zero), R + 3), [x1, y1] = pt(ang(p.zero), R + 8); return <path d={`M${x0} ${y0}L${x1} ${y1}`} stroke={INK} strokeWidth={2.2} />; })()}
        <g className="needle" style={{ transform: `rotate(${needle}deg)` }}>
          <path d="M-1.6 6L0 -38L1.6 6Z" fill={INK} /><path d="M0 6V12" stroke={INK} strokeWidth={2.2} />
        </g>
        <circle r={3.4} fill="#EFE5CB" stroke={INK} strokeWidth={1} />
        <rect x={-19} y={26} width={38} height={13} rx={2} fill="#F5EFDC" stroke={INK} strokeWidth={0.7} />
        <text y={35.4} x={-4} textAnchor="middle" fontFamily={MONO} fontSize={8.4} fontWeight={700} fill={INK}>{p.reading}</text>
        <text y={35.4} x={13} textAnchor="middle" fontFamily={MONO} fontSize={9} fill={INK} data-testid={`trend-${p.id}`} data-trend={p.trend}>{p.trend > 0 ? '▲' : p.trend < 0 ? '▼' : '•'}</text>
      </svg>
      <figcaption><span>{p.title}</span><small>{p.trendText}</small>{p.note && <small data-testid={`dial-note-${p.id}`}>{p.note}</small>}</figcaption>
    </figure>
  );
}

export function Instruments({ layout, run, lang }: { layout: Layout; run: Run; lang: Lang }) {
  if (!hasSim(layout) || !run.env) return null;
  const tr0 = trendOf(layout, run);
  const tt = (t: Trend) => (t > 0 ? tr(lang, 'rising') : t < 0 ? tr(lang, 'falling') : tr(lang, 'steady'));
  const T = run.env.T;
  // Actual pressure of the reference (largest) room. `env.p` is the same value in units of 100 Pa, limited to a range.
  const pa = run.air ? referencePa(layout, run.air) : run.env.p * PA_PER_UNIT;
  const shown = Math.round(pa) || 0;
  const rooms = roomReadings(layout, run);
  const ref = rooms.length > 1 ? rooms.reduce((a, b) => (b.volume > a.volume ? b : a)) : null;
  return (
    <aside className="instr" data-ui="1" data-testid="instruments" aria-label={tr(lang, 'instruments')}>
      <Dial id="pressure" title={tr(lang, 'pressure')} sub="Pa" value={pa} lo={-50} hi={150} major={50} minor={10} zero={0}
        label={(v) => String(Math.round(v))} reading={`${shown > 0 ? '+' : ''}${shown}`} trend={tr0.p} trendText={`Pa · ${tt(tr0.p)}`} note={ref?.name[lang]} />
      <Dial id="temperature" title={tr(lang, 'temperature')} sub="°C" value={T} lo={T_MIN} hi={T_MAX} major={5} minor={1}
        label={(v) => String(Math.round(v))} reading={`${T.toFixed(1)}`} trend={tr0.T} trendText={tt(tr0.T)} />
    </aside>
  );
}
