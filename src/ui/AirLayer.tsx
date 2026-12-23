import { useMemo, useState } from 'react';
import type { Lang, Layout, Run } from '../engine/types';
import { EXTERIOR, MARKER_STOPS, linkFlux, markerColour, markerEnabled, passage, pct, simulateMarker, zoneGraph } from '../engine/zones';
import type { Link } from '../engine/zones';
import { fmtNum } from '../engine/plan';
import { linkFlows } from '../engine/atmosphere';
import { INK, TEAL } from '../render/palette';

const L = (lang: Lang, fi: string, en: string) => (lang === 'fi' ? fi : en);

/** Neutral connection mark: two small opposed chevrons for an open two-way passage, a bar for a closed one, one arrow for a one-way device. */
function LinkMark({ k, open, s }: { k: Link; open: boolean; s: number }) {
  const r = 9 * s;
  return (
    <g transform={`translate(${k.x} ${k.y})`} data-link={k.id} data-open={open ? '1' : '0'} data-kind={k.kind} data-oneway={k.oneWay ? '1' : '0'}>
      <circle r={r} fill="#FBF6E8" stroke={INK} strokeWidth={1.2 * s} opacity={0.95} />
      {!open && <path d={`M${-r * 0.55} 0H${r * 0.55}`} stroke="#B4452F" strokeWidth={2.4 * s} strokeLinecap="round" />}
      {open && !k.oneWay && <path d={`M${-r * 0.6} ${-r * 0.25}H${r * 0.5}M${r * 0.15} ${-r * 0.55}L${r * 0.55} ${-r * 0.25}L${r * 0.15} ${r * 0.05}M${r * 0.6} ${r * 0.3}H${-r * 0.5}M${-r * 0.15} ${r * 0.05}L${-r * 0.55} ${r * 0.3}L${-r * 0.15} ${r * 0.6}`} fill="none" stroke={TEAL} strokeWidth={1.5 * s} strokeLinecap="round" strokeLinejoin="round" />}
      {open && k.oneWay && <path d={`M${-r * 0.55} 0H${r * 0.5}M${r * 0.1} ${-r * 0.4}L${r * 0.55} 0L${r * 0.1} ${r * 0.4}`} fill="none" stroke={TEAL} strokeWidth={2 * s} strokeLinecap="round" strokeLinejoin="round" />}
    </g>
  );
}

/** World-space layer "Ilman liike": link marks (connectivity), marker tint and numbers (mixing), marker flux arrows (calculated tracer exchange). */
export function AirOverlay({ layout, run, z }: { layout: Layout; run: Run; lang?: Lang; z: number }) {
  const g = useMemo(() => zoneGraph(layout), [layout]);
  const s = Math.max(0.6, 1 / z);
  const m = run.marker;
  const flux = m ? linkFlux(layout, run.states, m, linkFlows(layout, run)) : null;
  const maxFlux = flux ? Math.max(1e-9, ...Object.values(flux).map(Math.abs)) : 1;
  return (
    <g data-testid="air-layer" style={{ pointerEvents: 'none' }}>
      {m && g.zones.map((zn) => zn.cells.map((cid) => {
        const r = layout.rooms.find((q) => q.id === cid)!;
        return <rect key={cid} data-zone-tint={zn.id} data-value={(m.c[zn.id] ?? 0).toFixed(4)} x={r.x} y={r.y} width={r.w} height={r.h} fill={markerColour(m.c[zn.id] ?? 0)} fillOpacity={0.62} style={{ mixBlendMode: 'multiply' }} />;
      }))}
      {m && g.zones.map((zn) => {
        const big = zn.cells.map((c) => layout.rooms.find((q) => q.id === c)!).reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
        const v = m.c[zn.id] ?? 0;
        return (
          <g key={zn.id} transform={`translate(${big.x + big.w / 2} ${big.y + big.h / 2}) scale(${s})`} data-zone-label={zn.id}>
            <rect x={-30} y={-10} width={60} height={20} rx={10} fill="#FBF6E8" stroke={INK} strokeWidth={1} opacity={0.95} />
            <text textAnchor="middle" y={4.5} fontSize={12} fontWeight={700} fill={INK} fontFamily="ui-monospace, monospace" data-testid={`zone-value-${zn.id}`}>{pct(v)}</text>
          </g>
        );
      })}
      {flux && g.links.map((k) => {
        const f = flux[k.id] ?? 0; if (Math.abs(f) < maxFlux * 0.05 || Math.abs(f) < 1e-6) return null;
        const a = f > 0 ? k.a : k.b, b = f > 0 ? k.b : k.a;
        const pa = a === EXTERIOR ? null : g.zones.find((q) => q.id === a), pb = b === EXTERIOR ? null : g.zones.find((q) => q.id === b);
        const cen = (zn: typeof pa) => { if (!zn) return null; const rs = zn.cells.map((c) => layout.rooms.find((q) => q.id === c)!); const r = rs.reduce((x, y) => (y.w * y.h > x.w * x.h ? y : x)); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };
        const ca = cen(pa), cb = cen(pb);
        const from = ca ?? { x: k.x - (cb ? (cb.x - k.x) : 40), y: k.y - (cb ? (cb.y - k.y) : 0) }, to = cb ?? { x: k.x + (k.x - from.x), y: k.y + (k.y - from.y) };
        const dx = to.x - from.x, dy = to.y - from.y, n = Math.hypot(dx, dy) || 1;
        const ux = dx / n, uy = dy / n, len = 34 * s;
        const x1 = k.x - ux * len, y1 = k.y - uy * len, x2 = k.x + ux * len, y2 = k.y + uy * len;
        const w = (1.5 + 3 * Math.min(1, Math.abs(f) / maxFlux)) * s;
        return (
          <g key={`f${k.id}`} data-flux={k.id} data-dir={f > 0 ? 'ab' : 'ba'}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#0E3A5E" strokeWidth={w} strokeLinecap="round" opacity={0.85} />
            <path d={`M${x2 - ux * 9 * s - uy * 6 * s} ${y2 - uy * 9 * s + ux * 6 * s}L${x2} ${y2}L${x2 - ux * 9 * s + uy * 6 * s} ${y2 - uy * 9 * s - ux * 6 * s}`} fill="none" stroke="#0E3A5E" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
          </g>
        );
      })}
      {g.links.map((k) => <LinkMark key={k.id} k={k} open={passage(layout, k, run.states) > 0} s={s} />)}
    </g>
  );
}

