/** Environmental history as one small SVG line chart (v1.8). The record itself is the engine's bounded one. */
import { memo, useMemo, useState } from 'react';
import type { Lang, Layout, Run } from '../engine/types';
import { clearHistory, historySeries } from '../engine/history';
import type { HistoryKey } from '../engine/history';
import { zoneGraph } from '../engine/zones';
import { fmtNum } from '../engine/plan';
import { L, fmtElapsed, niceAxis, seriesTrend } from './format';

const KEYS: { id: HistoryKey; fi: string; en: string; unit: [string, string]; least: number; step: number; digits: number }[] = [
  { id: 'co2', fi: 'CO₂', en: 'CO₂', unit: ['ppm', 'ppm'], least: 50, step: 2, digits: 0 },
  { id: 'pressure', fi: 'Paine', en: 'Pressure', unit: ['Pa', 'Pa'], least: 5, step: 0.5, digits: 1 },
  { id: 'flow', fi: 'Ilmavirta', en: 'Airflow', unit: ['l/s', 'l/s'], least: 5, step: 0.5, digits: 0 },
  { id: 'occupants', fi: 'Henkilöt', en: 'People', unit: ['hlö', 'persons'], least: 4, step: 0, digits: 0 },
];
const W = 320, H = 170, ML = 44, MR = 8, MT = 8, MB = 24;

