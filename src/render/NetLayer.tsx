// Drawing of the functional network in the three visual layers. This is only a picture of the explicit network
// (edges, junctions, ports): no decoration here ever creates or implies a connection.
import { memo } from 'react';
import type { Lang, Layout, Medium, NetEdge } from '../engine/types';
import { edgeFault } from '../engine/network';
import { edgePoints, isFreeEnd, pathD, portsWorld } from '../engine/netgeo';
import { edgeAtPort } from '../engine/netOps';
import { AMBER, INK, MONO, TEAL } from './palette';
import type { View } from './symbols';

export const MEDIUM_COLOR: Record<Medium, string> = { air: '#E7E0CC', water: '#9CC3D8', sewer: '#C9A97E' };
const BAD = '#B4452F';

export interface NetHighlight { edges: Set<string>; ctls: Set<string>; junctions: Set<string> }

interface Props {
  layout: Layout; view: View; lang: Lang;
  /** Edges carrying effective flow in the current run (game only). */
  flow?: Set<string>;
  /** When set, everything outside this network is dimmed and the network gets a halo. */
  highlight?: NetHighlight | null;
  selectedEdge?: string | null;
  /** Scale of one screen pixel in world units, for symbols that keep their screen size. */
  s: number;
  reduced?: boolean;
  /** Show the edge ids (Tunnukset). */
  ids?: boolean;
}

function EdgePath({ e, layout, view, flow, dim, halo, selected, reduced }: { e: NetEdge; layout: Layout; view: View; flow: boolean; dim: boolean; halo: boolean; selected: boolean; reduced?: boolean }) {
  const pts = edgePoints(layout, e);
  if (pts.length < 2) return null;
  const d = pathD(pts);
  const bad = !!edgeFault(layout, e);
  const draw = view === 'piirustus';
  const w = e.medium === 'air' ? 8 : e.medium === 'water' ? 4.6 : 5.6;
  const op = dim ? 0.22 : 1;
  const common = { fill: 'none', strokeLinejoin: 'round' as const, strokeLinecap: 'butt' as const };
  return (
    <g data-edge={e.id} data-medium={e.medium} data-state={bad ? 'dangling' : flow ? 'flow' : 'idle'} opacity={op}>
      {(halo || selected) && <path d={d} {...common} stroke={AMBER} strokeWidth={w + 8} opacity={selected ? 0.55 : 0.32} strokeLinecap="round" />}
      {draw ? (
        <path d={d} {...common} stroke={bad ? BAD : INK} strokeWidth={e.medium === 'air' ? 2.4 : 1.6} strokeDasharray={e.medium === 'water' ? '7 3' : e.medium === 'sewer' ? '2 3 8 3' : undefined} />
      ) : (
        <>
          <path d={d} {...common} stroke={INK} strokeWidth={w + 2.2} strokeDasharray={bad ? '5 3' : undefined} />
          <path d={d} {...common} stroke={bad ? '#E9C9BF' : flow ? '#BFD9D3' : MEDIUM_COLOR[e.medium]} strokeWidth={w} />
          {e.medium === 'air' && <path d={d} {...common} stroke={INK} strokeWidth={0.7} strokeDasharray="1 7" opacity={0.5} />}
          {e.medium === 'sewer' && <path d={d} {...common} stroke="#7a5a36" strokeWidth={1} strokeDasharray="6 4" opacity={0.7} />}
          {flow && !reduced && <path className="flowdash" d={d} {...common} stroke={TEAL} strokeWidth={2} strokeDasharray="5 9" strokeLinecap="round" />}
          {flow && reduced && <path d={d} {...common} stroke={TEAL} strokeWidth={1.6} strokeDasharray="5 9" strokeLinecap="round" />}
        </>
      )}
    </g>
  );
}

