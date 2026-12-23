import { memo, useMemo } from 'react';
import { actionLabel } from '../engine/drive';
import type { MutableRefObject, ReactNode } from 'react';
import type { Control, Lang, Layout, Run } from '../engine/types';
import { Darkness } from './Darkness';
import type { Beam } from './Darkness';
import type { PowerState } from '../engine/engine';
import { CONTROL_KINDS, DECOR_KINDS, isInertKind, isReadonlyKind } from '../engine/kinds';
import { stateLabel } from '../engine/engine';
import { Defs } from './Defs';
import { ControlSymbol, DecorSymbol } from './symbols';
import type { View } from './symbols';
import { DecorLine } from './linesym';
import { AMBER, FLOOR, INK, MONO, PAPER, SERIF, TEAL, WALL_FILL } from './palette';
import type { Cam } from './useCamera';
import { contentBounds } from './bounds';
import { controlBox } from '../engine/geometry';
import { NetLayer, OpenPorts } from './NetLayer';
import { pieces } from '../engine/walls';
import type { NetHighlight } from './NetLayer';
import { analyse, networkOfControl, networkOf as networkOfEdge } from '../engine/network';
import { powerAvailable } from '../engine/physics';
import { localAir } from '../engine/atmosphere';
import { PHASE_LABEL, deviceState, isDevice } from '../engine/devices';
import { connOf, isWallDevKind } from '../engine/kinds';
import { passOf } from '../engine/wallconn';
import { accessibleName, labelFor } from '../engine/names';
import type { NamesMode } from '../engine/names';
import { placeLabels } from './labelPlace';

const T = 8; // wall thickness
const DRAW_BG = '#FBF7EA';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export { controlBox };

/** Of all objects whose hit box contains the world point, the one with the nearest box centre. */
export function nearestControl(cs: Control[], x: number, y: number, minBox: number): Control | null {
  let best: Control | null = null; let bd = Infinity;
  for (const c of cs) {
    const b = controlBox(c);
    const swap = c.rot === 90 || c.rot === 270;
    const w = Math.max(swap ? b.lh : b.lw, minBox) + 10, h = Math.max(swap ? b.lw : b.lh, minBox) + 10;
    // The swing box centre offset (lcy) rotates with the object.
    const r = (c.rot * Math.PI) / 180;
    const cx = c.x - Math.sin(r) * b.lcy, cy = c.y + Math.cos(r) * b.lcy;
    const rw = w, rh = h;
    if (Math.abs(x - cx) > rw / 2 || Math.abs(y - cy) > rh / 2) continue;
    const d = Math.hypot((x - cx) / rw, (y - cy) / rh);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

function rockGeom(layout: Layout) {
  const xs = layout.rooms.flatMap((r) => [r.x, r.x + r.w]);
  const ys = layout.rooms.flatMap((r) => [r.y, r.y + r.h]);
  const x0 = Math.min(...xs) - 30, x1 = Math.max(...xs) + 30, y0 = Math.min(...ys) - 30, y1 = Math.max(...ys) + 30;
  const r = rng(hash(layout.id));
  const pts: [number, number][] = [];
  const edge = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number) => {
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.max(2, Math.round(len / 30));
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const o = 6 + r() * 24;
      pts.push([ax + (bx - ax) * t + nx * o + (r() - 0.5) * 10, ay + (by - ay) * t + ny * o + (r() - 0.5) * 10]);
    }
  };
  edge(x0, y0, x1, y0, 0, -1); edge(x1, y0, x1, y1, 1, 0); edge(x1, y1, x0, y1, 0, 1); edge(x0, y1, x0, y0, -1, 0);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('') + 'Z';
  const cx = layout.world.w / 2, cy = layout.world.h / 2;
  const ticks = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    const dx = mx - cx, dy = my - cy, L = Math.hypot(dx, dy) || 1;
    const k = 9 + (i % 3) * 5;
    return `M${mx.toFixed(1)} ${my.toFixed(1)}l${((dx / L) * k).toFixed(1)} ${((dy / L) * k).toFixed(1)}`;
  }).join('');
  // Solid rock between rooms: the bounding box minus every room.
  const gaps = `M${x0} ${y0}H${x1}V${y1}H${x0}Z` + layout.rooms.map((q) => `M${q.x} ${q.y}h${q.w}v${q.h}h${-q.w}Z`).join('');
  return { d, ticks, gaps };
}

