import { useEffect, useMemo, useRef, useState } from 'react';
import type { Lang, Layout } from '../engine/types';
import { modeNotes, referenceMatrix } from '../engine/lines';
import { PlanLegend, TechPlan } from '../render/TechPlan';
import { lt, tr } from '../i18n';

interface Props {
  /** The cabinet that was opened. Only its line is shown, with a way to see the index of all lines. */
  cabinet?: string;
  layout: Layout; lang: Lang; refCol: string | null; setRefCol: (m: string | null) => void; onClose: () => void;
  /** Opastus: a row or a symbol was selected. One id, so row and drawing refer to the same object. */
}

/**
 * Linjakortti: one document with every line of the shelter. A technical floor plan and a configuration matrix, both
 * derived from the layout alone. This component is never given a run, so it cannot show a live state, a match or a
 * count, and it has no way to operate anything. Selection and highlighting are purely spatial identification.
 */
export function LineCardDoc({ layout: full, cabinet, lang, refCol, setRefCol, onClose }: Props) {
  const [all, setAll] = useState(false);
  const own = useMemo(() => (full.lines ?? []).filter((ln) => ln.cabinet === cabinet), [full.lines, cabinet]);
  const filtered = !!cabinet && !all && own.length > 0;
  const layout = useMemo(() => (filtered ? { ...full, lines: own } : full), [full, own, filtered]);
  const matrix = useMemo(() => referenceMatrix(layout), [layout]);
  const notes = useMemo(() => modeNotes(layout), [layout]);
  const [sel, setSel] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const root = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const planScroll = useRef<HTMLDivElement>(null);
  const rows = useRef<Record<string, HTMLTableRowElement | null>>({});

  useEffect(() => {
    closeBtn.current?.focus();
    const root0 = root.current;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); return; }
      if (e.key === 'Tab' && root0) {
        // The guide panel is part of the tab ring, so the card never traps a player who is following the guide.
        const f = [...root0.querySelectorAll<HTMLElement>('button,[tabindex="0"],a[href]'), ...document.querySelectorAll<HTMLElement>('.guidepanel button')].filter((x) => !x.hasAttribute('disabled') && x.offsetParent !== null);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const select = (id: string | null, from: 'plan' | 'row') => {
    setSel(id);
    if (!id) return;
    if (from === 'plan') rows.current[id]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    else {
      const el = root.current?.querySelector<SVGGElement>(`.psym[data-cid="${id}"]`);
      const box = planScroll.current;
      if (el && box && zoom > 1) {
        const r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
        box.scrollTo({ left: box.scrollLeft + (r.left + r.width / 2 - (b.left + b.width / 2)), top: box.scrollTop + (r.top + r.height / 2 - (b.top + b.height / 2)), behavior: 'smooth' });
      }
    }
  };
  const on = (id: string) => sel === id || hover === id;

  return (
    <div className="doc" ref={root} role="dialog" aria-modal="true" aria-label={tr(lang, 'card')} data-testid="linecard" data-ui="1" data-scroll="1">
      <header className="doc-head">
        <h2>{tr(lang, 'card')} <small>{lt(lang, layout.name)}</small></h2>
        <div className="doc-ref" role="group" data-guide="refcol" aria-label={tr(lang, 'highlightCol')}>
          <span className="k">{tr(lang, 'highlightCol')}</span>
          {layout.modes.map((m) => (
            <button key={m.id} data-mode={m.id} data-guide={`col-${m.id}`} className={`col ${m.id === refCol ? 'on' : ''}`} aria-pressed={m.id === refCol} onClick={() => setRefCol(m.id === refCol ? null : m.id)}>{m.name[lang]}</button>
          ))}
        </div>
        {cabinet && (full.lines?.length ?? 0) > 1 && (
          <button className="col" data-testid="doc-index" aria-pressed={all} onClick={() => setAll(!all)}>{all ? (lang === 'fi' ? 'Vain tämän kaapin linja' : 'This cabinet only') : (lang === 'fi' ? 'Kaikki linjat' : 'All lines')}</button>
        )}
        <button ref={closeBtn} className="doc-close" data-testid="doc-close" onClick={(e) => { e.stopPropagation(); onClose(); }} aria-label={tr(lang, 'docClose')}>
          <span aria-hidden="true">✕</span> {tr(lang, 'close')}
        </button>
      </header>
      <p className="doc-hint">{tr(lang, 'docHint')} <span className="muted">{tr(lang, 'highlightNote')}</span></p>
      <div className="doc-body">
        <section className="doc-plan" aria-label={tr(lang, 'planTitle')}>
          <div className="doc-sechead">
            <h3>{tr(lang, 'planTitle')}</h3>
            <span className="zoomctl">
              <button onClick={() => setZoom((z) => Math.max(1, +(z - 0.5).toFixed(1)))} aria-label={tr(lang, 'zoomOut')} disabled={zoom <= 1}>−</button>
              <button onClick={() => setZoom(1)} aria-label={tr(lang, 'fit')}>⌂</button>
              <button onClick={() => setZoom((z) => Math.min(4, +(z + 0.5).toFixed(1)))} aria-label={tr(lang, 'zoomIn')} disabled={zoom >= 4}>+</button>
            </span>
          </div>
          <div className="doc-plan-scroll" ref={planScroll} data-scroll="1" onClick={() => setSel(null)}>
            <div className="doc-plan-inner" style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}>
              <TechPlan layout={layout} lang={lang} selected={sel} hover={hover} onSelect={(id) => select(id, 'plan')} onHover={setHover} />
            </div>
          </div>
          <PlanLegend layout={layout} lang={lang} />
        </section>
        <section className="doc-matrix" aria-label={tr(lang, 'matrixTitle')}>
          <div className="doc-sechead"><h3>{tr(lang, 'matrixTitle')}</h3></div>
          <div className="doc-tablewrap" data-scroll="1">
            <table className="matrix" data-testid="matrix">
              <thead>
                <tr>
                  <th scope="col" className="c-tag">{tr(lang, 'colTag')}</th>
                  <th scope="col" className="c-id">{tr(lang, 'colId')}</th>
                  <th scope="col" className="c-name">{tr(lang, 'colName')}</th>
                  {layout.modes.map((m) => <th key={m.id} scope="col" data-mode={m.id} className={`c-mode ${m.id === refCol ? 'ref' : ''}`}>{m.name[lang]}</th>)}
                </tr>
              </thead>
              {matrix.map((ml) => (
                <tbody key={ml.line.id} data-line={ml.line.id}>
                  <tr className="linehead"><th colSpan={3 + layout.modes.length} scope="rowgroup"><span className="lid">{ml.line.id}</span> {ml.title[lang]}{ml.line.name[lang] ? ` · ${ml.line.name[lang]}` : ''}</th></tr>
                  {ml.rows.map((r) => (
                    <tr key={r.id} data-guide={`row:${r.id}`} ref={(el) => { rows.current[r.id] = el; }} className={`row ${sel === r.id ? 'sel' : ''} ${on(r.id) ? 'hot' : ''}`} data-cid={r.id} data-tag={r.tag} tabIndex={0} aria-selected={sel === r.id}
                      onPointerEnter={() => setHover(r.id)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(r.id)} onBlur={() => setHover(null)}
                      onClick={() => select(sel === r.id ? null : r.id, 'row')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(sel === r.id ? null : r.id, 'row'); } }}>
                      <th scope="row" className="c-tag"><span className="tagn">{r.tag}</span></th>
                      <td className="c-id"><span className="rid">{r.id}</span></td>
                      <td className="c-name">{r.control.name[lang]}</td>
                      {r.cells.map((c) => (
                        <td key={c.mode} className={`c-mode ${c.required ? (c.optional ? 'permit' : 'must') : 'dash'} ${c.mode === refCol ? 'ref' : ''}`} data-mode={c.mode} data-temp={c.temporary ? c.temporary.fi : undefined} data-req={c.required ? c.required.fi : ''} data-optional={c.optional ? '1' : '0'}>
                          {c.base ? <>{c.optional && <span className="pk">{lang === 'fi' ? 'sallittu' : 'allowed'} </span>}{c.base[lang]}</> : c.linked ? null : <span aria-label={tr(lang, 'noReq')}>–</span>}{c.linked ? ' *' : ''}
                          {c.temporary && <span className="tmp">{lang === 'fi' ? 'tarvittaessa' : 'when needed'}: {c.temporary[lang]}</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
            <p className="muted" data-testid="pos-legend">{lang === 'fi' ? <><b>Lihavoitu</b> = pakollinen asento. <i>sallittu</i> = mikä tahansa luetelluista käy. <i>tarvittaessa</i> = saa käyttää tilapäisesti, kun tila on jo aktiivinen.</> : <><b>Bold</b> = mandatory position. <i>allowed</i> = any listed position will do. <i>when needed</i> = may be used temporarily while the mode is already active.</>}</p>
            {notes.map(({ mode, text }) => <p key={mode.id} className="muted" data-testid="mode-note">* {mode.name[lang]}: {text[lang]}</p>)}
          </div>
        </section>
      </div>
    </div>
  );
}