/** Ducts, pipes and junctions. Drawn under the equipment so that no symbol is obscured. */
function NetImpl({ layout, view, lang, flow, highlight, selectedEdge, s, reduced, ids }: Props) {
  const net = layout.net;
  if (!net) return null;
  const hi = highlight ?? null;
  return (
    <g data-layer="network" style={{ pointerEvents: 'none' }}>
      {net.edges.map((e) => (
        <EdgePath key={e.id} e={e} layout={layout} view={view} flow={!!flow?.has(e.id)} dim={!!hi && !hi.edges.has(e.id)} halo={!!hi && hi.edges.has(e.id)} selected={selectedEdge === e.id} reduced={reduced} />
      ))}
      {ids && net.edges.map((e) => {
        const pts = edgePoints(layout, e); if (pts.length < 2) return null;
        let best = 0, bl = -1;
        for (let i = 0; i + 1 < pts.length; i++) { const L = Math.abs(pts[i + 1].x - pts[i].x) + Math.abs(pts[i + 1].y - pts[i].y); if (L > bl) { bl = L; best = i; } }
        const x = (pts[best].x + pts[best + 1].x) / 2, y = (pts[best].y + pts[best + 1].y) / 2;
        return <text key={'t' + e.id} x={x} y={y - 5 * s} textAnchor="middle" fontFamily={MONO} fontSize={9 * s} fill={INK} stroke="#FFFDF5" strokeWidth={2.4 * s} paintOrder="stroke" opacity={hi && !hi.edges.has(e.id) ? 0.25 : 0.85}>{e.id}</text>;
      })}
      {net.junctions.map((j) => (
        <g key={j.id} data-junction={j.id} opacity={hi && !hi.junctions.has(j.id) ? 0.25 : 1}>
          <circle cx={j.x} cy={j.y} r={5.6} fill={INK} />
          <circle cx={j.x} cy={j.y} r={3.4} fill={view === 'piirustus' ? '#FFFDF5' : MEDIUM_COLOR[j.medium]} />
          <circle cx={j.x} cy={j.y} r={1.3} fill={INK} />
        </g>
      ))}
      {/* dangling ends: a visible mark, never a connection */}
      {net.edges.flatMap((e) => (['a', 'b'] as const).map((end) => {
        const ep = e[end];
        if (!isFreeEnd(ep)) return null;
        const r = 5 * Math.max(1, s * 1.2);
        return (
          <g key={`${e.id}${end}`} data-dangling={e.id} transform={`translate(${ep.x} ${ep.y})`} opacity={hi && !hi.edges.has(e.id) ? 0.25 : 1}>
            <circle r={r + 2} fill="#FFF6E3" stroke={BAD} strokeWidth={1.4 * Math.max(1, s)} />
            <path d={`M${-r * 0.6} ${-r * 0.6}L${r * 0.6} ${r * 0.6}M${r * 0.6} ${-r * 0.6}L${-r * 0.6} ${r * 0.6}`} stroke={BAD} strokeWidth={1.8 * Math.max(1, s)} strokeLinecap="round" />
          </g>
        );
      }))}
      <title>{lang === 'fi' ? 'Yhteydet' : 'Connections'}</title>
    </g>
  );
}
export const NetLayer = memo(NetImpl);

/** Ports that have no connection: a small hollow ring. Drawn above the equipment. */
export function OpenPorts({ layout, s, hi }: { layout: Layout; s: number; hi?: NetHighlight | null }) {
  if (!layout.net) return null;
  return (
    <g data-layer="ports" style={{ pointerEvents: 'none' }}>
      {layout.controls.flatMap((c) => portsWorld(c).map(({ port, at }) => {
        const wired = !!edgeAtPort(layout, c.id, port.id);
        if (wired) return null;
        const r = 3.4 * Math.max(1, s * 1.1);
        return <circle key={`${c.id}.${port.id}`} data-open-port={`${c.id}.${port.id}`} cx={at.x} cy={at.y} r={r} fill="#FFFDF5" stroke={INK} strokeWidth={1.2 * Math.max(1, s)} opacity={hi && !hi.ctls.has(c.id) ? 0.2 : 0.9} />;
      }))}
    </g>
  );
}
