import { useMemo, useRef } from 'react';
import type { Lang, Layout, Line, Mode, Run } from '../engine/types';
import { matchingModes, stateLabel } from '../engine/engine';
import { CONTROL_KINDS, isReadonlyKind } from '../engine/kinds';
import { lt, tr } from '../i18n';
import { ControlSymbol } from '../render/symbols';
import { LocatorMap } from './LineCard';
import type { Cam } from '../render/useCamera';
import { AMBER, INK, TEAL } from '../render/palette';

const CW = 92, CH = 76, COLS = 3;
export interface Node { c: string; tag: string; x: number; y: number }

/** Schematic positions: the authored ones (0..100 of the drawing box) or an automatic serpentine run. */
export function schematicNodes(line: Line): { nodes: Node[]; w: number; h: number } {
  const rows = Math.max(1, Math.ceil(line.members.length / COLS));
  const w = COLS * CW, h = rows * CH;
  const nodes = line.members.map((m, i) => {
    const row = Math.floor(i / COLS), col0 = i % COLS, col = row % 2 ? COLS - 1 - col0 : col0;
    const p = line.pos?.[m.c];
    return { c: m.c, tag: m.tag, x: p ? (p.x / 100) * w : col * CW + CW / 2, y: p ? (p.y / 100) * h : row * CH + CH / 2 };
  });
  return { nodes, w, h };
}

interface P {
  layout: Layout; lang: Lang; run: Run; refCol: string | null; setRefCol: (m: string | null) => void;
  lineId: string | null; setLineId: (id: string) => void;
  selected: string | null; onSelect: (id: string | null, focus?: boolean) => void;
  hover: string | null; setHover: (id: string | null) => void;
  setOpen: (b: boolean) => void; cam: Cam; size: { w: number; h: number };
  onFocus: (id: string | null, x: number, y: number) => void;
}

const cellState = (m: Mode | undefined, cid: string, cur: string) => (!m ? 'n' : m.requires[cid] === undefined ? 'd' : m.requires[cid] === cur ? 'ok' : 'bad');

