import { useMemo, useState } from 'react';
import type { Lang, Layout, Run } from '../engine/types';
import { EXTERIOR, MARKER_STOPS, linkFlux, markerColour, markerEnabled, passage, pct, simulateMarker, zoneGraph } from '../engine/zones';
import type { Link, Zone, ZoneGraph } from '../engine/zones';
import { airflows, linkFlows, localAir, referencePa, roomReadings } from '../engine/atmosphere';
import type { Airflow } from '../engine/atmosphere';
import { connOf, isWallDevKind } from '../engine/kinds';
import { endpointPos } from '../engine/netgeo';
import { roomsAt } from '../engine/wallconn';
import { fmtNum } from '../engine/plan';
import { INK, MONO, TEAL } from '../render/palette';
import { controlBox } from '../render/Scene';
import { CO2_RGB, CO2_TOP, Co2Shade, ConnectionShade, DENSITY_RGB, DENSITY_TOP, DensityShade, VolumeShade, ZONE_COLOURS, co2Alpha, densityAlpha, freeSpot } from './ZoneLayers';
import { co2Settings } from '../engine/co2';
import { joinsSpaces, connectionOf } from './connection';
import { signedPa } from './RoomCard';
import { MIN_LPS } from './AirReading';

const L = (lang: Lang, fi: string, en: string) => (lang === 'fi' ? fi : en);

export type MapLayer = 'plan' | 'zones' | 'flow' | 'pressure' | 'density' | 'co2' | 'marker';
const LAYERS: { id: MapLayer; fi: string; en: string }[] = [
  { id: 'plan', fi: 'Pohjakuva', en: 'Plan' }, { id: 'zones', fi: 'Tilajako', en: 'Volumes' }, { id: 'density', fi: 'Henkilötiheys', en: 'Density' }, { id: 'co2', fi: 'CO₂', en: 'CO₂' },
  { id: 'flow', fi: 'Ilmavirtaus', en: 'Airflow' }, { id: 'pressure', fi: 'Paine-ero', en: 'Pressure' }, { id: 'marker', fi: 'Merkkiaine', en: 'Marker' },
];
/** Overpressure and underpressure: blue and orange stay apart for colour-blind readers, and every value is also printed. */
const OVER = '#2E6BA8', UNDER = '#C76A18', FLOW = '#0E3A5E';
/** A difference below this is shown as no shading, Pa. */
const MIN_PA = 1;

const cellsOf = (layout: Layout, z: Zone) => z.cells.map((c) => layout.rooms.find((q) => q.id === c)!);

/** Where and which way an airflow arrow points. Null when the passage has no place in the drawing. */
export function arrowOf(layout: Layout, g: ZoneGraph, f: Airflow): { x: number; y: number; dx: number; dy: number } | null {
  if (f.x === undefined || f.y === undefined) return null;
  const x = f.x, y = f.y;
  const unit = (dx: number, dy: number) => { const n = Math.hypot(dx, dy); return n ? { dx: dx / n, dy: dy / n } : null; };
  const c = f.control ? layout.controls.find((q) => q.id === f.control) : undefined;
  if (f.ports && c) {
    const [a, b] = f.ports.map((p) => (p ? endpointPos(layout, { c: c.id, p }) : null));
    if (a && b) { const u = unit(b.x - a.x, b.y - a.y); return u && { x, y, ...u }; }
    // One port: air moves into the duct through it, or out of the duct away from it.
    const port = b ?? a, sign = b ? 1 : -1;
    if (port) { const u = unit((port.x - c.x) * sign, (port.y - c.y) * sign); return u && { x, y, ...u }; }
  }
  const at = (px: number, py: number) => { const r = roomsAt(layout, px, py)[0]; return r ? g.zoneOf[r] ?? EXTERIOR : EXTERIOR; };
  // Layouts without a drawn network have one zone called 'suoja'.
  const same = (id: string, want: string) => id === want || (want === 'suoja' && id !== EXTERIOR);
  let best: { dx: number; dy: number } | null = null, score = 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const s = (same(at(x + dx * 14, y + dy * 14), f.to) ? 1 : 0) + (same(at(x - dx * 14, y - dy * 14), f.from) ? 1 : 0);
    if (s > score) { score = s; best = { dx, dy }; }
  }
  return best && { x, y, ...best };
}