interface ChartProps { points: { t: number; v: number }[]; least: number; digits: number; unit: string; lang: Lang; title: string }
export const Chart = memo(function Chart({ points, least, digits, unit, lang, title }: ChartProps) {
  const [at, setAt] = useState<number | null>(null);
  if (!points.length) return <p className="dnote" data-testid="chart-empty">{L(lang, 'Ei vielä tietoja.', 'No data yet.')}</p>;
  const t0 = points[0].t, t1 = Math.max(points[points.length - 1].t, t0 + 1);
  const y = niceAxis(Math.min(...points.map((p) => p.v)), Math.max(...points.map((p) => p.v)), least);
  const px = (t: number) => ML + ((t - t0) / (t1 - t0)) * (W - ML - MR);
  const py = (v: number) => MT + (1 - (v - y.lo) / (y.hi - y.lo)) * (H - MT - MB);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${px(p.t).toFixed(1)} ${py(p.v).toFixed(1)}`).join('');
  const i = at === null ? null : Math.min(at, points.length - 1);
  const hit = i === null ? null : points[i];
  const near = (clientX: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect(), t = t0 + ((((clientX - r.left) / r.width) * W - ML) / (W - ML - MR)) * (t1 - t0);
    let best = 0;
    for (let k = 1; k < points.length; k++) if (Math.abs(points[k].t - t) < Math.abs(points[best].t - t)) best = k;
    setAt(best);
  };
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} data-testid="chart" data-points={points.length} role="img" tabIndex={0}
        aria-label={`${title} (${unit}), ${fmtElapsed(t0 * 1000)}–${fmtElapsed(t1 * 1000)}`}
        onPointerMove={(e) => near(e.clientX, e.currentTarget)} onPointerDown={(e) => near(e.clientX, e.currentTarget)} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setAt(null); }}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); setAt(Math.max(0, Math.min(points.length - 1, (i ?? points.length - 1) + (e.key === 'ArrowLeft' ? -1 : 1)))); } else if (e.key === 'Escape') setAt(null); }}>
        {y.ticks.map((v) => <g key={v}><path d={`M${ML} ${py(v)}H${W - MR}`} stroke="#302F2B" strokeOpacity={0.14} /><text x={ML - 5} y={py(v) + 3.5} textAnchor="end" className="tick">{fmtNum(v, lang, y.digits)}</text></g>)}
        <path d={`M${ML} ${MT}V${H - MB}H${W - MR}`} fill="none" stroke="#302F2B" strokeWidth={1} />
        {[0, 0.5, 1].map((f) => <text key={f} x={ML + f * (W - ML - MR)} y={H - 8} textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'} className="tick">{fmtElapsed((t0 + f * (t1 - t0)) * 1000)}</text>)}
        <text x={3} y={MT + 4} className="tick unit">{unit}</text>
        {points.length > 1 && <path d={d} fill="none" stroke="#2E5E73" strokeWidth={1.8} strokeLinejoin="round" data-testid="chart-line" />}
        {(points.length === 1 ? [points[0]] : [points[points.length - 1]]).map((p) => <circle key="last" cx={px(p.t)} cy={py(p.v)} r={2.8} fill="#2E5E73" />)}
        {hit && <g data-testid="chart-cursor"><path d={`M${px(hit.t)} ${MT}V${H - MB}`} stroke="#B4452F" strokeWidth={1} /><circle cx={px(hit.t)} cy={py(hit.v)} r={3.6} fill="#FBF6E8" stroke="#B4452F" strokeWidth={1.6} /></g>}
      </svg>
      <figcaption data-testid="chart-readout">{hit ? `${fmtElapsed(hit.t * 1000)} · ${fmtNum(hit.v, lang, digits)} ${unit}` : L(lang, 'Osoita kuvaajaa nähdäksesi arvon.', 'Point at the chart to read a value.')}</figcaption>
    </figure>
  );
});

export function HistoryPanel({ layout, run, lang, room, setRoom, onReset }: { layout: Layout; run: Run; lang: Lang; room: string; setRoom: (id: string) => void; onReset: () => void }) {
  const [key, setKey] = useState<HistoryKey>('co2');
  const spec = KEYS.find((k) => k.id === key)!;
  // A layout without a drawn network has a single recorded volume.
  const rooms = layout.net ? zoneGraph(layout).zones : [];
  const zone = rooms.some((z) => z.id === room) ? room : '';
  const series = useMemo(() => historySeries(layout, run, key, zone || undefined), [layout, run.history, key, zone]); // eslint-disable-line react-hooks/exhaustive-deps
  // The present value, computed the same way as a sample.
  const present = historySeries(layout, clearHistory(layout, run), key, zone || undefined).points[0];
  const now = present?.v ?? null;
  const trend = now === null ? 0 : seriesTrend(series.points, now, spec.step);
  const unit = spec.unit[lang === 'fi' ? 0 : 1];
  const title = spec[lang];
  return (
    <div data-testid="history-panel" data-key={key} data-room={zone || 'all'}>
      <div className="seggroup" role="group" aria-label={L(lang, 'Suure', 'Quantity')}>
        {KEYS.map((k) => <button key={k.id} data-testid={`hist-${k.id}`} className={key === k.id ? 'on' : ''} aria-pressed={key === k.id} onClick={() => setKey(k.id)}>{k[lang]}</button>)}
      </div>
      {rooms.length > 0 && (
        <select className="histroom" data-testid="hist-room" aria-label={L(lang, 'Tila', 'Space')} value={zone} onChange={(e) => setRoom(e.target.value)}>
          <option value="">{L(lang, 'Koko suoja', 'Whole shelter')}</option>
          {rooms.map((z) => <option key={z.id} value={z.id}>{z.name[lang]}</option>)}
        </select>
      )}
      <p className="now"><b data-testid="hist-now">{now === null ? '–' : `${fmtNum(now, lang, spec.digits)} ${unit}`}</b> <span data-testid="hist-trend" data-trend={trend}>{trend > 0 ? `▲ ${L(lang, 'nousee', 'rising')}` : trend < 0 ? `▼ ${L(lang, 'laskee', 'falling')}` : `• ${L(lang, 'vakaa', 'steady')}`}</span></p>
      <Chart key={`${key}/${zone}`} points={series.points} least={spec.least} digits={spec.digits} unit={unit} lang={lang} title={title} />
      {!zone && <p className="dnote">{key === 'co2' || key === 'pressure' ? L(lang, 'Tilavuudella painotettu keskiarvo.', 'Volume-weighted mean.') : key === 'flow' ? L(lang, 'Suojaan tuleva ulkoilma.', 'Outdoor air entering the shelter.') : L(lang, 'Kaikki henkilöt.', 'Everybody.')}</p>}
      {zone && key === 'flow' && <p className="dnote">{L(lang, 'Tilaan virtaava ilma.', 'Air flowing into the space.')}</p>}
      <div className="dbtns"><button data-testid="hist-reset" onClick={onReset}>{L(lang, 'Nollaa historia', 'Reset history')}</button></div>
    </div>
  );
}
