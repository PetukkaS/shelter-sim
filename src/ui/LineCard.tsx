import { useMemo } from 'react';
import type { Lang, Layout, Run } from '../engine/types';
import { matchingModes, stateLabel } from '../engine/engine';
import { isReadonlyKind } from '../engine/kinds';
import { TERMS } from '../engine/terminology';
import { lt, tr } from '../i18n';
import { controlBox } from '../render/Scene';
import type { Cam } from '../render/useCamera';
import { AMBER, INK, TEAL } from '../render/palette';

interface MapProps {
  layout: Layout; lang: Lang; run: Run; refCol: string | null; hover: string | null; setHover: (id: string | null) => void;
  cam?: Cam; size?: { w: number; h: number }; onPick: (id: string | null, x: number, y: number) => void; compact?: boolean;
  /** Objects of the open line: others are drawn faint. */
  members?: Set<string>; selected?: string | null;
}

/** Locator map derived from the same geometry as the drawing. */
export function LocatorMap({ layout, lang, run, refCol, hover, setHover, cam, size, onPick, compact, members, selected }: MapProps) {
  const mode = layout.modes.find((m) => m.id === refCol);
  const { w, h } = layout.world;
  const r = Math.max(7, Math.min(w, h) / (compact ? 34 : 38));
  const ids = useMemo(() => layout.rooms, [layout.rooms]);
  const vp = cam && size ? { x: cam.cx - size.w / cam.z / 2, y: cam.cy - size.h / cam.z / 2, w: size.w / cam.z, h: size.h / cam.z } : null;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="locator" role="img" aria-label={tr(lang, 'map')}
      onClick={(e) => {
        const b = e.currentTarget.getBoundingClientRect();
        onPick(null, ((e.clientX - b.left) / b.width) * w, ((e.clientY - b.top) / b.height) * h);
      }}>
      <rect width={w} height={h} fill="#F7EFDC" />
      {layout.rock && <rect width={w} height={h} fill="url(#hatchSoftMap)" opacity={0.7} />}
      <defs><pattern id="hatchSoftMap" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><line x1="0" y1="0" x2="0" y2="12" stroke={INK} strokeWidth="1.4" opacity="0.22" /></pattern></defs>
      {ids.map((rm) => (
        <g key={rm.id}>
          <rect x={rm.x} y={rm.y} width={rm.w} height={rm.h} fill="#FBF6E8" stroke={INK} strokeWidth={Math.max(2, w / 300)} />
          {w / rm.w < 6 && <text x={rm.x + 8} y={rm.y + r * 1.9} fontSize={r * 1.6} fontStyle="italic" fontFamily="Georgia,serif" fill={INK} opacity={0.6}>{rm.name[lang] || rm.name.fi}</text>}
        </g>
      ))}
      {layout.walls.map((s) => <line key={s.id} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={INK} strokeWidth={Math.max(2, w / 300)} />)}
      {layout.openings.map((o) => <rect key={o.id} x={o.dir === 'h' ? o.x : o.x - 3} y={o.dir === 'h' ? o.y - 3 : o.y} width={o.dir === 'h' ? o.len : 6} height={o.dir === 'h' ? 6 : o.len} fill="#FBF6E8" />)}
      {layout.controls.map((c) => {
        const req = mode?.requires[c.id];
        const cur = run.states[c.id];
        const state = !mode ? 'n' : req === undefined ? 'd' : req === cur ? 'ok' : 'bad';
        const hv = hover === c.id || selected === c.id;
        const faint = members && !members.has(c.id) && !hv;
        const b = controlBox(c);
        return (
          <g key={c.id} className="mapdot" data-cid={c.id} opacity={faint ? 0.3 : 1}
            onPointerEnter={() => setHover(c.id)} onPointerLeave={() => setHover(null)}
            onClick={(e) => { e.stopPropagation(); onPick(c.id, c.x, c.y); }}>
            <circle cx={c.x} cy={c.y} r={(hv ? 1.7 : 1) * r + 4} fill="transparent" />
            <circle cx={c.x} cy={c.y} r={(hv ? 1.7 : 1) * r} fill={state === 'ok' ? TEAL : state === 'bad' ? AMBER : state === 'd' ? 'transparent' : '#fff8e5'} stroke={INK} strokeWidth={hv ? 3.4 : 2} strokeDasharray={state === 'd' ? '3 3' : undefined} />
            {hv && (
              <g transform={`translate(${Math.min(w - 120, Math.max(0, c.x - 50))} ${Math.max(r * 4, c.y - b.h / 2 - r * 2)})`}>
                <rect x={-4} y={-r * 2.6} width={r * 14} height={r * 3.2} fill="#FFFBEF" stroke={INK} strokeWidth={1.6} />
                <text y={-r * 0.7} x={2} fontSize={r * 1.5} fontFamily="ui-monospace,monospace" fill={INK}>{c.id} {c.name[lang]}</text>
              </g>
            )}
          </g>
        );
      })}
      {vp && <rect x={vp.x} y={vp.y} width={vp.w} height={vp.h} fill="rgba(217,154,54,0.1)" stroke={AMBER} strokeWidth={Math.max(3, w / 180)} pointerEvents="none" />}
    </svg>
  );
}