function FlowArrows({ layout, run, g, s }: { layout: Layout; run: Run; g: ZoneGraph; s: number }) {
  const flows = airflows(layout, run).filter((f) => f.lps >= MIN_LPS && f.kind !== 'leak');
  return (
    <g data-testid="flow-layer">
      {flows.map((f) => {
        const a = arrowOf(layout, g, f); if (!a) return null;
        const size = Math.sqrt(Math.min(1, f.lps / 200));
        // Through equipment the arrow runs beside the symbol, so the symbol and its tag stay readable.
        const c = f.ports ? layout.controls.find((q) => q.id === f.control) : undefined;
        const box = c ? controlBox(c) : null;
        const turned = c && (c.rot === 90 || c.rot === 270);
        const level = Math.abs(a.dx) >= Math.abs(a.dy);
        const px = a.x - (box && !level ? (turned ? box.h : box.w) / 2 + 8 : 0);
        const py = a.y + (box && level ? (turned ? box.w : box.h) / 2 + 8 : 0);
        const len = (22 + 30 * size) * s, w = (1.6 + 4 * size) * s, head = (6 + 4 * size) * s;
        const deg = (Math.atan2(a.dy, a.dx) * 180) / Math.PI;
        return (
          <g key={f.id} data-airflow={f.id} data-from={f.from} data-to={f.to} data-lps={f.lps.toFixed(1)} data-deg={Math.round(deg)}>
            <g transform={`translate(${px} ${py}) rotate(${deg})`}>
              <path d={`M${-len / 2} 0H${len / 2}`} stroke="#FBF6E8" strokeWidth={w + 2.5 * s} strokeLinecap="round" opacity={0.85} />
              <path d={`M${-len / 2} 0H${len / 2}`} className="airdash" stroke={FLOW} strokeWidth={w} strokeDasharray={`${7 * s} ${4 * s}`} style={{ '--dash': `${-11 * s}px` } as React.CSSProperties} />
              <path d={`M${len / 2 - head} ${-head * 0.75}L${len / 2 + 2 * s} 0L${len / 2 - head} ${head * 0.75}Z`} fill={FLOW} stroke="#FBF6E8" strokeWidth={0.8 * s} />
            </g>
            {!f.ports && f.lps >= 5 && (
              <text x={a.x - a.dy * 14 * s} y={a.y + a.dx * 14 * s + 3.5 * s} textAnchor="middle" fontSize={10 * s} fontFamily={MONO} fontWeight={700} fill={FLOW} stroke="#FBF6E8" strokeWidth={3 * s} paintOrder="stroke">{Math.round(f.lps)}</text>
            )}
          </g>
        );
      })}
    </g>
  );
}

