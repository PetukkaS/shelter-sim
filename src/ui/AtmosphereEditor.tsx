import { useState } from 'react';
import type { Challenge, Control, Lang, Layout, Mode, Pred } from '../engine/types';
import { describePred, stateLabel } from '../engine/engine';
import { DEFAULT_LEAKAGE, PA_PER_UNIT } from '../engine/atmosphere';
import { isInertKind, isReadonlyKind } from '../engine/kinds';
import { fmtNum, parseDecimal } from '../engine/plan';

const T = (lang: Lang) => (fi: string, en: string) => (lang === 'fi' ? fi : en);

/** Optional number: accepts a decimal comma, empty removes the value, commits on blur or Enter. */
export function OptNum({ v, on, lang, min, max, ...rest }: { v: number | undefined; on: (n: number | undefined) => void; lang: Lang; min: number; max: number } & Record<string, unknown>) {
  const [local, setLocal] = useState<string | null>(null);
  const parsed = local === null ? null : local.trim() === '' ? undefined : parseDecimal(local.replace(/^-/, ''));
  const value = typeof parsed === 'number' && local!.trim().startsWith('-') ? -parsed : parsed;
  const bad = local !== null && (value === null || (typeof value === 'number' && (value < min || value > max)));
  const done = () => { if (local !== null && !bad && value !== null) on(value); setLocal(null); };
  return <input {...rest} type="text" inputMode="decimal" value={local ?? (v === undefined ? '' : fmtNum(v, lang, 4))} aria-invalid={bad} className={bad ? 'bad' : undefined}
    onChange={(e) => setLocal(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setLocal(null); }} />;
}

export function LeakageSettings({ draft, commit, lang }: { draft: Layout; commit: (l: Layout) => void; lang: Lang }) {
  const t = T(lang);
  return (
    <details data-testid="leakage-settings">
      <summary>{t('Lisäasetukset: vuotavuus', 'Advanced: leakage')}</summary>
      <label className="fld"><span>{t('Vaipan vuoto (cm² / m² ulkoseinää)', 'Shell leakage (cm² per m² of exterior wall)')}</span>
        <OptNum v={draft.leakage} lang={lang} min={0} max={1000} data-testid="leakage" placeholder={fmtNum(DEFAULT_LEAKAGE, lang, 3)} on={(n) => { const { leakage: _l, ...r } = draft; void _l; commit(n === undefined ? r : { ...r, leakage: n }); }} /></label>
      <p className="muted">{t(`Tyhjä = oletus ${fmtNum(DEFAULT_LEAKAGE, lang, 3)}. 0 = täysin tiivis. Suurempi arvo: paine laskee nopeammin. Pelin arvo, ei mitoitusarvo.`, `Empty = default ${fmtNum(DEFAULT_LEAKAGE, lang, 3)}. 0 = perfectly tight. A larger value loses pressure faster. A game value, not a design figure.`)}</p>
    </details>
  );
}

/* ------------------------------------------------------------------------------------------ mode positions */
const settable = (l: Layout) => l.controls.filter((c) => !isReadonlyKind(c.kind) && !isInertKind(c.kind) && c.states.length > 1);
const without = <V,>(o: Record<string, V> | undefined, k: string): Record<string, V> => Object.fromEntries(Object.entries(o ?? {}).filter(([x]) => x !== k));

/** One accepted position is a requirement, several are a permit list. Temporary positions never repeat accepted ones. */
export function setAccepted(m: Mode, cid: string, accepted: string[], temporary: string[]): Mode {
  const { permits, temporary: tmp, ...rest } = m;
  const req = without(m.requires, cid), per = without(permits, cid), tm = without(tmp, cid);
  if (accepted.length === 1) req[cid] = accepted[0];
  else if (accepted.length > 1) per[cid] = accepted;
  const extra = accepted.length ? temporary.filter((s) => !accepted.includes(s)) : [];
  if (extra.length) tm[cid] = extra;
  return { ...rest, requires: req, ...(Object.keys(per).length ? { permits: per } : {}), ...(Object.keys(tm).length ? { temporary: tm } : {}) };
}

interface Term { c: string; s: string[] }
/** A position condition as alternatives of conjunctions. Null when it uses something the editor cannot show. */
export function alternatives(p: Pred): Term[][] | null {
  if (p.t === 'is') return [[{ c: p.c, s: Array.isArray(p.s) ? p.s : [p.s] }]];
  if (p.t === 'or') { const xs = p.any.map(alternatives); return xs.every((x) => x !== null) ? xs.flat() as Term[][] : null; }
  if (p.t === 'and') {
    let out: Term[][] = [[]];
    for (const q of p.all) { const x = alternatives(q); if (!x) return null; out = out.flatMap((a) => x.map((b) => [...a, ...b])); if (out.length > 8) return null; }
    return out;
  }
  return null;
}
export function fromAlternatives(alts: Term[][]): Pred | undefined {
  const one = (t: Term): Pred => ({ t: 'is', c: t.c, s: t.s.length === 1 ? t.s[0] : t.s });
  const ands = alts.filter((a) => a.length).map((a): Pred => (a.length === 1 ? one(a[0]) : { t: 'and', all: a.map(one) }));
  return !ands.length ? undefined : ands.length === 1 ? ands[0] : { t: 'or', any: ands };
}