/** Choose a free corner for a room name so it does not sit under furniture. */
function labelSpots(layout: Layout, lang: Lang) {
  const boxes: [number, number, number, number][] = [];
  for (const d of layout.decor) {
    const k = DECOR_KINDS[d.kind]; const w = d.w ?? k.w, h = d.h ?? k.h; const sw = d.rot === 90 || d.rot === 270;
    boxes.push([d.x - (sw ? h : w) / 2, d.y - (sw ? w : h) / 2, d.x + (sw ? h : w) / 2, d.y + (sw ? w : h) / 2]);
  }
  for (const c of layout.controls) { const b = controlBox(c); boxes.push([c.x - b.w / 2 - 6, c.y - b.h / 2 - 6, c.x + b.w / 2 + 6, c.y + b.h / 2 + 6]);  }
  return layout.rooms.map((r) => {
    const text = r.name[lang] || r.name.fi;
    const tw = text.length * 8 + 8, th = 18;
    const spots: [number, number, 'start' | 'end'][] = [
      [r.x + 12, r.y + 22, 'start'], [r.x + r.w - 12, r.y + 22, 'end'], [r.x + 12, r.y + r.h - 12, 'start'], [r.x + r.w - 12, r.y + r.h - 12, 'end'],
    ];
    const free = spots.find(([x, y, a]) => {
      const x0 = a === 'start' ? x : x - tw, x1 = x0 + tw, y0 = y - th, y1 = y + 4;
      return !boxes.some((b) => x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]);
    }) ?? spots[0];
    return { id: r.id, text, x: free[0], y: free[1], anchor: free[2] };
  });
}