function PressureShade({ layout, run, lang, g, s }: { layout: Layout; run: Run; lang: Lang; g: ZoneGraph; s: number }) {
  const rooms = roomReadings(layout, run);
  // Without per-room readings the one calculated pressure applies to every room.
  const lumped = rooms.length ? null : referencePa(layout, run.air);
  const paOf = (z: Zone) => (lumped ?? rooms.find((r) => r.id === z.id)?.pressurePa ?? 0);
  return (
    <g data-testid="pressure-layer" data-lumped={lumped === null ? undefined : '1'}>
      {g.zones.map((z) => {
        const pa = paOf(z), k = Math.min(1, Math.abs(pa) / 100);
        return cellsOf(layout, z).map((r) => <rect key={r.id} data-pressure-tint={r.id} data-pa={pa.toFixed(2)} x={r.x} y={r.y} width={r.w} height={r.h} fill={pa >= 0 ? OVER : UNDER} fillOpacity={Math.abs(pa) < MIN_PA ? 0 : 0.1 + 0.32 * k} style={{ mixBlendMode: 'multiply' }} />);
      })}
      {(lumped === null ? g.zones : g.zones.slice(0, 1)).map((z) => {
        const at = freeSpot(layout, z, 34 * s, 11 * s);
        return (
          <g key={z.id} transform={`translate(${at.x} ${at.y}) scale(${s})`} data-zone-label={z.id}>
            <rect x={-34} y={-10} width={68} height={20} rx={3} fill="#FBF6E8" stroke={INK} strokeWidth={1} opacity={0.95} />
            <text textAnchor="middle" y={4.5} fontSize={12} fontWeight={700} fill={INK} fontFamily={MONO} data-testid={`zone-pa-${z.id}`}>{signedPa(paOf(z), lang)}</text>
          </g>
        );
      })}
      {layout.controls.filter((c) => isWallDevKind(c.kind) && connOf(c) === 'wall').map((c) => {
        const pa = localAir(layout, run, c.id).p * 100;
        if (Math.abs(pa) < MIN_PA) return null;
        const b = controlBox(c);
        return (
          <g key={c.id} transform={`translate(${c.x} ${c.y - b.h / 2 - 10 * s}) scale(${s})`} data-device-pa={c.id}>
            <rect x={-30} y={-8} width={60} height={16} rx={8} fill="#FBF6E8" stroke={pa >= 0 ? OVER : UNDER} strokeWidth={1.4} />
            <text textAnchor="middle" y={3.5} fontSize={9.5} fill={INK} fontFamily={MONO}>Δ {Math.round(Math.abs(pa))} Pa</text>
          </g>
        );
      })}
    </g>
  );
}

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

/** Marker tint, numbers, calculated transfer arrows and connection marks. */
function MarkerShade({ layout, run, g, s }: { layout: Layout; run: Run; g: ZoneGraph; s: number }) {
  const m = run.marker;
  const flux = m ? linkFlux(layout, run.states, m, linkFlows(layout, run)) : null;
  const maxFlux = flux ? Math.max(1e-9, ...Object.values(flux).map(Math.abs)) : 1;
  return (
    <g data-testid="marker-layer">
      {m && g.zones.map((zn) => cellsOf(layout, zn).map((r) => <rect key={r.id} data-zone-tint={zn.id} data-value={(m.c[zn.id] ?? 0).toFixed(4)} x={r.x} y={r.y} width={r.w} height={r.h} fill={markerColour(m.c[zn.id] ?? 0)} fillOpacity={0.62} style={{ mixBlendMode: 'multiply' }} />))}
      {m && g.zones.map((zn) => {
        const at = freeSpot(layout, zn, 30 * s, 11 * s);
        return (
          <g key={zn.id} transform={`translate(${at.x} ${at.y}) scale(${s})`} data-zone-label={zn.id}>
            <rect x={-30} y={-10} width={60} height={20} rx={10} fill="#FBF6E8" stroke={INK} strokeWidth={1} opacity={0.95} />
            <text textAnchor="middle" y={4.5} fontSize={12} fontWeight={700} fill={INK} fontFamily={MONO} data-testid={`zone-value-${zn.id}`}>{pct(m.c[zn.id] ?? 0)}</text>
          </g>
        );
      })}
      {flux && g.links.map((k) => {
        const f = flux[k.id] ?? 0; if (Math.abs(f) < maxFlux * 0.05 || Math.abs(f) < 1e-6) return null;
        const a = arrowOf(layout, g, { id: k.id, kind: k.kind, from: f > 0 ? k.a : k.b, to: f > 0 ? k.b : k.a, lps: 0, x: k.x, y: k.y });
        if (!a) return null;
        const len = 34 * s, x2 = k.x + a.dx * len, y2 = k.y + a.dy * len;
        const w = (1.5 + 3 * Math.min(1, Math.abs(f) / maxFlux)) * s;
        return (
          <g key={`f${k.id}`} data-flux={k.id} data-dir={f > 0 ? 'ab' : 'ba'}>
            <line x1={k.x - a.dx * len} y1={k.y - a.dy * len} x2={x2} y2={y2} stroke={FLOW} strokeWidth={w} strokeLinecap="round" opacity={0.85} />
            <path d={`M${x2 - a.dx * 9 * s - a.dy * 6 * s} ${y2 - a.dy * 9 * s + a.dx * 6 * s}L${x2} ${y2}L${x2 - a.dx * 9 * s + a.dy * 6 * s} ${y2 - a.dy * 9 * s - a.dx * 6 * s}`} fill="none" stroke={FLOW} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
          </g>
        );
      })}
      {g.links.map((k) => <LinkMark key={k.id} k={k} open={passage(layout, k, run.states) > 0} s={s} />)}
    </g>
  );
}