interface CardProps {
  layout: Layout; lang: Lang; run: Run; refCol: string | null; setRefCol: (m: string | null) => void;
  hover: string | null; setHover: (id: string | null) => void; open: boolean; setOpen: (b: boolean) => void;
  cam: Cam; size: { w: number; h: number }; onPick: (id: string | null, x: number, y: number) => void;
}

export function LineCard(p: CardProps) {
  const { layout, lang, run } = p;
  const mode = layout.modes.find((m) => m.id === p.refCol);
  const matches = matchingModes(layout, run);
  const groups = layout.groups.filter((g) => layout.controls.some((c) => c.group === g.id));
  const ungrouped = layout.controls.filter((c) => !layout.groups.some((g) => g.id === c.group));
  const rowFor = (cid: string) => {
    const c = layout.controls.find((x) => x.id === cid)!;
    const cur = run.states[c.id];
    return (
      <tr key={c.id} className={`row ${p.hover === c.id ? 'hot' : ''} ${isReadonlyKind(c.kind) ? 'ro' : ''}`} data-cid={c.id} tabIndex={0}
        onPointerEnter={() => p.setHover(c.id)} onPointerLeave={() => p.setHover(null)}
        onFocus={() => p.setHover(c.id)} onBlur={() => p.setHover(null)}
        onClick={() => p.onPick(c.id, c.x, c.y)} onKeyDown={(e) => { if (e.key === 'Enter') p.onPick(c.id, c.x, c.y); }}>
        <th scope="row">
          <span className="rid">{c.id}</span> <span className="rname">{c.name[lang]}</span>
          <span className="rnow" title={tr(lang, 'now')}>{stateLabel(c, cur)[lang]}</span>
        </th>
        {layout.modes.map((m) => {
          const req = m.requires[c.id];
          const cls = req === undefined ? 'dash' : req === cur ? 'ok' : 'bad';
          const isRef = m.id === p.refCol;
          return (
            <td key={m.id} className={`${cls} ${isRef ? 'ref' : ''}`} data-req={req ?? ''}>
              {req === undefined ? <span aria-label={lang === 'fi' ? 'ei rajattu' : 'unconstrained'}>–</span> : stateLabel(c, req)[lang]}
            </td>
          );
        })}
      </tr>
    );
  };
  if (!p.open) return null;
  return (
    <aside className="card" data-ui="1" data-scroll="1" aria-label={tr(lang, 'card')}>
      <div className="card-head">
        <h2>{tr(lang, 'card')}</h2>
        <span className="sub">{lt(lang, layout.name)}</span>
        <button className="icon" onClick={() => p.setOpen(false)} aria-label={tr(lang, 'collapse')} title={tr(lang, 'collapse')}>⟩</button>
      </div>
      <div className="card-body">
        <div className="maprow"><LocatorMap {...p} compact /></div>
        <div className="matches" aria-live="polite">
          <span className="k">{tr(lang, 'matches')}:</span>{' '}
          {matches.length ? matches.map((m) => <b key={m} className="pill">{layout.modes.find((x) => x.id === m)!.name[lang]}</b>) : <i>{tr(lang, 'noMatch')}</i>}
        </div>
        <div className="tablewrap">
          <table className="matrix" style={layout.modes.length > 3 ? { minWidth: 110 + layout.modes.length * 56 } : undefined}>
            <thead>
              <tr>
                <th className="corner">{tr(lang, 'element')} · {tr(lang, 'now').toLowerCase()}</th>
                {layout.modes.map((m) => (
                  <th key={m.id} className={m.id === p.refCol ? 'ref' : ''}>
                    <button className="colbtn" aria-pressed={m.id === p.refCol} title={tr(lang, 'reference')}
                      onClick={() => p.setRefCol(m.id === p.refCol ? null : m.id)}>{m.name[lang]}{m.term && <span className="termtag">{TERMS[m.term][lang]}</span>}</button>
                    {matches.includes(m.id) && <span className="tick" title={tr(lang, 'matches')}>●</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <GroupRows key={g.id} name={g.name[lang]} span={layout.modes.length + 1}>
                  {layout.controls.filter((c) => c.group === g.id).map((c) => rowFor(c.id))}
                </GroupRows>
              ))}
              {ungrouped.length > 0 && <GroupRows name="–" span={layout.modes.length + 1}>{ungrouped.map((c) => rowFor(c.id))}</GroupRows>}
            </tbody>
          </table>
        </div>
        <p className="legend"><span className="sw ok" />{lang === 'fi' ? 'täyttyy' : 'met'} <span className="sw bad" />{lang === 'fi' ? 'ei täyty' : 'not met'} <span className="sw dash" />– {lang === 'fi' ? 'ei rajattu' : 'unconstrained'}</p>
        {layout.fictional && <p className="fict">{tr(lang, 'fictionalNote')}</p>}
        {mode && <p className="reftxt">{tr(lang, 'reference')}: <b>{mode.name[lang]}</b></p>}
      </div>
    </aside>
  );
}

function GroupRows({ name, span, children }: { name: string; span: number; children: React.ReactNode }) {
  return (
    <>
      <tr className="grp"><th colSpan={span}>{name}</th></tr>
      {children}
    </>
  );
}
