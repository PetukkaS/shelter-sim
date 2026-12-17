import { useMemo } from 'react';
import type { Control, ControlKind, Lang, Layout } from '../engine/types';
import { CONTROL_KINDS, DECOR_KINDS, isInertKind } from '../engine/kinds';
import { controlBox } from '../engine/geometry';
import { tagOf } from '../engine/lines';
import { contentBounds } from './bounds';
import { LineSymbol } from './linesym';
import { AMBER, INK, MONO, SERIF } from './palette';

/**
 * Technical reference plan of the shelter for the line card. It is built from the same layout and the same stable
 * object ids as the illustrated game, but it takes NO run: no state, no match, no count can reach it, and every
 * symbol is a neutral reference symbol. It is a drawing, not a mirror of the shelter.
 */
const W = '#FFFEFA';
const k = { stroke: INK, strokeWidth: 1.5, fill: 'none', strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
const f = { stroke: INK, strokeWidth: 0.9, fill: 'none', strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
const noop = { si: 0, n: 2, lang: 'fi', stateLabel: '' } as const;

/** Neutral symbol of one kind. Door leaves are drawn closed with their swing shown dashed (opening direction). */
export function RefSymbol({ kind }: { kind: ControlKind }) {
  switch (kind) {
    case 'pdoor': return (
      <g>
        <rect {...k} x={-37} y={-6} width={8} height={12} fill={INK} /><rect {...k} x={29} y={-6} width={8} height={12} fill={INK} />
        <rect {...k} x={-30} y={-3.5} width={60} height={7} fill={W} /><path d="M-26 0H26" {...f} />
        <path d="M-30 0V-60" {...f} strokeDasharray="4 3" /><path d="M30 0A60 60 0 0 0 -30 -60" {...f} strokeDasharray="3 3" />
        <circle cx={-30} cy={0} r={3} fill={INK} />
      </g>
    );
    case 'gdoor': return (
      <g>
        <rect {...k} x={-35} y={-5} width={6} height={10} fill={W} /><rect {...k} x={29} y={-5} width={6} height={10} fill={W} />
        <path d="M-30 -2H30M-30 2H30" {...k} strokeWidth={1.1} /><path d="M-30 0H30" {...f} strokeDasharray="1.5 2.5" />
        <path d="M-30 0V-60" {...f} strokeDasharray="4 3" /><path d="M30 0A60 60 0 0 0 -30 -60" {...f} strokeDasharray="3 3" />
        <circle cx={-30} cy={0} r={2.2} fill={INK} />
      </g>
    );
    case 'door': return (
      <g>
        <rect {...k} x={-33} y={-3} width={6} height={6} fill={INK} /><rect {...k} x={27} y={-3} width={6} height={6} fill={INK} />
        <path d="M-30 0H30" {...k} strokeWidth={2.2} /><path d="M-30 0V-60" {...f} strokeDasharray="4 3" /><path d="M30 0A60 60 0 0 0 -30 -60" {...f} strokeDasharray="3 3" />
      </g>
    );
    case 'valve': case 'wvalve': case 'svalve': return (
      <g>
        <path d="M-23 0H23" {...k} /><path d="M-10 -9L10 9V-9L-10 9Z" {...k} fill={W} /><path d="M0 0V-12" {...k} /><path d="M-6 -12H6" {...k} strokeWidth={2.4} />
        {kind !== 'valve' && <g><circle cx={0} cy={-18} r={5.5} {...f} fill={W} /><text y={-15.4} textAnchor="middle" fontFamily={MONO} fontSize={7.5} fontWeight={700} fill={INK}>{kind === 'wvalve' ? 'V' : 'J'}</text></g>}
        {kind === 'svalve' && <path d="M-23 7H23" {...f} strokeDasharray="5 2" />}
      </g>
    );
    case 'damper': return (
      <g>
        <rect {...k} x={-25} y={-12} width={50} height={24} fill={W} /><path d="M-10 8L10 -8" {...k} strokeWidth={3} /><circle r={2.2} fill={INK} />
        <path d="M-12 18A14 14 0 0 0 12 18" {...f} />
      </g>
    );
    case 'filter': return (
      <g>
        <rect {...k} x={-14} y={-24} width={28} height={48} rx={6} fill={W} />
        {[-16, -8, 0, 8, 16].map((y) => <path key={y} d={`M-12 ${y}L12 ${y + 6}`} {...f} />)}
        <path d="M-14 -9H-26M14 10H26" {...k} />
      </g>
    );
    case 'elcab': return (
      <g>
        <rect {...k} x={-29} y={-14} width={58} height={28} fill={W} /><path d="M0 -14V14" {...f} />
        <g transform="translate(14 0)"><circle {...k} r={8} fill={W} /><path d="M0 0V-7" {...k} strokeWidth={2.4} /></g><path d="M-22 4L-18 -3L-14 4Z" {...f} />
      </g>
    );
    default: return <LineSymbol kind={kind} {...noop} n={CONTROL_KINDS[kind].states.length} si={kind === 'pesc' || kind === 'phatch' || kind === 'fanunit' || kind === 'generator' ? 0 : kind === 'linjakaappi' ? 0 : 1} />;
  }
}

const KEEP_DECOR = new Set(['pillar', 'stairs', 'duct', 'pipe', 'cabletray']);

interface Props {
  layout: Layout; lang: Lang;
  selected: string | null; hover: string | null;
  onSelect: (id: string | null) => void; onHover: (id: string | null) => void;
}

/** Orthogonal connector between two object centres: horizontal first, then vertical. */
const route = (a: Control, b: Control) => `M${a.x} ${a.y}H${b.x}V${b.y}`;

export function TechPlan({ layout, lang, selected, hover, onSelect, onHover }: Props) {
  const bounds = useMemo(() => contentBounds(layout), [layout]);
  const pad = 36;
  const vb = { x: bounds.x - pad, y: bounds.y - pad, w: bounds.w + pad * 2, h: bounds.h + pad * 2 + 30 };
  const byId = useMemo(() => new Map(layout.controls.map((c) => [c.id, c])), [layout.controls]);
  const lineOf = useMemo(() => { const m = new Map<string, string>(); for (const ln of layout.lines ?? []) for (const mm of ln.members) if (!m.has(mm.c)) m.set(mm.c, ln.id); return m; }, [layout.lines]);
  const T = 7;
  return (
    <svg className="techplan" viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} role="group" aria-label={lang === 'fi' ? 'Tekninen pohjapiirros' : 'Technical floor plan'} data-testid="techplan">
      <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill={W} />
      {layout.rooms.map((r) => <rect key={'f' + r.id} x={r.x} y={r.y} width={r.w} height={r.h} fill="#FFFFFF" />)}
      {layout.decor.filter((d) => KEEP_DECOR.has(d.kind)).map((d) => {
        const dk = DECOR_KINDS[d.kind]; const w = d.w ?? dk.w, h = d.h ?? dk.h;
        return (
          <g key={d.id} transform={`translate(${d.x} ${d.y}) rotate(${d.rot})`} opacity={0.5}>
            {d.kind === 'pillar' ? <rect x={-w / 2} y={-h / 2} width={w} height={h} fill={INK} /> : <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="none" stroke={INK} strokeWidth={0.9} strokeDasharray={d.kind === 'cabletray' ? '1 3' : d.kind === 'pipe' ? undefined : '6 3'} />}
          </g>
        );
      })}
      {/* walls: solid black, openings are clean gaps with jamb ticks */}
      <g>
        {layout.rooms.map((r) => <rect key={'a' + r.id} x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke={INK} strokeWidth={T} />)}
        {layout.walls.map((s) => <line key={'b' + s.id} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={INK} strokeWidth={T} strokeLinecap="square" />)}
        {layout.openings.map((o) => {
          const hz = o.dir === 'h';
          return (
            <g key={o.id}>
              <rect x={hz ? o.x : o.x - (T + 2) / 2} y={hz ? o.y - (T + 2) / 2 : o.y} width={hz ? o.len : T + 2} height={hz ? T + 2 : o.len} fill="#FFFFFF" />
              <path d={hz ? `M${o.x} ${o.y - 7}V${o.y + 7}M${o.x + o.len} ${o.y - 7}V${o.y + 7}` : `M${o.x - 7} ${o.y}H${o.x + 7}M${o.x - 7} ${o.y + o.len}H${o.x + 7}`} stroke={INK} strokeWidth={2.2} />
            </g>
          );
        })}
      </g>
      {layout.rooms.map((r) => (
        <text key={'n' + r.id} x={r.x + 12} y={r.y + 24} fontFamily={SERIF} fontStyle="italic" fontSize={13} fill={INK} opacity={0.62} stroke="#FFFFFF" strokeWidth={3} paintOrder="stroke">{r.name[lang] || r.name.fi}</text>
      ))}
      {/* physical connections between members of a line (reference only) */}
      {(layout.lines ?? []).flatMap((ln) => (ln.links ?? []).map(([a, b], i) => {
        const ca = byId.get(a), cb = byId.get(b);
        if (!ca || !cb) return null;
        return <path key={`${ln.id}${a}${b}${i}`} className="plink" d={route(ca, cb)} fill="none" stroke={INK} strokeWidth={1.7} strokeDasharray="7 4" opacity={0.55} />;
      }))}
      {layout.controls.map((c) => {
        const b = controlBox(c);
        const on = selected === c.id || hover === c.id;
        const tag = tagOf(layout, c.id);
        const inert = isInertKind(c.kind);
        const label = tag ? `${tag} · ${c.id}` : c.id;
        const swing = !!CONTROL_KINDS[c.kind].swing;
        const sw = Math.max(b.lw, 40), sh = Math.max(b.lh, 30);
        return (
          <g key={c.id} className={`psym ${on ? 'on' : ''}`} data-cid={c.id} data-tag={tag ?? ''} data-line={lineOf.get(c.id) ?? ''} tabIndex={0} role="button"
            aria-label={`${tag ?? ''} ${c.id} ${c.name[lang]}`.trim()}
            onPointerEnter={() => onHover(c.id)} onPointerLeave={() => onHover(null)} onFocus={() => onHover(c.id)} onBlur={() => onHover(null)}
            onClick={(e) => { e.stopPropagation(); onSelect(selected === c.id ? null : c.id); }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(selected === c.id ? null : c.id); } }}
            style={{ cursor: 'pointer', outline: 'none' }}>
            <g transform={`translate(${c.x} ${c.y})`}>
              {on && <rect x={-(swap(c) ? sh : sw) / 2 - 6} y={-(swap(c) ? sw : sh) / 2 - 6 + (swing ? (swap(c) ? 0 : -sh / 2 + 12) : 0)} width={(swap(c) ? sh : sw) + 12} height={(swap(c) ? sw : sh) + 12} rx={7} fill={AMBER} opacity={0.28} stroke={AMBER} strokeWidth={2.4} />}
              <g transform={`rotate(${c.rot})${c.flip ? ' scale(-1 1)' : ''}`}>
                <g transform={inert ? 'scale(0.9)' : undefined}><RefSymbol kind={c.kind} /></g>
              </g>
              <rect x={-Math.max(sw, 44) / 2} y={-Math.max(sh, 44) / 2} width={Math.max(sw, 44)} height={Math.max(sh, 44)} fill="transparent" />
            </g>
            <g transform={`translate(${c.x} ${c.y + (swap(c) ? b.h / 2 : Math.min(b.h, swing ? 20 : b.h) / 2) + 11})`}>
              <text textAnchor="middle" fontFamily={MONO} fontWeight={on ? 800 : 700} fontSize={10.5} fill={INK} stroke="#FFFFFF" strokeWidth={3.2} paintOrder="stroke">{label}</text>
            </g>
          </g>
        );
      })}
    </svg>
  );
}
const swap = (c: Control) => c.rot === 90 || c.rot === 270;

/** Compact legend: one neutral symbol per kind present, with its code and name. */
export function PlanLegend({ layout, lang }: { layout: Layout; lang: Lang }) {
  const kinds = useMemo(() => [...new Set(layout.controls.map((c) => c.kind))] as ControlKind[], [layout.controls]);
  return (
    <ul className="plegend" data-testid="plan-legend" aria-label={lang === 'fi' ? 'Selite' : 'Legend'}>
      {kinds.map((kd) => (
        <li key={kd}>
          <svg viewBox="-42 -34 84 68" width={34} height={28} aria-hidden="true"><g transform={CONTROL_KINDS[kd].swing ? 'translate(0 14) scale(0.62)' : 'scale(0.78)'}><RefSymbol kind={kd} /></g></svg>
          <span><b>{CONTROL_KINDS[kd].code}</b> {CONTROL_KINDS[kd].name[lang]}</span>
        </li>
      ))}
    </ul>
  );
}