/** World-space overlay of the selected map layer. */
export function MapOverlay({ layout, run, lang, z, layer, selected }: { layout: Layout; run: Run; lang: Lang; z: number; layer: MapLayer; selected?: string | null }) {
  const g = useMemo(() => zoneGraph(layout), [layout]);
  // Constant size on screen, smaller when the whole plan is fitted onto a phone.
  const s = Math.max(0.6, z < 0.5 ? 0.75 / z : 1 / z);
  if (layer === 'plan') return null;
  const sel = selected ? layout.controls.find((c) => c.id === selected) : undefined;
  const linked = layer === 'zones' && sel && joinsSpaces(sel) ? sel.id : null;
  return (
    <g data-testid="air-layer" data-layer-id={layer} style={{ pointerEvents: 'none' }}>
      {layer === 'zones' && <VolumeShade layout={layout} s={s} lang={lang} dim={!!linked} />}
      {linked && <ConnectionShade layout={layout} id={linked} s={s} lang={lang} />}
      {layer === 'density' && <DensityShade layout={layout} run={run} lang={lang} s={s} />}
      {layer === 'co2' && <Co2Shade layout={layout} run={run} lang={lang} s={s} compact={z < 0.5} />}
      {layer === 'flow' && <FlowArrows layout={layout} run={run} g={g} s={s} />}
      {layer === 'pressure' && <PressureShade layout={layout} run={run} lang={lang} g={g} s={s} />}
      {layer === 'marker' && <MarkerShade layout={layout} run={run} g={g} s={s} />}
    </g>
  );
}

interface PanelProps {
  layout: Layout; run: Run; lang: Lang;
  layer: MapLayer; setLayer: (v: MapLayer) => void;
  onMarker: (fn: (m: Run['marker']) => Run['marker']) => void;
  pulseFn: (zone: string) => Run['marker'];
  /** The selected object, for the connection readout of the volume layer. */
  selected?: string | null;
}

const ramp = (rgb: string, alphas: number[]) => (
  <svg width="100%" height="12" viewBox={`0 0 ${alphas.length * 10} 12`} preserveAspectRatio="none" aria-hidden="true">{alphas.map((a, i) => <rect key={i} x={i * 10} width="10.5" height="12" fill={`rgb(${rgb})`} fillOpacity={a} />)}</svg>
);