const WorldArt = memo(function WorldArt({ layout, lang, labelK, view }: { layout: Layout; lang: Lang; labelK: number; view: View }) {
  const draw = view === 'piirustus';
  const rock = useMemo(() => (layout.rock && layout.rooms.length ? rockGeom(layout) : null), [layout]);
  const w = layout.world.w, h = layout.world.h;
  const tb = useMemo(() => contentBounds(layout), [layout]);
  const wp = useMemo(() => pieces(layout), [layout.rooms, layout.walls, layout.openings, layout.cuts]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <g>
      <rect x={0} y={0} width={w} height={h} fill={draw ? DRAW_BG : PAPER} />
      {rock && !draw && (
        <g>
          <path d={`M0 0H${w}V${h}H0Z${rock.d}`} fill="#DDCFAA" fillRule="evenodd" />
          <path d={`M0 0H${w}V${h}H0Z${rock.d}`} fill="url(#cross)" fillRule="evenodd" opacity={0.55} />
          <path d={`M0 0H${w}V${h}H0Z${rock.d}`} fill="url(#stippleDense)" fillRule="evenodd" opacity={0.4} />
          <path d={rock.d} fill={FLOOR.concrete} stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />
          <path d={rock.gaps} fill="#DDCFAA" fillRule="evenodd" />
          <path d={rock.gaps} fill="url(#cross)" fillRule="evenodd" opacity={0.55} />
          <path d={rock.gaps} fill="url(#stippleDense)" fillRule="evenodd" opacity={0.4} />
          <path d={rock.ticks} stroke={INK} strokeWidth={1} fill="none" strokeLinecap="round" opacity={0.75} />
        </g>
      )}
      <defs>{layout.rooms.map((r, i) => <clipPath key={r.id} id={`cp${i}`}><rect x={r.x} y={r.y} width={r.w} height={r.h} /></clipPath>)}</defs>
      {layout.rooms.map((r, i) => {
        const rr = rng(hash(r.id));
        const seams: string[] = [];
        if (r.floor === 'concrete' || r.floor === 'court') {
          for (let x = r.x + 110 + (hash(r.id) % 40); x < r.x + r.w; x += 150) seams.push(`M${x} ${r.y}V${r.y + r.h}`);
          for (let y = r.y + 90 + (hash(r.id) % 30); y < r.y + r.h; y += 130) seams.push(`M${r.x} ${y}H${r.x + r.w}`);
        }
        return (
          <g key={r.id} clipPath={`url(#cp${i})`}>
            <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={draw ? '#FFFDF5' : FLOOR[r.floor]} />
            {draw ? null : r.floor === 'wood' && <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="url(#wood)" />}
            {!draw && r.floor === 'tile' && <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="url(#tile)" />}
            {!draw && seams.length > 0 && <path d={seams.join('')} stroke={INK} strokeWidth={0.8} opacity={0.3} strokeDasharray="14 3 2 3" fill="none" />}
            {!draw && (r.floor === 'concrete' || r.floor === 'court') && Array.from({ length: 3 + Math.floor((r.w * r.h) / 30000) }, (_, k) => (
              <ellipse key={k} cx={r.x + rr() * r.w} cy={r.y + rr() * r.h} rx={16 + rr() * 34} ry={8 + rr() * 18} fill="url(#stipple)" opacity={0.55} transform={`rotate(${rr() * 90} ${r.x + r.w / 2} ${r.y + r.h / 2})`} />
            ))}
            {!draw && <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke={INK} strokeOpacity={0.1} strokeWidth={14} />}
          </g>
        );
      })}
      {layout.decor.filter((d) => d.kind !== 'indicator').map((d) => {
        const k = DECOR_KINDS[d.kind];
        return <g key={d.id} transform={`translate(${d.x} ${d.y}) rotate(${d.rot})`}>{draw ? <DecorLine kind={d.kind} w={d.w ?? k.w} h={d.h ?? k.h} /> : <DecorSymbol kind={d.kind} w={d.w ?? k.w} h={d.h ?? k.h} />}</g>;
      })}
      <g filter={draw ? undefined : 'url(#wobble)'}>
        {/* One stroke per wall piece. Coincident room edges are a single wall; removed shared walls and openings are real gaps, nothing is painted over. */}
        {wp.map((q, i) => {
          const e = (T + 1.6) / 2;
          const x1 = q.dir === 'h' ? q.a - (q.extA ? e : 0) : q.c, x2 = q.dir === 'h' ? q.b + (q.extB ? e : 0) : q.c;
          const y1 = q.dir === 'h' ? q.c : q.a - (q.extA ? e : 0), y2 = q.dir === 'h' ? q.c : q.b + (q.extB ? e : 0);
          return <line key={'a' + i} data-wall={`${q.dir}${q.c}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={INK} strokeWidth={T + 1.6} strokeLinecap="butt" />;
        })}
        {wp.map((q, i) => {
          const e = (T + 1.6) / 2 - 0.8;
          const x1 = q.dir === 'h' ? q.a - (q.extA ? e : 0) : q.c, x2 = q.dir === 'h' ? q.b + (q.extB ? e : 0) : q.c;
          const y1 = q.dir === 'h' ? q.c : q.a - (q.extA ? e : 0), y2 = q.dir === 'h' ? q.c : q.b + (q.extB ? e : 0);
          return <g key={'c' + i}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke={draw ? INK : WALL_FILL} strokeWidth={T - 1.6} strokeLinecap="butt" />{!draw && <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="url(#hatch)" strokeWidth={T - 1.6} strokeLinecap="butt" />}</g>;
        })}
        {layout.openings.map((o) => {
          const hz = o.dir === 'h';
          return <path key={o.id} d={hz ? `M${o.x} ${o.y - 6}V${o.y + 6}M${o.x + o.len} ${o.y - 6}V${o.y + 6}` : `M${o.x - 6} ${o.y}H${o.x + 6}M${o.x - 6} ${o.y + o.len}H${o.x + 6}`} stroke={INK} strokeWidth={1.8} />;
        })}
      </g>
      <g transform={`translate(${tb.x + tb.w - 190} ${tb.y + tb.h - 34})`} style={{ pointerEvents: 'none' }} opacity={0.85}>
        <rect width={172} height={26} fill="none" stroke={INK} strokeWidth={1.2} />
        <rect x={2.5} y={2.5} width={167} height={21} fill="none" stroke={INK} strokeWidth={0.5} />
        <text x={8} y={12} fontFamily={SERIF} fontSize={8.6} fill={INK} fontWeight={700} letterSpacing={0.5}>{(layout.name[lang] || layout.name.fi).slice(0, 34).toUpperCase()}</text>
        <text x={8} y={21} fontFamily={SERIF} fontStyle="italic" fontSize={7.6} fill={INK}>{lang === 'fi' ? 'Piirros 1' : 'Drawing 1'}</text>
      </g>
      {labelSpots(layout, lang).map((r) => (
        <text key={'t' + r.id} x={r.x} y={r.y} textAnchor={r.anchor} fontFamily={SERIF} fontStyle="italic" fontSize={13 * labelK} fill={INK} opacity={0.88} letterSpacing={0.6} stroke={draw ? '#FFFDF5' : FLOOR.concrete} strokeWidth={3 * labelK} paintOrder="stroke" style={{ pointerEvents: 'none' }}>{r.text}</text>
      ))}
    </g>
  );
});

export interface SceneProps {
  layout: Layout; run: Run | null; lang: Lang; cam: Cam; size: { w: number; h: number }; fitZ: number;
  hover: string | null; setHover: (id: string | null) => void;
  onControl?: (id: string) => void; onPick?: (id: string, sid: string) => void;
  open: string | null; setOpen: (id: string | null) => void;
  dragged: { current: boolean };
  children?: ReactNode;
  /** Overlay in world space (editor handles). */
  worldOverlay?: ReactNode;
  highlight?: Set<string>;
  interactive?: boolean;
  view?: View;
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  /** Mains failed: the veil is drawn over the whole physical scene. */
  power?: PowerState; dark?: 'full' | 'reduced';
  camRef?: MutableRefObject<Cam>; sizeRef?: MutableRefObject<{ w: number; h: number }>; beam?: MutableRefObject<Beam>;
  /** Objects the player can currently see (null: all of them). Only these get interaction targets. */
  lit?: Set<string> | null;
  /** The floor of a room was selected. */
  onRoom?: (id: string) => void;
  roomSelected?: string | null;
  /** A line cabinet was activated (click, tap or Enter). */
  onCabinet?: (id: string) => void;
  /** The line card is open: cabinet doors are drawn open. */
  cabinetOpen?: boolean;
  /** Draw edge ids and show unconnected ports (editor and Tunnukset). */
  netDetail?: boolean;
  /** Highlight this network only (edge id of an edge in it) and dim the rest. */
  netEdge?: string | null;
  reducedMotion?: boolean;
  /** Equipment names (Nimet): none, ids, short or full. Default ids. */
  names?: NamesMode;
  /** Objects that must keep a readable label (selected, guided). */
  keepLabels?: Set<string>;
}

/** Fields of the run that change what the scene draws. The environment (pressure, temperature) is not one of them. */
const runView = (r: Run | null) => (r ? [r.states, r.activeMode, r.requestedMode, r.status, r.lastChanged, r.outage, r.reverseAt, r.reverseAt != null ? Math.floor(r.simMs / 200) : 0] : []);
/** Pressure-driven devices show their phase, so layouts that have them follow the pressure a few times a second. */
const deviceTick = (p: SceneProps): number => (p.run && p.layout.controls.some((c) => isDevice(c.kind)) ? Math.floor(p.run.simMs / 250) : 0);
const sameProps = (a: SceneProps, b: SceneProps): boolean => {
  const ka = Object.keys(a) as (keyof SceneProps)[], kb = Object.keys(b) as (keyof SceneProps)[];
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (k === 'run') { const x = runView(a.run), y = runView(b.run); if (x.length !== y.length || x.some((v, i) => v !== y[i]) || deviceTick(a) !== deviceTick(b)) return false; }
    else if (a[k] !== b[k]) return false;
  }
  return true;
};

function SceneImpl(p: SceneProps) {
  const { layout, run, lang, cam, size } = p;
  const z = cam.z;
  const rel = z / p.fitZ;
  const tx = size.w / 2 - cam.cx * z, ty = size.h / 2 - cam.cy * z;
  const interactive = p.interactive !== false && !!run;
  const won = run?.status === 'won';
  const indicator = layout.decor.find((d) => d.kind === 'indicator');
  const s = 1 / z;
  const tagOf = useMemo(() => { const m = new Map<string, string>(); for (const ln of layout.lines ?? []) for (const mm of ln.members) if (!m.has(mm.c)) m.set(mm.c, mm.tag); return m; }, [layout.lines]);
  // Room names keep a readable on-screen size (about 11 px) when the whole plan is fitted onto a phone.
  const view: View = p.view ?? 'kuva';
  const draw = view === 'piirustus';
  const labelK = Math.min(2.2, Math.max(1, 11 / (13 * z)));
  const dark = !!p.power && p.power !== 'normal' && !!p.camRef && !!p.sizeRef && !!p.beam;
  const visible = (id: string) => !dark || !p.lit || p.lit.has(id);
  const ordered = useMemo(() => [...layout.controls].sort((a, b) => Number(!!CONTROL_KINDS[b.kind].swing) - Number(!!CONTROL_KINDS[a.kind].swing)), [layout.controls]);
  const wallOf = (c: Control) => (isWallDevKind(c.kind) && connOf(c) === 'wall' ? { pass: passOf(layout, c) } : undefined);
  const stateOf = (c: Control) => (run ? run.states[c.id] : c.initial);
  const siOf = (c: Control) => (c.kind === 'linjakaappi' ? (p.cabinetOpen ? 1 : 0) : Math.max(0, c.states.findIndex((st) => st.id === stateOf(c))));
  const hov = p.hover && visible(p.hover) ? layout.controls.find((c) => c.id === p.hover) : undefined;
  const net = layout.net;
  const sel = p.selected ? layout.controls.find((c) => c.id === p.selected) : undefined;
  const netHi: NetHighlight | null = useMemo(() => {
    if (!net) return null;
    if (p.netEdge) { const e = net.edges.find((x) => x.id === p.netEdge); if (e) return networkOfEdge(layout, e.id); }
    if (sel && net.edges.some((e) => ('c' in e.a && e.a.c === sel.id) || ('c' in e.b && e.b.c === sel.id))) return networkOfControl(layout, sel.id);
    return null;
  }, [net, layout, p.netEdge, sel]);
  const flow = useMemo(() => (net && run ? analyse(layout, run.states, powerAvailable(layout, run)).flowEdges : undefined), [net, layout, run?.states, run?.outage]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickable = layout.controls.filter((c) => visible(c.id));
  const namesMode: NamesMode = p.names ?? 'ids';
  const labels = useMemo(() => {
    const showAll = namesMode === 'short' || namesMode === 'full' ? rel >= 0.9 : namesMode === 'ids' ? rel > 1.7 || view !== 'kuva' : false;
    const items = layout.controls.filter((c) => visible(c.id)).flatMap((c) => {
      const kept = p.selected === c.id || p.hover === c.id || !!p.keepLabels?.has(c.id);
      if (namesMode === 'none') return [];
      if (!showAll && !kept) return [];
      const text = labelFor(c, namesMode === 'ids' && (view === 'tunnukset' && rel > 1.2 || rel > 3) ? 'short' : namesMode, lang);
      if (!text) return [];
      const b = controlBox(c);
      return [{ id: c.id, x: 0, y: 0, hw: (b.w * z) / 2, hh: (b.h * z) / 2, text, priority: p.selected === c.id ? 0 : p.hover === c.id || p.keepLabels?.has(c.id) ? 0 : CONTROL_KINDS[c.kind].inert ? 2 : isReadonlyKind(c.kind) ? 4 : 3, wx: c.x, wy: c.y }];
    });
    // positions in screen px relative to the camera so the placer can test overlaps between neighbours
    const tb = contentBounds(layout);
    const placed = placeLabels(items.map((i) => ({ ...i, x: i.wx * z, y: i.wy * z })), { x0: tb.x * z, y0: tb.y * z, x1: (tb.x + tb.w) * z, y1: (tb.y + tb.h) * z });
    return placed;
  }, [layout.controls, namesMode, rel, z, view, lang, p.selected, p.hover, p.keepLabels, p.lit, dark]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <svg width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`} role="group" aria-label={layout.name[lang]} style={{ display: 'block', touchAction: 'none', userSelect: 'none' }}>
      <Defs />
      <rect width={size.w} height={size.h} fill={draw ? DRAW_BG : PAPER} onClick={() => { p.setOpen(null); p.onSelect?.(null); }} />
      <g transform={`translate(${tx} ${ty}) scale(${z})`}>
        {/* ---- the physical shelter: everything here is lit by the veil logic below, nothing in it takes pointer events ---- */}
        <g data-layer="physical" style={{ pointerEvents: 'none' }}>
          <WorldArt layout={layout} lang={lang} labelK={labelK} view={view} />
          {indicator && (
            <g transform={`translate(${indicator.x} ${indicator.y}) rotate(${indicator.rot})`}>
              <DecorSymbol kind="indicator" w={indicator.w ?? 150} h={indicator.h ?? 34} modes={layout.modes} activeMode={run?.activeMode ?? null} settling={false} lang={lang} />
            </g>
          )}
          {net && <NetLayer layout={layout} view={view} lang={lang} flow={flow} highlight={netHi} selectedEdge={p.netEdge} s={s} reduced={p.reducedMotion} ids={p.netDetail || view === 'tunnukset'} />}
          {ordered.map((c) => {
            const sid = stateOf(c);
            const si = siOf(c);
            const b = controlBox(c);
            const lab = stateLabel(c, sid)[lang];
            const active = p.hover === c.id || p.highlight?.has(c.id) || p.selected === c.id;
            const pulse = run?.lastChanged?.id === c.id ? run.lastChanged.n : 0;
            return (
              <g key={c.id} transform={`translate(${c.x} ${c.y}) rotate(${c.rot})`} data-vis={c.id}>
                <g transform={c.flip ? 'scale(-1 1)' : undefined}>
                  <ControlSymbol kind={c.kind} si={si} n={c.states.length} len={c.len ?? CONTROL_KINDS[c.kind].w} lang={lang} stateLabel={lab} names={c.states.map((x) => x.label[lang])} view={view === 'piirustus' ? 'piirustus' : 'kuva'} wall={wallOf(c)} sid={run?.states[c.id]} trap={c.trap} drive={c.drive} steps={c.steps} />
                </g>
                {view === 'tunnukset' && (
                  <g transform={`translate(${-b.lw / 2 + 2} ${-b.lh / 2 + b.lcy + 2}) scale(${Math.max(0.42, 0.55 * s * 1.6)})`}>
                    <rect x={-16} y={-16} width={32} height={32} rx={4} fill="#FFFEFA" stroke={INK} strokeWidth={1} opacity={0.94} />
                    <g transform="scale(0.5)"><ControlSymbol kind={c.kind} si={si} n={c.states.length} len={CONTROL_KINDS[c.kind].w} lang={lang} stateLabel={lab} view="piirustus" wall={wallOf(c)} /></g>
                  </g>
                )}
                {run && isDevice(c.kind) && (() => {
                  const ds = deviceState(c, localAir(layout, run, c.id).p, run.simMs, run.reverseAt);
                  const k = Math.max(1, s * 0.9);
                  return (
                    <g data-device={c.id} data-phase={ds.phase} transform={`translate(0 ${b.h / 2 + 8 * k}) scale(${k})`}>
                      <rect x={-26} y={-6} width={52} height={12} rx={6} fill="#FFFBEF" stroke={INK} strokeWidth={0.9} />
                      <rect x={-24} y={-4} width={Math.max(0, 48 * (ds.phase === 'open' ? 0 : ds.phase === 'closing' ? ds.progress : 1))} height={8} rx={4} fill={ds.phase === 'residual' ? AMBER : TEAL} opacity={0.75} />
                      <text y={3} textAnchor="middle" fontFamily={MONO} fontSize={7.5} fill={INK}>{PHASE_LABEL[ds.phase][lang]}</text>
                    </g>
                  );
                })()}
                {pulse > 0 && <circle key={pulse} className="pulse" r={Math.max(b.lw, b.lh) / 2 + 4} fill="none" stroke={AMBER} strokeWidth={2} />}
                {active && <rect x={-b.lw / 2 - 4} y={-b.lh / 2 - 4 + b.lcy} width={b.lw + 8} height={b.lh + 8} rx={5} fill="none" stroke={TEAL} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
              </g>
            );
          })}
          {labels.map((l) => {
            const c = layout.controls.find((x) => x.id === l.id)!;
            const kept = p.selected === c.id || p.hover === c.id || p.keepLabels?.has(c.id);
            return (
              <g key={'lb' + l.id} data-label={l.id} transform={`translate(${c.x} ${c.y}) scale(${s})`} style={{ pointerEvents: 'none' }}>
                {l.leader && <line x1={0} y1={0} x2={l.dx} y2={l.dy} stroke={INK} strokeWidth={0.8} opacity={0.6} />}
                <rect x={l.dx - l.w / 2} y={l.dy - l.h / 2} width={l.w} height={l.h} rx={2} fill={PAPER} fillOpacity={kept ? 0.96 : 0.82} stroke={kept ? TEAL : 'none'} strokeWidth={1} />
                <text x={l.dx} y={l.dy + 3.6} textAnchor="middle" fontFamily={MONO} fontSize={10} fill={INK} fontWeight={kept ? 700 : 400}>{l.text}</text>
              </g>
            );
          })}
          {tagOf.size > 0 && layout.controls.filter((c) => tagOf.has(c.id)).map((c) => {
            const b = controlBox(c); const t = tagOf.get(c.id)!;
            const k = Math.max(1, s * 0.9);
            const bw = Math.max(12, 5.4 * t.length + 7) * k;
            return (
              <g key={'tg' + c.id} className="tagbadge" data-tag={t} data-for={c.id} transform={`translate(${c.x + b.w / 2 - 2 * s} ${c.y - b.h / 2 + 2 * s})`}>
                <rect x={-bw / 2} y={-6.5 * k} width={bw} height={13 * k} rx={6.5 * k} fill={p.selected === c.id ? AMBER : '#FFFBEF'} stroke={INK} strokeWidth={1.1 * k} />
                <text textAnchor="middle" y={3.6 * k} fontFamily={MONO} fontWeight={700} fontSize={9.5 * k} fill={INK}>{t}</text>
              </g>
            );
          })}
          {net && (p.netDetail || view === 'tunnukset') && <OpenPorts layout={layout} s={s} hi={netHi} />}
          {p.worldOverlay}
          {won && indicator && (
            <g transform={`translate(${indicator.x} ${indicator.y})`}>
              <circle className="reward r1" r={30} fill="none" stroke={AMBER} strokeWidth={2.5} />
              <circle className="reward r2" r={30} fill="none" stroke={TEAL} strokeWidth={1.6} />
              {Array.from({ length: 10 }, (_, i) => <line key={i} className="spark" x1={0} y1={-22} x2={0} y2={-34} stroke={AMBER} strokeWidth={2} strokeLinecap="round" transform={`rotate(${i * 36})`} />)}
            </g>
          )}
        </g>
        {dark && <Darkness layout={layout} power={p.power!} camRef={p.camRef!} sizeRef={p.sizeRef!} beam={p.beam!} dark={p.dark ?? 'full'} />}
        {/* ---- interaction targets: transparent, and present only for objects the player can currently see ---- */}
        {interactive && (
          <g data-layer="targets">
            {p.onRoom && !dark && layout.rooms.map((r) => {
              const pick = () => { p.setOpen(null); p.onSelect?.(null); p.onRoom!(r.id); };
              return (
                <rect key={r.id} data-room={r.id} className="roomhit" x={r.x} y={r.y} width={r.w} height={r.h} fill="transparent" tabIndex={0} role="button"
                  aria-label={`${lang === 'fi' ? 'Huone' : 'Room'}: ${r.name[lang]}`} stroke={p.roomSelected === r.id ? TEAL : 'none'} strokeWidth={2 * s}
                  onClick={(e) => { if (p.dragged.current) return; e.stopPropagation(); pick(); }}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pick(); } }} />
              );
            })}
            {ordered.filter((c) => visible(c.id)).map((c) => {
              const sid = stateOf(c);
              const b = controlBox(c);
              const ro = isReadonlyKind(c.kind);
              return (
                <g key={c.id} transform={`translate(${c.x} ${c.y}) rotate(${c.rot})`}
                  data-cid={c.id} data-state={sid} data-selected={p.selected === c.id ? '1' : undefined} className="ctl"
                  tabIndex={0} role={ro ? 'img' : 'button'}
                  aria-label={`${accessibleName(c, lang)}: ${stateLabel(c, sid)[lang]}`}
                  onPointerEnter={(e) => { if (e.pointerType === 'mouse') p.setHover(c.id); }}
                  onPointerLeave={(e) => { if (e.pointerType === 'mouse') p.setHover(null); }}
                  onFocus={() => p.setHover(c.id)}
                  onBlur={() => p.setHover(null)}
                  onClick={(e) => {
                    if (p.dragged.current) return;
                    e.stopPropagation();
                    // Hit areas overlap at small scales. Act on the visible object whose centre is nearest the point.
                    const svg = (e.currentTarget as SVGGElement).ownerSVGElement;
                    const rect = svg?.getBoundingClientRect();
                    const t = rect ? nearestControl(pickable, ((e.clientX - rect.left) - tx) / z, ((e.clientY - rect.top) - ty) / z, 40 * s) ?? c : c;
                    p.onSelect?.(t.id);
                    if (isInertKind(t.kind)) { p.setOpen(null); p.onCabinet?.(t.id); return; }
                    if (isReadonlyKind(t.kind)) { p.setOpen(null); return; }
                    // On touch the first tap only inspects; a tap on the selected object operates it.
                    if ((e.nativeEvent as PointerEvent).pointerType === 'touch' && p.selected !== t.id) { p.setOpen(null); return; }
                    if (t.states.length > 2) p.setOpen(p.open === t.id ? null : t.id);
                    else { p.setOpen(null); p.onControl?.(t.id); }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault(); e.stopPropagation();
                      p.onSelect?.(c.id);
                      if (isInertKind(c.kind)) { p.onCabinet?.(c.id); return; }
                      if (ro) return;
                      if (c.states.length > 2) p.setOpen(p.open === c.id ? null : c.id); else p.onControl?.(c.id);
                    } else if (e.key === 'Escape') { p.setOpen(null); p.setHover(null); }
                  }}
                  style={{ cursor: ro ? 'default' : 'pointer', outline: 'none' }}>
                  <rect x={-Math.max(b.lw + 10, 40 * s) / 2} y={-Math.max(b.lh + 10, 40 * s) / 2 + b.lcy} width={Math.max(b.lw + 10, 40 * s)} height={Math.max(b.lh + 10, 40 * s)} fill="transparent" />
                </g>
              );
            })}
            {hov && (() => {
              const b = controlBox(hov);
              return (
                <g transform={`translate(${hov.x} ${hov.y - b.h / 2 - 10 * s}) scale(${s})`} style={{ pointerEvents: 'none' }}>
                  <rect x={-92} y={-30} width={184} height={26} rx={3} fill={PAPER} stroke={INK} strokeWidth={1.2} />
                  <rect x={-89} y={-27} width={178} height={20} rx={2} fill="none" stroke={INK} strokeWidth={0.5} />
                  <text x={0} y={-13} textAnchor="middle" fontFamily={SERIF} fontSize={12.5} fontWeight={700} fill={INK}>
                    <tspan fontFamily={MONO} fontSize={10.5} fill={TEAL}>{hov.id}</tspan> {hov.name[lang]}
                  </text>
                </g>
              );
            })()}
            {p.open && run && visible(p.open) && (() => {
              const c = layout.controls.find((x) => x.id === p.open);
              if (!c) return null;
              const b = controlBox(c);
              return (
                <g transform={`translate(${c.x} ${c.y + b.h / 2 + 8 * s}) scale(${s})`}>
                  {c.states.map((st, i) => {
                    const cur = run.states[c.id] === st.id;
                    const pick = () => { p.onPick?.(c.id, st.id); p.setOpen(null); };
                    return (
                      <g key={st.id} transform={`translate(-62 ${i * 30})`} role="button" tabIndex={0} aria-label={(actionLabel(c, st.id, run.states[c.id]) ?? st.label)[lang]} className="chip" data-sid={st.id}
                        onClick={(e) => { e.stopPropagation(); pick(); }}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pick(); } else if (e.key === 'Escape') p.setOpen(null); }}>
                        <rect width={124} height={26} rx={3} fill={cur ? AMBER : PAPER} stroke={INK} strokeWidth={1.2} />
                        <rect x={2.5} y={2.5} width={119} height={21} rx={2} fill="none" stroke={INK} strokeWidth={0.5} />
                        <text x={62} y={17.5} textAnchor="middle" fontFamily={SERIF} fontSize={13} fontWeight={cur ? 700 : 500} fill={INK}>{(actionLabel(c, st.id, run.states[c.id]) ?? st.label)[lang]}</text>
                      </g>
                    );
                  })}
                </g>
              );
            })()}
          </g>
        )}
      </g>
      {!draw && <rect width={size.w} height={size.h} fill="url(#vignette)" style={{ pointerEvents: 'none' }} />}
      {!draw && <rect width={size.w} height={size.h} filter="url(#paper)" style={{ pointerEvents: 'none' }} />}
      {p.children}
    </svg>
  );
}

export const Scene = memo(SceneImpl, sameProps);