function StateChecks({ c, value, on, lang, label, disabled = [], testid }: { c: Control; value: string[]; on: (v: string[]) => void; lang: Lang; label: string; disabled?: string[]; testid: string }) {
  return (
    <span className="chkrow" role="group" aria-label={`${label} ${c.id}`} data-testid={testid}>
      <small>{label}</small>
      {c.states.map((s) => (
        <label key={s.id} className="chk"><input type="checkbox" data-sid={s.id} checked={value.includes(s.id)} disabled={disabled.includes(s.id)}
          onChange={(e) => on(c.states.map((x) => x.id).filter((x) => (x === s.id ? e.target.checked : value.includes(x))))} />{stateLabel(c, s.id)[lang]}</label>
      ))}
    </span>
  );
}

export function ModeRulesEditor({ draft, commit, lang }: { draft: Layout; commit: (l: Layout) => void; lang: Lang }) {
  const t = T(lang);
  const [mid, setMid] = useState('');
  const [adding, setAdding] = useState<string[]>([]);
  const m = draft.modes.find((x) => x.id === mid) ?? draft.modes[0];
  if (!m) return null;
  const all = settable(draft);
  const up = (next: Mode) => commit({ ...draft, modes: draft.modes.map((x) => (x.id === m.id ? next : x)) });
  const accepted = (c: string): string[] => (m.requires[c] !== undefined ? [m.requires[c]] : m.permits?.[c] ?? []);
  const listed = all.filter((c) => (m.permits?.[c.id] && m.requires[c.id] === undefined) || m.temporary?.[c.id] || adding.includes(`${m.id}/${c.id}`));
  const alts = m.condition ? alternatives(m.condition) : [];
  const setAlts = (next: Term[][]) => { const { condition: _c, ...rest } = m; void _c; const p = fromAlternatives(next); up(p ? { ...rest, condition: p } : rest); };
  return (
    <details className="modeadv" data-testid="mode-advanced">
      <summary>{t('Lisäasetukset: sallitut, tilapäiset ja kytketyt asennot', 'Advanced: permitted, temporary and coupled positions')}</summary>
      <label className="fld"><span>{t('Tila', 'Mode')}</span><select data-testid="adv-mode" value={m.id} onChange={(e) => setMid(e.target.value)}>{draft.modes.map((x) => <option key={x.id} value={x.id}>{x.name[lang]}</option>)}</select></label>
      <p className="muted">{t('Sallitut: mikä tahansa valituista täyttää tilan. Yksi valinta on pakollinen asento. Tilapäiset: sallitaan vain, kun tila on jo aktiivinen.', 'Permitted: any ticked position satisfies the mode. A single tick is a mandatory position. Temporary: tolerated only while the mode is already active.')}</p>
      {listed.map((c) => (
        <div key={c.id} className="rulebox" data-rule={c.id}>
          <b><span className="rid">{c.id}</span> {c.name[lang]}</b>
          <StateChecks c={c} lang={lang} testid="adv-permits" label={t('Sallitut', 'Permitted')} value={accepted(c.id)} on={(v) => { setAdding((a) => [...a, `${m.id}/${c.id}`]); up(setAccepted(m, c.id, v, m.temporary?.[c.id] ?? [])); }} />
          <StateChecks c={c} lang={lang} testid="adv-temporary" label={t('Tilapäiset', 'Temporary')} value={m.temporary?.[c.id] ?? []} disabled={accepted(c.id).length ? accepted(c.id) : c.states.map((s) => s.id)} on={(v) => up(setAccepted(m, c.id, accepted(c.id), v))} />
        </div>
      ))}
      <label className="fld"><span>{t('Lisää kohde luetteloon', 'Add an object to the list')}</span>
        <select data-testid="adv-add" value="" onChange={(e) => e.target.value && setAdding((a) => [...a, `${m.id}/${e.target.value}`])}>
          <option value="">–</option>{all.filter((c) => !listed.includes(c)).map((c) => <option key={c.id} value={c.id}>{c.id} {c.name[lang]}</option>)}
        </select></label>
      <h4>{t('Kytketyt asennot', 'Coupled positions')}</h4>
      {alts === null ? (
        <p className="muted">{describePred(draft, m.condition!)[lang]} <button className="link" onClick={() => setAlts([])}>{t('Poista ehto', 'Remove condition')}</button></p>
      ) : (
        <div data-testid="adv-condition">
          <p className="muted">{t('Vähintään yhden vaihtoehdon kaikkien rivien on toteuduttava.', 'Every row of at least one alternative must hold.')}</p>
          {alts.map((a, i) => (
            <fieldset key={i} data-alt={i}>
              <legend>{t('Vaihtoehto', 'Alternative')} {i + 1} <button className="link" onClick={() => setAlts(alts.filter((_, j) => j !== i))}>✕</button></legend>
              {a.map((term, k) => {
                const c = draft.controls.find((x) => x.id === term.c);
                const set = (next: Term) => setAlts(alts.map((x, j) => (j === i ? x.map((y, n) => (n === k ? next : y)) : x)));
                return (
                  <div key={k} className="obsrow">
                    <select aria-label={t('Kohde', 'Object')} value={term.c} onChange={(e) => { const n = draft.controls.find((x) => x.id === e.target.value); if (n) set({ c: n.id, s: [n.states[0].id] }); }}>
                      {!c && <option value={term.c}>{term.c} ?</option>}{all.map((x) => <option key={x.id} value={x.id}>{x.id}</option>)}
                    </select>
                    {c && <StateChecks c={c} lang={lang} testid="adv-term" label={t('asento', 'position')} value={term.s} on={(v) => v.length && set({ c: term.c, s: v })} />}
                    <button className="link" aria-label={t('Poista rivi', 'Remove row')} onClick={() => setAlts(alts.map((x, j) => (j === i ? x.filter((_, n) => n !== k) : x)))}>✕</button>
                  </div>
                );
              })}
              <button className="link" disabled={!all.length} onClick={() => setAlts(alts.map((x, j) => (j === i ? [...x, { c: all[0].id, s: [all[0].states[0].id] }] : x)))}>+ {t('rivi', 'row')}</button>
            </fieldset>
          ))}
          <button className="t" data-testid="adv-add-alt" disabled={!all.length || alts.length >= 8} onClick={() => setAlts([...alts, [{ c: all[0].id, s: [all[0].states[0].id] }]])}>+ {t('Vaihtoehto', 'Alternative')}</button>
        </div>
      )}
    </details>
  );
}