/** Layer selector with the legend of the selected layer. The marker controls belong to the marker layer. */
export function LayerPanel({ layout, run, lang, layer, setLayer, onMarker, pulseFn, selected }: PanelProps) {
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
  const wide = typeof window === 'undefined' || window.innerWidth >= 700;
  const sel = selected ? layout.controls.find((c) => c.id === selected) : undefined;
  const conn = layer === 'zones' && sel && joinsSpaces(sel) ? connectionOf(layout, sel) : null;
  const outdoor = co2Settings(layout).outdoorPpm;
  return (
    <div className="airpanel" data-ui="1" data-testid="air-panel" data-on={layer === 'plan' ? '0' : '1'}>
      {layer !== 'plan' && (
        <div className="airbody">
          <details key={layer} className="airlegend" data-testid="air-legend" open={wide}><summary>{L(lang, 'Selite', 'Legend')}</summary>
            {layer === 'zones' && <>
              <div>{L(lang, 'Yksi väri = yksi ilmatila. Valitse seinälaite, niin sen molemmat puolet korostuvat.', 'One colour = one air volume. Select a wall device to highlight both of its sides.')}</div>
              <ul className="zonelist" data-testid="zone-list">{g.zones.map((q, i) => <li key={q.id}><i style={{ background: ZONE_COLOURS[i % ZONE_COLOURS.length] }} />{i + 1} {q.name[lang]}</li>)}</ul>
            </>}
            {layer === 'density' && <>
              {ramp(DENSITY_RGB, Array.from({ length: 9 }, (_, i) => densityAlpha((DENSITY_TOP * i) / 8)))}
              <div className="ticks"><span>0</span><span>0,5</span><span>1</span><span>1,5</span><span>≥ {DENSITY_TOP}</span></div>
              <div>{L(lang, 'Henkilöä neliömetrillä (hlö/m²).', 'Persons per square metre.')}</div>
            </>}
            {layer === 'co2' && <>
              {ramp(CO2_RGB, Array.from({ length: 9 }, (_, i) => co2Alpha(outdoor + ((CO2_TOP - outdoor) * i) / 8, outdoor)))}
              <div className="ticks">{[0, 0.25, 0.5, 0.75, 1].map((f) => <span key={f}>{f === 1 ? '≥ ' : ''}{Math.round(outdoor + (CO2_TOP - outdoor) * f)}</span>)}</div>
              <div>{L(lang, `ppm. Ulkoilma ${Math.round(outdoor)} ppm.`, `ppm. Outdoor air ${Math.round(outdoor)} ppm.`)}</div>
              {!run.co2 && <p className="warn">{L(lang, 'Tällä pohjalla ei ole ilmasimulaatiota.', 'This layout has no air simulation.')}</p>}
              {run.co2 && !layout.net && <p className="warn">{L(lang, 'Pohjalla on yksi yhteinen ilmatila.', 'This layout is one shared air volume.')}</p>}
            </>}
            {layer === 'flow' && <>
              <div><svg width="30" height="12" viewBox="0 0 30 12" aria-hidden="true"><path d="M1 6H22" stroke={FLOW} strokeWidth="3" strokeDasharray="7 3" /><path d="M20 1L29 6L20 11Z" fill={FLOW} /></svg> {L(lang, 'Laskettu ilmavirran suunta simulaatiossa. Paksuus kertoo virran, numero l/s.', 'Calculated airflow direction in the simulation. Width shows the flow, the number is l/s.')}</div>
              <div>{L(lang, `Alle ${MIN_LPS} l/s virtoja ja vaipan vuotoja ei piirretä.`, `Flows below ${MIN_LPS} l/s and shell leakage are not drawn.`)}</div>
            </>}
            {layer === 'pressure' && <>
              <div><i className="sw" style={{ background: OVER }} /> {L(lang, 'Ylipaine ulkoilmaan nähden', 'Above outside pressure')}</div>
              <div><i className="sw" style={{ background: UNDER }} /> {L(lang, 'Alipaine', 'Below outside pressure')}</div>
              <div>{L(lang, 'Tummempi = suurempi ero, täysi sävy 100 Pa. Δ = paine-ero seinälaitteen yli.', 'Darker = larger difference, full shade at 100 Pa. Δ = difference across a wall device.')}</div>
              {roomReadings(layout, run).length === 0 && <p className="warn" data-testid="no-room-readings">{L(lang, 'Tällä pohjalla ei lasketa huonekohtaisia paineita: kaikki huoneet näyttävät saman arvon.', 'This layout has no per-room pressures: every room shows the same value.')}</p>}
            </>}
            {layer === 'marker' && <>
              <div><svg width="22" height="14" viewBox="-11 -7 22 14" aria-hidden="true"><circle r="6.5" fill="#FBF6E8" stroke={INK} /><path d="M-4 -1.5H3M1 -4L4 -1.5L1 0.5M4 2H-3M-1 0.5L-4 2L-1 4" fill="none" stroke={TEAL} strokeWidth="1.2" /></svg> {L(lang, 'Avoin yhteys (kulkee molempiin suuntiin). Näyttää vain yhteyden, ei virtausta.', 'Open connection (both ways). Shows connectivity only, not flow.')}</div>
              <div><svg width="22" height="14" viewBox="-11 -7 22 14" aria-hidden="true"><circle r="6.5" fill="#FBF6E8" stroke={INK} /><path d="M-4 0H4" stroke="#B4452F" strokeWidth="2" /></svg> {L(lang, 'Suljettu yhteys.', 'Closed connection.')}</div>
              <div><svg width="22" height="14" viewBox="-11 -7 22 14" aria-hidden="true"><circle r="6.5" fill="#FBF6E8" stroke={INK} /><path d="M-4 0H3M1 -3L4 0L1 3" fill="none" stroke={TEAL} strokeWidth="1.6" /></svg> {L(lang, 'Yksisuuntainen laite: nuoli vain sallittuun suuntaan.', 'One-way device: an arrow only in the allowed direction.')}</div>
              <div><svg width="40" height="12" viewBox="0 0 40 12" aria-hidden="true">{MARKER_STOPS.map((s, i) => <rect key={i} x={i * 8} width="8" height="12" fill={`rgb(${s.rgb.join(',')})`} />)}</svg> {L(lang, 'Merkkiaineen pitoisuus 0 % - 100 % (kiinteä asteikko, luku näkyy huoneessa).', 'Marker concentration 0 % to 100 % (fixed scale, the number is shown in each room).')}</div>
              <div><svg width="22" height="10" viewBox="0 0 22 10" aria-hidden="true"><path d="M1 5H19M14 1L19 5L14 9" fill="none" stroke={FLOW} strokeWidth="2" /></svg> {L(lang, 'Merkkiaineen siirtymä laskettujen virtausten mukana.', 'Marker transfer carried by the calculated flows.')}</div>
            </>}
          </details>
          {conn && <p className="connline" data-testid="connection-line" data-connects={conn.volumes.connects}><b>{sel!.id}</b> {conn.path[lang]}<br />{conn.status[lang]}</p>}
          {layer === 'marker' && !enabled && <p className="warn" data-testid="marker-disabled">{L(lang, 'Merkkiaine tarvitsee kalibroidun pohjan (mittakaava ja huonekorkeus). Yhteydet näkyvät silti.', 'The marker needs a calibrated plan (scale and room height). Connections are still shown.')}</p>}
          {layer === 'marker' && enabled && (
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
              <p className="muted">{L(lang, 'Merkkiaine on vaaraton virtuaalinen väriaine. Se näyttää sekoittumisen. Nopeus on pelin arvo.', 'The marker is a harmless virtual tracer. It shows mixing. The speed is a game value.')}</p>
            </div>
          )}
        </div>
      )}
      <div className="layersel" role="group" aria-label={L(lang, 'Karttataso', 'Map layer')}>
        {LAYERS.map((x) => <button key={x.id} data-testid={`layer-${x.id}`} className={layer === x.id ? 'on' : ''} aria-pressed={layer === x.id} onClick={() => setLayer(x.id)}>{x[lang]}</button>)}
      </div>
    </div>
  );
}