interface PanelProps {
  layout: Layout; run: Run; lang: Lang;
  on: boolean; setOn: (v: boolean) => void;
  onMarker: (fn: (m: Run['marker']) => Run['marker']) => void;
  pulseFn: (zone: string) => Run['marker'];
}

/** Legend and marker controls. Always names what each visual shows. */
export function AirPanel({ layout, run, lang, on, setOn, onMarker, pulseFn }: PanelProps) {
  const g = useMemo(() => zoneGraph(layout), [layout]);
  const enabled = markerEnabled(layout);
  const [zone, setZone] = useState<string>('');
  const [dev, setDev] = useState<string>('');
  const [cmp, setCmp] = useState<{ dev: string; target: string; secs: number; closed: number; open: number } | null>(null);
  const zsel = zone && g.zones.some((q) => q.id === zone) ? zone : g.zones[0]?.id ?? '';
  const devices = g.links.filter((k) => !k.fixed && k.control).sort((x, y) => Number(y.kind === 'transfer') - Number(x.kind === 'transfer'));
  const dsel = dev && devices.some((k) => k.control === dev) ? dev : devices[0]?.control ?? '';
  const m = run.marker;
  const name = (id: string) => (id === EXTERIOR ? L(lang, 'Ulkoilma', 'Outside') : g.zones.find((q) => q.id === id)?.name[lang] ?? id);
  const compare = () => {
    const k = devices.find((x) => x.control === dsel); if (!k) return;
    const start = zsel === k.a || zsel === k.b ? zsel : k.a;
    const target = start === k.a ? k.b : k.a;
    const secs = 60;
    const states = (s: string) => ({ ...run.states, [dsel]: s });
    const at = (s: string) => simulateMarker(layout, states(s), start, secs).c[target] ?? 0;
    setCmp({ dev: dsel, target, secs, closed: at('closed'), open: at('open') });
  };
  return (
    <div className="airpanel" data-ui="1" data-testid="air-panel" data-on={on ? '1' : '0'}>
      <button className={`airtoggle ${on ? 'on' : ''}`} aria-pressed={on} data-testid="air-toggle" onClick={() => setOn(!on)}>{L(lang, 'Ilman liike', 'Air movement')}</button>
      {on && (
        <div className="airbody">
          <details className="airlegend" data-testid="air-legend" open={typeof window === 'undefined' || window.innerWidth >= 700}><summary>{L(lang, 'Selite', 'Legend')}</summary>
            <div><svg width="22" height="14" viewBox="-11 -7 22 14" aria-hidden="true"><circle r="6.5" fill="#FBF6E8" stroke={INK} /><path d="M-4 -1.5H3M1 -4L4 -1.5L1 0.5M4 2H-3M-1 0.5L-4 2L-1 4" fill="none" stroke={TEAL} strokeWidth="1.2" /></svg> {L(lang, 'Avoin yhteys (kulkee molempiin suuntiin). Näyttää vain yhteyden, ei virtausta.', 'Open connection (both ways). Shows connectivity only, not flow.')}</div>
            <div><svg width="22" height="14" viewBox="-11 -7 22 14" aria-hidden="true"><circle r="6.5" fill="#FBF6E8" stroke={INK} /><path d="M-4 0H4" stroke="#B4452F" strokeWidth="2" /></svg> {L(lang, 'Suljettu yhteys.', 'Closed connection.')}</div>
            <div><svg width="22" height="14" viewBox="-11 -7 22 14" aria-hidden="true"><circle r="6.5" fill="#FBF6E8" stroke={INK} /><path d="M-4 0H3M1 -3L4 0L1 3" fill="none" stroke={TEAL} strokeWidth="1.6" /></svg> {L(lang, 'Yksisuuntainen laite: nuoli vain sallittuun suuntaan.', 'One-way device: an arrow only in the allowed direction.')}</div>
            <div><svg width="40" height="12" viewBox="0 0 40 12" aria-hidden="true">{MARKER_STOPS.map((s, i) => <rect key={i} x={i * 8} width="8" height="12" fill={`rgb(${s.rgb.join(',')})`} />)}</svg> {L(lang, 'Merkkiaineen pitoisuus 0 % - 100 % (kiinteä asteikko, luku näkyy huoneessa).', 'Marker concentration 0 % to 100 % (fixed scale, the number is shown in each room).')}</div>
            <div><svg width="22" height="10" viewBox="0 0 22 10" aria-hidden="true"><path d="M1 5H19M14 1L19 5L14 9" fill="none" stroke="#0E3A5E" strokeWidth="2" /></svg> {L(lang, 'Laskettu merkkiaineen siirtymä (ei paine-ero tai todellinen ilmavirta).', 'Calculated marker transfer (not a pressure difference or a real airflow).')}</div>
          </details>
          {!enabled && <p className="warn" data-testid="marker-disabled">{L(lang, 'Merkkiaine tarvitsee kalibroidun pohjan (mittakaava ja huonekorkeus). Yhteydet näkyvät silti.', 'The marker needs a calibrated plan (scale and room height). Connections are still shown.')}</p>}
          {enabled && (
            <div className="airctl">
              <label>{L(lang, 'Huone', 'Room')} <select data-testid="marker-zone" value={zsel} onChange={(e) => setZone(e.target.value)}>{g.zones.map((q) => <option key={q.id} value={q.id}>{q.name[lang]}</option>)}</select></label>
              <button data-testid="marker-pulse" onClick={() => onMarker(() => pulseFn(zsel))}>{L(lang, 'Merkkiainepulssi', 'Marker pulse')}</button>
              <button data-testid="marker-pause" disabled={!m} onClick={() => onMarker((x) => (x ? { ...x, paused: !x.paused } : x))}>{m?.paused ? L(lang, 'Jatka', 'Resume') : L(lang, 'Tauko', 'Pause')}</button>
              <button data-testid="marker-reset" disabled={!m} onClick={() => { setCmp(null); onMarker(() => undefined); }}>{L(lang, 'Nollaa', 'Reset')}</button>
              {m && <div className="airvals" data-testid="marker-values">{g.zones.map((q) => <span key={q.id} data-zone={q.id} data-v={(m.c[q.id] ?? 0).toFixed(4)}><i style={{ background: markerColour(m.c[q.id] ?? 0) }} />{q.name[lang]}: <b>{pct(m.c[q.id] ?? 0)}</b></span>)}<span>t = {fmtNum(m.t, lang, 0)} s{m.paused ? ` (${L(lang, 'tauko', 'paused')})` : ''}</span></div>}
              {devices.length > 0 && (
                <div className="aircmp">
                  <label>{L(lang, 'Laite', 'Device')} <select data-testid="compare-device" value={dsel} onChange={(e) => { setDev(e.target.value); setCmp(null); }}>{devices.map((k) => <option key={k.control} value={k.control}>{k.control}: {name(k.a)} / {name(k.b)}</option>)}</select></label>
                  <button data-testid="marker-compare" onClick={compare}>{L(lang, 'Vertaa suljettu / auki', 'Compare closed / open')}</button>
                  {cmp && (
                    <table data-testid="compare-result" data-closed={cmp.closed.toFixed(4)} data-open={cmp.open.toFixed(4)}><tbody>
                      <tr><th colSpan={2}>{L(lang, `${name(cmp.target)} ${cmp.secs} s pulssin jälkeen`, `${name(cmp.target)}, ${cmp.secs} s after the pulse`)}</th></tr>
                      <tr><td>{L(lang, 'Suljettu', 'Closed')}</td><td><b>{pct(cmp.closed)}</b></td></tr>
                      <tr><td>{L(lang, 'Auki', 'Open')}</td><td><b>{pct(cmp.open)}</b></td></tr>
                    </tbody></table>
                  )}
                </div>
              )}
              <p className="muted">{L(lang, 'Merkkiaine on vaaraton virtuaalinen väriaine. Se näyttää sekoittumisen, ei todellista ilmanvaihtoa. Nopeus on pelin arvo.', 'The marker is a harmless virtual tracer. It shows mixing, not real ventilation. The speed is a game value.')}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