/* ------------------------------------------------------------------------------- challenge requirements */
type Count = Extract<Pred, { t: 'count' }>;
type Env = Extract<Pred, { t: 'env' }>;
/** A challenge's extra requirement split into the parts the editor shows. Everything else is kept untouched. */
export function extraParts(p: Pred | undefined): { count?: Count; pressure?: Env; temperature?: Env; rest: Pred[] } {
  const out: ReturnType<typeof extraParts> = { rest: [] };
  for (const q of !p ? [] : p.t === 'and' ? p.all : [p]) {
    if (q.t === 'count' && !out.count) out.count = q;
    else if (q.t === 'env' && q.op === '>=' && q.k === 'p' && !out.pressure) out.pressure = q;
    else if (q.t === 'env' && q.op === '>=' && q.k === 'T' && !out.temperature) out.temperature = q;
    else out.rest.push(q);
  }
  return out;
}
export function joinExtra(x: ReturnType<typeof extraParts>): Pred | undefined {
  const all = [x.count, x.pressure, x.temperature, ...x.rest].filter((q): q is Pred => !!q);
  return all.length === 0 ? undefined : all.length === 1 ? all[0] : { t: 'and', all };
}

export function AtmosphereCondition({ draft, ch, up, lang }: { draft: Layout; ch: Challenge; up: (p: Partial<Challenge>) => void; lang: Lang }) {
  const t = T(lang);
  const x = extraParts(ch.extra);
  const set = (k: 'pressure' | 'temperature', v: number | undefined) => up({ extra: joinExtra({ ...x, [k]: v === undefined ? undefined : { t: 'env', k: k === 'pressure' ? 'p' : 'T', op: '>=', v: k === 'pressure' ? v / PA_PER_UNIT : v } }) });
  return (
    <details data-testid="atmo-condition">
      <summary>{t('Ilmakehän aktivointiehdot', 'Atmospheric activation conditions')}</summary>
      <label className="fld"><span>{t('Paine-ero vähintään (Pa, tyhjä = ei ehtoa)', 'Pressure at least (Pa, empty = none)')}</span>
        <OptNum v={x.pressure ? x.pressure.v * PA_PER_UNIT : undefined} lang={lang} min={-30} max={125} data-testid="cond-pressure" on={(n) => set('pressure', n)} /></label>
      <label className="fld"><span>{t('Lämpötila vähintään (°C, tyhjä = ei ehtoa)', 'Temperature at least (°C, empty = none)')}</span>
        <OptNum v={x.temperature?.v} lang={lang} min={0} max={30} data-testid="cond-temperature" on={(n) => set('temperature', n)} /></label>
      {x.rest.length > 0 && <p className="muted">{t('Muut ehdot (säilytetään): ', 'Other requirements (kept): ')}{x.rest.map((q) => describePred(draft, q)[lang]).join('; ')}</p>}
      {!draft.sim && !draft.net && <p className="warn">{t('Suojalla ei ole ilmaverkkoa, joten paine ei muutu.', 'The shelter has no air network, so the pressure does not change.')}</p>}
    </details>
  );
}