/** Docked linjakortti: Linjat index, numbered schematic, component by mode matrix and a locator inset. */
export function LineCards(p: P) {
  const { layout, lang, run } = p;
  const lines = layout.lines ?? [];
  const line = lines.find((l) => l.id === p.lineId) ?? lines[0];
  const mode = layout.modes.find((m) => m.id === p.refCol);
  const matches = matchingModes(layout, run);
  const { nodes, w, h } = useMemo(() => schematicNodes(line), [line]);
  const members = useMemo(() => new Set(line.members.map((m) => m.c)), [line]);
  const refs = useRef<Record<string, HTMLTableRowElement | null>>({});
  const ctlOf = (id: string) => layout.controls.find((c) => c.id === id);
  const pick = (id: string) => { const c = ctlOf(id); if (!c) return; p.onSelect(id); p.onFocus(id, c.x, c.y); };
  return (
    <>
      <div className="card-head">
        <h2>{tr(lang, 'card')}</h2>
        <span className="sub">{lt(lang, layout.name)}</span>
        <button className="icon" onClick={() => p.setOpen(false)} aria-label={tr(lang, 'collapse')} title={tr(lang, 'collapse')}>⟩</button>
      </div>
      <div className="card-body" data-testid="linecard" data-line={line.id}>
        <nav className="linjat" aria-label={tr(lang, 'lines')}>
          {lines.map((l) => (
            <button key={l.id} data-line={l.id} aria-pressed={l.id === line.id} className={l.id === line.id ? 'on' : ''} onClick={() => p.setLineId(l.id)}>
              <b>{l.id}</b> {lt(lang, l.name)}
            </button>
          ))}
        </nav>
        <h3 className="lname"><span className="lid">{line.id}</span> {lt(lang, line.name)} <small>{line.cabinet}</small></h3>
        <div className="cols" role="group" aria-label={tr(lang, 'target')}>
          {layout.modes.map((m) => (
            <button key={m.id} data-mode={m.id} className={`col ${m.id === p.refCol ? 'on' : ''} ${matches.includes(m.id) ? 'match' : ''}`} aria-pressed={m.id === p.refCol}
              onClick={() => p.setRefCol(m.id === p.refCol ? null : m.id)}>
              {m.name[lang]}{m.term === 'valmiustila' && <i className="rdy">{tr(lang, 'readiness')}</i>}
            </button>
          ))}
        </div>
        <div className="matches" aria-live="polite">
          <span className="k">{tr(lang, 'matches')}:</span>{' '}
          {matches.length ? matches.map((m) => <b key={m} className="pill">{layout.modes.find((x) => x.id === m)!.name[lang]}</b>) : <i>{tr(lang, 'noMatch')}</i>}
        </div>
        <svg className="schem" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${tr(lang, 'schematic')} ${line.id}`} data-testid="schematic">
          {nodes.slice(1).map((n, i) => {
            const a = nodes[i];
            return <g key={n.c}><path d={`M${a.x} ${a.y}L${n.x} ${n.y}`} stroke={INK} strokeWidth={2.4} opacity={0.5} fill="none" strokeLinecap="round" /><path d={`M${(a.x + n.x) / 2} ${(a.y + n.y) / 2}m-4 -4l5 4l-5 4`} stroke={INK} strokeWidth={1.2} fill="none" opacity={0.6} /></g>;
          })}
          {nodes.map((n) => {
            const c = ctlOf(n.c);
            if (!c) return null;
            const cur = run.states[c.id];
            const st = cellState(mode, c.id, cur);
            const sel = p.selected === c.id || p.hover === c.id;
            const sw = !!CONTROL_KINDS[c.kind].swing;
            const si = Math.max(0, c.states.findIndex((s) => s.id === cur));
            return (
              <g key={c.id} className="snode" data-cid={c.id} data-tag={n.tag} transform={`translate(${n.x} ${n.y})`} tabIndex={0} role="button" aria-label={`${n.tag} ${c.id} ${c.name[lang]}: ${stateLabel(c, cur)[lang]}`}
                onClick={() => pick(c.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(c.id); } }}
                onPointerEnter={() => p.setHover(c.id)} onPointerLeave={() => p.setHover(null)}>
                <rect x={-CW / 2 + 6} y={-CH / 2 + 4} width={CW - 12} height={CH - 8} rx={5} fill="#FFFEFA" stroke={sel ? AMBER : st === 'ok' ? TEAL : st === 'bad' ? AMBER : INK} strokeWidth={sel ? 3 : st === 'n' ? 1 : 2} strokeDasharray={st === 'd' ? '4 3' : undefined} />
                <g transform={`translate(0 ${sw ? 12 : -4}) scale(${sw ? 0.3 : c.kind === 'panel' ? 0.42 : 0.6})`} style={{ pointerEvents: 'none' }}>
                  <ControlSymbol kind={c.kind} si={si} n={c.states.length} len={CONTROL_KINDS[c.kind].w} lang={lang} stateLabel="" view="piirustus" />
                </g>
                <circle cx={-CW / 2 + 16} cy={-CH / 2 + 14} r={9} fill={sel ? AMBER : '#FFFBEF'} stroke={INK} strokeWidth={1.3} />
                <text x={-CW / 2 + 16} y={-CH / 2 + 17.5} textAnchor="middle" fontFamily="ui-monospace,monospace" fontWeight={700} fontSize={n.tag.length > 2 ? 8 : 10.5} fill={INK}>{n.tag}</text>
                <text y={CH / 2 - 6} textAnchor="middle" fontSize={9.5} fontFamily="ui-monospace,monospace" fill={INK}>{c.id} · {stateLabel(c, cur)[lang]}</text>
              </g>
            );
          })}
        </svg>
        <div className="tablewrap">
          <table className="matrix" data-testid="matrix">
            <thead>
              <tr>
                <th className="corner">{tr(lang, 'element')} · {tr(lang, 'now').toLowerCase()}</th>
                {layout.modes.map((m) => (
                  <th key={m.id} className={m.id === p.refCol ? 'ref' : ''}>{m.name[lang]}{matches.includes(m.id) && <span className="tick" title={tr(lang, 'matches')}>●</span>}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {line.members.map((m) => {
                const c = ctlOf(m.c);
                if (!c) return null;
                const cur = run.states[c.id];
                const sel = p.selected === c.id;
                return (
                  <tr key={c.id} ref={(el) => { refs.current[c.id] = el; }} className={`row ${sel ? 'sel' : ''} ${p.hover === c.id ? 'hot' : ''} ${isReadonlyKind(c.kind) ? 'ro' : ''}`} data-cid={c.id} data-tag={m.tag}
                    aria-selected={sel} tabIndex={0}
                    onPointerEnter={() => p.setHover(c.id)} onPointerLeave={() => p.setHover(null)}
                    onClick={() => pick(c.id)} onKeyDown={(e) => { if (e.key === 'Enter') pick(c.id); }}>
                    <th scope="row">
                      <span className="tagn">{m.tag}</span> <span className="rid">{c.id}</span> <span className="rname">{c.name[lang]}</span>
                      <span className="rnow" title={tr(lang, 'now')}>{stateLabel(c, cur)[lang]}</span>
                    </th>
                    {layout.modes.map((md) => {
                      const req = md.requires[c.id];
                      const cls = req === undefined ? 'dash' : req === cur ? 'ok' : 'bad';
                      return <td key={md.id} className={`${cls} ${md.id === p.refCol ? 'ref' : ''}`} data-req={req ?? ''}>{req === undefined ? <span aria-label={lang === 'fi' ? 'ei rajattu' : 'unconstrained'}>–</span> : stateLabel(c, req)[lang]}</td>;
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="legend"><span className="sw ok" />{lang === 'fi' ? 'täyttyy' : 'met'} <span className="sw bad" />{lang === 'fi' ? 'ei täyty' : 'not met'} <span className="sw dash" />– {lang === 'fi' ? 'ei rajattu' : 'unconstrained'}</p>
        <div className="maprow inset"><LocatorMap layout={layout} lang={lang} run={run} refCol={p.refCol} hover={p.hover} setHover={p.setHover} cam={p.cam} size={p.size}
          members={members} selected={p.selected} onPick={(id, x, y) => { if (id) p.onSelect(id); p.onFocus(id, x, y); }} compact /></div>
        <p className="fict">{tr(lang, 'cardNote')}</p>
        {mode && <p className="reftxt">{tr(lang, 'reference')}: <b>{mode.name[lang]}</b></p>}
      </div>
    </>
  );
}
