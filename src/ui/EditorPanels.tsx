import { ID_RE, LIMITS } from '../engine/limits';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { Challenge, Control, Lang, Layout, Pred } from '../engine/types';
import { CONTROL_KINDS, DECOR_KINDS } from '../engine/kinds';
import { clone, deleteControl, duplicateItem, renameControl, rotate90, uniqueId } from '../engine/editorOps';
import type { Issue } from '../engine/validate';
import { validateChallenge } from '../engine/validate';
import { solvedAtStart } from '../engine/engine';

export type SelType = 'room' | 'control' | 'decor' | 'wall' | 'opening';
export interface Sel { type: SelType; id: string }
export type Tab = 'props' | 'groups' | 'modes' | 'challenges' | 'check';

export interface PanelProps {
  lang: Lang; draft: Layout; commit: (next: Layout) => void; sel: Sel | null; setSel: (s: Sel | null) => void; issues: Issue[];
}


export const tt = (lang: Lang) => (fi: string, en: string) => (lang === 'fi' ? fi : en);

function Field({ label, children, err }: { label: string; children: ReactNode; err?: string }) {
  return (
    <label className="fld"><span>{label}</span>{children}{err && <em className="ferr">{err}</em>}</label>
  );
}
function NumIn({ v, on, min = -5000, max = LIMITS.world, step = 10 }: { v: number; on: (n: number) => void; min?: number; max?: number; step?: number }) {
  return <input type="number" value={Math.round(v)} min={min} max={max} step={step} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) on(Math.min(max, Math.max(min, n))); }} />;
}
/** Text input that commits on blur/enter so undo steps stay meaningful. */
function TextIn({ v, on, pattern, ...rest }: { v: string; on: (s: string) => void; pattern?: RegExp } & Record<string, unknown>) {
  const [local, setLocal] = useState<string | null>(null);
  const val = local ?? v;
  const bad = local !== null && pattern && !pattern.test(local);
  const done = () => { if (local !== null && !bad && local !== v) on(local); setLocal(null); };
  return <input maxLength={LIMITS.text} {...rest} type="text" value={val} aria-invalid={!!bad} className={bad ? 'bad' : undefined}
    onChange={(e) => setLocal(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setLocal(null); }} />;
}

const IssueList = ({ issues, lang }: { issues: Issue[]; lang: Lang }) => (
  <ul className="issues inline">{issues.map((i, k) => <li key={k} className={i.sev}>{i.msg[lang]}</li>)}</ul>
);

/* ---------------------------------------------------------------- props */
export function PropsPanel({ lang, draft, commit, sel, setSel, issues }: PanelProps) {
  const t = tt(lang);
  if (!sel) return <p className="muted">{t('Valitse kohde piirrosta tai lisää palettista. Huone piirretään vetämällä Huone-työkalulla.', 'Select an object on the drawing or add one from the palette. Draw a room by dragging with the Room tool.')}</p>;
  const mine = issues.filter((i) => i.target === sel.id);
  const dupBtn = (type: 'room' | 'control' | 'decor') => (
    <button className="t" onClick={() => { const r = duplicateItem(draft, type, sel.id); if (r) { commit(r.layout); setSel({ type, id: r.id }); } }}>{t('Kopioi', 'Duplicate')}</button>
  );
  const idField = (rename: (to: string) => Layout) => {
    const used = new Set([...draft.rooms, ...draft.walls, ...draft.openings, ...draft.decor, ...draft.controls].map((x) => x.id));
    return (
      <Field label={t('Tunniste (vakaa)', 'ID (stable)')}>
        <TextIn v={sel.id} pattern={ID_RE} aria-label="id" data-testid="id-input" maxLength={LIMITS.id} on={(to) => {
          if (used.has(to)) return; commit(rename(to)); setSel({ type: sel.type, id: to });
        }} />
      </Field>
    );
  };
  if (sel.type === 'room') {
    const r = draft.rooms.find((x) => x.id === sel.id); if (!r) return null;
    const up = (p: Partial<typeof r>) => commit({ ...draft, rooms: draft.rooms.map((x) => (x.id === r.id ? { ...x, ...p } : x)) });
    return (
      <div className="form">
        <h3>{t('Huone', 'Room')}</h3>
        {idField((to) => ({ ...draft, rooms: draft.rooms.map((x) => (x.id === r.id ? { ...x, id: to } : x)) }))}
        <Field label={t('Nimi', 'Name')}><TextIn v={r.name.fi} on={(s) => up({ name: { fi: s, en: s } })} aria-label="name" /></Field>
        <Field label={t('Lattia', 'Floor')}>
          <select value={r.floor} onChange={(e) => up({ floor: e.target.value as typeof r.floor })}>
            {(['concrete', 'wood', 'tile', 'court'] as const).map((f) => <option key={f} value={f}>{{ concrete: t('Betoni', 'Concrete'), wood: t('Puu', 'Wood'), tile: t('Laatta', 'Tile'), court: t('Kenttä', 'Court') }[f]}</option>)}
          </select>
        </Field>
        <div className="grid4">
          <Field label="x"><NumIn v={r.x} on={(n) => up({ x: n })} /></Field><Field label="y"><NumIn v={r.y} on={(n) => up({ y: n })} /></Field>
          <Field label={t('leveys', 'width')}><NumIn v={r.w} min={40} max={LIMITS.world} on={(n) => up({ w: n })} /></Field><Field label={t('korkeus', 'height')}><NumIn v={r.h} min={40} max={LIMITS.world} on={(n) => up({ h: n })} /></Field>
        </div>
        <div className="btnrow">{dupBtn('room')}<button className="t danger" onClick={() => { commit({ ...draft, rooms: draft.rooms.filter((x) => x.id !== r.id) }); setSel(null); }}>{t('Poista', 'Delete')}</button></div>
        <IssueList issues={mine} lang={lang} />
      </div>
    );
  }
  if (sel.type === 'control') {
    const c = draft.controls.find((x) => x.id === sel.id); if (!c) return null;
    const up = (p: Partial<Control>) => commit({ ...draft, controls: draft.controls.map((x) => (x.id === c.id ? { ...x, ...p } : x)) });
    const k = CONTROL_KINDS[c.kind];
    return (
      <div className="form">
        <h3>{k.name[lang]}</h3>
        {idField((to) => renameControl(draft, c.id, to))}
        <Field label={t('Nimi', 'Name')}><TextIn v={c.name.fi} on={(s) => up({ name: { fi: s, en: s } })} aria-label="name" /></Field>
        <Field label={t('Ryhmä', 'Group')}>
          <select value={c.group} onChange={(e) => up({ group: e.target.value })}>
            {!draft.groups.some((g) => g.id === c.group) && <option value={c.group}>{c.group} ?</option>}
            {draft.groups.map((g) => <option key={g.id} value={g.id}>{g.name[lang]}</option>)}
          </select>
        </Field>
        <Field label={t('Aloitustila (vapaa peli)', 'Start state (free play)')}>
          <select value={c.initial} onChange={(e) => up({ initial: e.target.value })}>
            {!c.states.some((s) => s.id === c.initial) && <option value={c.initial}>{c.initial} ?</option>}
            {c.states.map((s) => <option key={s.id} value={s.id}>{s.label[lang]}</option>)}
          </select>
        </Field>
        <details>
          <summary>{t('Tilojen nimet', 'State labels')}</summary>
          {c.states.map((s, i) => (
            <Field key={s.id} label={s.id}><TextIn v={s.label.fi} on={(v) => up({ states: c.states.map((x, j) => (j === i ? { ...x, label: { fi: v, en: v } } : x)) })} /></Field>
          ))}
        </details>
        <div className="grid4">
          <Field label="x"><NumIn v={c.x} step={5} on={(n) => up({ x: n })} /></Field><Field label="y"><NumIn v={c.y} step={5} on={(n) => up({ y: n })} /></Field>
          {k.extendable && <Field label={t('pituus', 'length')}><NumIn v={c.len ?? k.w} min={40} max={1200} on={(n) => up({ len: n })} /></Field>}
          <Field label={t('kulma', 'angle')}><span className="ro">{c.rot}°</span></Field>
        </div>
        <div className="btnrow">
          <button className="t" onClick={() => up({ rot: rotate90(c.rot) })}>{t('Käännä 90°', 'Rotate 90°')}</button>
          {dupBtn('control')}
          <button className="t danger" onClick={() => { commit(deleteControl(draft, c.id)); setSel(null); }}>{t('Poista', 'Delete')}</button>
        </div>
        <IssueList issues={mine} lang={lang} />
      </div>
    );
  }
  if (sel.type === 'decor') {
    const d = draft.decor.find((x) => x.id === sel.id); if (!d) return null;
    const k = DECOR_KINDS[d.kind];
    const up = (p: Partial<typeof d>) => commit({ ...draft, decor: draft.decor.map((x) => (x.id === d.id ? { ...x, ...p } : x)) });
    return (
      <div className="form">
        <h3>{k.name[lang]}</h3>
        {idField((to) => ({ ...draft, decor: draft.decor.map((x) => (x.id === d.id ? { ...x, id: to } : x)) }))}
        <div className="grid4">
          <Field label="x"><NumIn v={d.x} step={5} on={(n) => up({ x: n })} /></Field><Field label="y"><NumIn v={d.y} step={5} on={(n) => up({ y: n })} /></Field>
          {k.resizable && <><Field label={t('leveys', 'width')}><NumIn v={d.w ?? k.w} min={10} max={2000} on={(n) => up({ w: n })} /></Field><Field label={t('korkeus', 'height')}><NumIn v={d.h ?? k.h} min={10} max={2000} on={(n) => up({ h: n })} /></Field></>}
        </div>
        <div className="btnrow">
          <button className="t" onClick={() => up({ rot: rotate90(d.rot) })}>{t('Käännä 90°', 'Rotate 90°')}</button>
          {d.kind !== 'indicator' && dupBtn('decor')}
          <button className="t danger" onClick={() => { commit({ ...draft, decor: draft.decor.filter((x) => x.id !== d.id) }); setSel(null); }}>{t('Poista', 'Delete')}</button>
        </div>
      </div>
    );
  }
  if (sel.type === 'wall') {
    const w = draft.walls.find((x) => x.id === sel.id); if (!w) return null;
    return (
      <div className="form"><h3>{t('Seinä', 'Wall')}</h3>
        {idField((to) => ({ ...draft, walls: draft.walls.map((x) => (x.id === w.id ? { ...x, id: to } : x)) }))}
        <p className="muted">{Math.round(Math.hypot(w.x2 - w.x1, w.y2 - w.y1))} {t('yksikköä', 'units')}</p>
        <div className="btnrow"><button className="t danger" onClick={() => { commit({ ...draft, walls: draft.walls.filter((x) => x.id !== w.id) }); setSel(null); }}>{t('Poista', 'Delete')}</button></div>
      </div>
    );
  }
  const o = draft.openings.find((x) => x.id === sel.id); if (!o) return null;
  return (
    <div className="form"><h3>{t('Aukko', 'Opening')}</h3>
      {idField((to) => ({ ...draft, openings: draft.openings.map((x) => (x.id === o.id ? { ...x, id: to } : x)) }))}
      <Field label={t('Leveys', 'Width')}><NumIn v={o.len} min={20} max={400} on={(n) => commit({ ...draft, openings: draft.openings.map((x) => (x.id === o.id ? { ...x, len: n } : x)) })} /></Field>
      <div className="btnrow"><button className="t danger" onClick={() => { commit({ ...draft, openings: draft.openings.filter((x) => x.id !== o.id) }); setSel(null); }}>{t('Poista', 'Delete')}</button></div>
    </div>
  );
}

/* --------------------------------------------------------------- groups */
export function GroupsPanel({ lang, draft, commit, setSel }: PanelProps) {
  const t = tt(lang);
  return (
    <div className="form">
      <h3>{t('Ryhmät', 'Groups')}</h3>
      {draft.groups.map((g) => (
        <div key={g.id} className="row2">
          <TextIn v={g.name.fi} aria-label={`${t('Ryhmän nimi', 'Group name')} ${g.id}`} on={(s) => commit({ ...draft, groups: draft.groups.map((x) => (x.id === g.id ? { ...x, name: { fi: s, en: s } } : x)) })} />
          <button className="t danger" disabled={draft.groups.length < 2} title={t('Poista ryhmä', 'Delete group')} onClick={() => {
            const rest = draft.groups.filter((x) => x.id !== g.id);
            commit({ ...draft, groups: rest, controls: draft.controls.map((c) => (c.group === g.id ? { ...c, group: rest[0].id } : c)) });
          }}>✕</button>
        </div>
      ))}
      <button className="t" onClick={() => { const id = uniqueId({ ...draft, controls: [] }, 'ryhma'); commit({ ...draft, groups: [...draft.groups, { id, name: { fi: `Ryhmä ${draft.groups.length + 1}`, en: `Group ${draft.groups.length + 1}` } }] }); }}>{t('+ Uusi ryhmä', '+ New group')}</button>
      <h3>{t('Kohteiden ryhmät', 'Object groups')}</h3>
      {draft.controls.length === 0 && <p className="muted">{t('Ei kohteita vielä.', 'No objects yet.')}</p>}
      <table className="mini"><tbody>
        {draft.controls.map((c) => (
          <tr key={c.id}>
            <th><button className="link" onClick={() => setSel({ type: 'control', id: c.id })}><span className="rid">{c.id}</span> {c.name[lang]}</button></th>
            <td><select aria-label={`${t('Ryhmä', 'Group')} ${c.id}`} value={c.group} onChange={(e) => commit({ ...draft, controls: draft.controls.map((x) => (x.id === c.id ? { ...x, group: e.target.value } : x)) })}>
              {!draft.groups.some((g) => g.id === c.group) && <option value={c.group}>{c.group} ?</option>}
              {draft.groups.map((g) => <option key={g.id} value={g.id}>{g.name[lang]}</option>)}
            </select></td>
          </tr>
        ))}
      </tbody></table>
    </div>
  );
}

/* ---------------------------------------------------------------- modes */
export function ModesPanel({ lang, draft, commit, setSel, issues }: PanelProps) {
  const t = tt(lang);
  const setReq = (mid: string, cid: string, sid: string) => commit({
    ...draft, modes: draft.modes.map((m) => {
      if (m.id !== mid) return m;
      const requires = { ...m.requires };
      if (sid === '') delete requires[cid]; else requires[cid] = sid;
      return { ...m, requires };
    }),
  });
  const missing = (m: Layout['modes'][number]) => Object.keys(m.requires).filter((c) => !draft.controls.some((x) => x.id === c));
  return (
    <div className="form wide">
      <h3>{t('Tilat ja matriisi', 'Modes and matrix')}</h3>
      <p className="muted">{t('Jokainen sarake on peliin kuuluva tila. Valitse jokaiselle kohteelle vaadittu tila tai jätä rajaamatta (–).', 'Each column is a game mode. Pick the required state per object or leave it unconstrained (–).')}</p>
      <div className="mtx" data-scroll="1">
        <table className="matrix ed">
          <thead>
            <tr>
              <th>{t('Kohde', 'Element')}</th>
              {draft.modes.map((m) => (
                <th key={m.id}>
                  <TextIn v={m.name.fi} aria-label={`${t('Tilan nimi', 'Mode name')} ${m.id}`} on={(s) => commit({ ...draft, modes: draft.modes.map((x) => (x.id === m.id ? { ...x, name: { fi: s, en: s } } : x)) })} />
                  <button className="link" title={t('Poista tila', 'Delete mode')} onClick={() => commit({ ...draft, modes: draft.modes.filter((x) => x.id !== m.id) })}>✕</button>
                  {issues.filter((i) => i.target === `mode:${m.id}`).map((i, k) => <em key={k} className={`ferr ${i.sev}`}>{i.msg[lang]}</em>)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {draft.controls.map((c) => (
              <tr key={c.id}>
                <th scope="row"><button className="link" onClick={() => setSel({ type: 'control', id: c.id })}><span className="rid">{c.id}</span> {c.name[lang]}</button></th>
                {draft.modes.map((m) => (
                  <td key={m.id}>
                    <select aria-label={`${m.name.fi} / ${c.id}`} value={m.requires[c.id] ?? ''} onChange={(e) => setReq(m.id, c.id, e.target.value)}>
                      <option value="">–</option>
                      {m.requires[c.id] && !c.states.some((s) => s.id === m.requires[c.id]) && <option value={m.requires[c.id]}>{m.requires[c.id]} ?</option>}
                      {c.states.map((s) => <option key={s.id} value={s.id}>{s.label[lang]}</option>)}
                    </select>
                  </td>
                ))}
              </tr>
            ))}
            {draft.modes.some((m) => missing(m).length) && (
              <tr><th colSpan={draft.modes.length + 1} className="ferr error">{t('Puuttuvia kohteita: ', 'Missing objects: ')}{draft.modes.flatMap((m) => missing(m).map((c) => `${m.name.fi}/${c}`)).join(', ')}
                <button className="link" onClick={() => commit({ ...draft, modes: draft.modes.map((m) => ({ ...m, requires: Object.fromEntries(Object.entries(m.requires).filter(([c]) => draft.controls.some((x) => x.id === c))) })) })}>{t('Poista viitteet', 'Remove references')}</button></th></tr>
            )}
          </tbody>
        </table>
      </div>
      <button className="t" disabled={draft.modes.length >= 8} onClick={() => {
        const n = draft.modes.length + 1; let id = `tila${n}`; let k = n; while (draft.modes.some((m) => m.id === id)) id = `tila${++k}`;
        commit({ ...draft, modes: [...draft.modes, { id, name: { fi: `Tila ${n}`, en: `Mode ${n}` }, requires: {} }] });
      }}>{t('+ Uusi tila', '+ New mode')}</button>
    </div>
  );
}

/* ----------------------------------------------------------- challenges */
const commonStates = (cs: Control[]): string[] => {
  const sets = cs.map((c) => new Set(c.states.map((s) => s.id)));
  return sets.length ? [...sets[0]].filter((s) => sets.every((x) => x.has(s))) : [];
};

export function ChallengesPanel({ lang, draft, commit, issues }: PanelProps) {
  const t = tt(lang);
  const [cur, setCur] = useState<string | null>(null);
  const ch = draft.challenges.find((c) => c.id === cur) ?? draft.challenges[0] ?? null;
  const up = (p: Partial<Challenge>) => ch && commit({ ...draft, challenges: draft.challenges.map((c) => (c.id === ch.id ? { ...c, ...p } : c)) });
  const probs = useMemo(() => (ch ? validateChallenge(draft, ch) : []), [draft, ch]);
  const cIssues = ch ? issues.filter((i) => i.target === `challenge:${ch.id}`) : [];
  void cIssues;
  const add = () => {
    const first = draft.modes[0];
    const id = uniqueId({ ...draft, controls: [] }, 'haaste');
    const target = draft.modes[1]?.id ?? first?.id ?? '';
    const n: Challenge = { id, title: { fi: `Haaste ${draft.challenges.length + 1}`, en: `Challenge ${draft.challenges.length + 1}` }, target, startMode: first && first.id !== target ? first.id : null, start: first ? { ...first.requires } : {} };
    commit({ ...draft, challenges: [...draft.challenges, n] }); setCur(id);
  };
  const stateVal = (c: Control) => ch?.start[c.id] ?? c.initial;
  const setStart = (c: Control, sid: string) => {
    if (!ch) return;
    const start = { ...ch.start };
    if (sid === c.initial) delete start[c.id]; else start[c.id] = sid;
    up({ start });
  };
  const ms = ch?.milestones?.[0];
  const msW = ms && ms.when.t === 'visited' ? ms.when : null;
  const extra = ch?.extra && ch.extra.t === 'count' ? ch.extra : null;
  const grpOf = (cs: string[]) => draft.groups.find((g) => { const m = draft.controls.filter((c) => c.group === g.id).map((c) => c.id); return m.length === cs.length && m.every((x) => cs.includes(x)); })?.id ?? '';
  return (
    <div className="form wide">
      <h3>{t('Haasteet', 'Challenges')}</h3>
      <div className="row2">
        <select aria-label={t('Valitse haaste', 'Select challenge')} value={ch?.id ?? ''} onChange={(e) => setCur(e.target.value)}>
          {draft.challenges.map((c) => <option key={c.id} value={c.id}>{c.title.fi}</option>)}
          {!draft.challenges.length && <option value="">{t('(ei haasteita)', '(no challenges)')}</option>}
        </select>
        <button className="t" onClick={add} disabled={draft.modes.length === 0}>{t('+ Uusi', '+ New')}</button>
        {ch && <button className="t danger" onClick={() => { commit({ ...draft, challenges: draft.challenges.filter((c) => c.id !== ch.id) }); setCur(null); }}>✕</button>}
      </div>
      {draft.modes.length === 0 && <p className="muted">{t('Luo ensin vähintään kaksi tilaa Tilat-välilehdellä.', 'Create at least two modes on the Modes tab first.')}</p>}
      {ch && (
        <>
          <Field label={t('Otsikko', 'Title')}><TextIn v={ch.title.fi} on={(s) => up({ title: { fi: s, en: s } })} aria-label="challenge-title" /></Field>
          <div className="grid2">
            <Field label={t('Tavoitetila', 'Target mode')}>
              <select value={ch.target} onChange={(e) => up({ target: e.target.value })} aria-label="target">
                {!draft.modes.some((m) => m.id === ch.target) && <option value={ch.target}>{ch.target} ?</option>}
                {draft.modes.map((m) => <option key={m.id} value={m.id}>{m.name.fi}</option>)}
              </select>
            </Field>
            <Field label={t('Aktiivinen alussa', 'Active at start')}>
              <select value={ch.startMode ?? ''} onChange={(e) => up({ startMode: e.target.value || null })}>
                <option value="">{t('ei mitään', 'none')}</option>
                {draft.modes.map((m) => <option key={m.id} value={m.id}>{m.name.fi}</option>)}
              </select>
            </Field>
          </div>
          <details open>
            <summary>{t('Alkutilat', 'Start states')}
              <button className="link" onClick={(e) => { e.preventDefault(); const m = draft.modes.find((x) => x.id === ch.startMode); if (m) up({ start: Object.fromEntries(Object.entries(m.requires).filter(([c, s]) => draft.controls.find((x) => x.id === c)?.initial !== s)) }); }}>{t('kopioi aktiivisesta tilasta', 'copy from active mode')}</button>
            </summary>
            <table className="mini"><tbody>
              {draft.controls.map((c) => (
                <tr key={c.id}><th><span className="rid">{c.id}</span> {c.name[lang]}</th>
                  <td><select aria-label={`start ${c.id}`} value={stateVal(c)} onChange={(e) => setStart(c, e.target.value)}>
                    {!c.states.some((s) => s.id === stateVal(c)) && <option value={stateVal(c)}>{stateVal(c)} ?</option>}
                    {c.states.map((s) => <option key={s.id} value={s.id}>{s.label[lang]}</option>)}</select></td></tr>
              ))}
            </tbody></table>
          </details>
          <details>
            <summary>{t('Välitavoite (kuljettu tila)', 'Milestone (visited state)')}</summary>
            <label className="chk"><input type="checkbox" checked={!!ms} onChange={(e) => {
              if (!e.target.checked) { up({ milestones: undefined }); return; }
              const c = draft.controls.find((x) => x.states.length > 1); if (!c) return;
              up({ milestones: [{ id: 'valitavoite', label: { fi: 'Välitavoite', en: 'Milestone' }, when: { t: 'visited', c: c.id, s: c.states[1].id } }] });
            }} /> {t('Käytössä', 'Enabled')}</label>
            {msW && (
              <div className="grid2">
                <Field label={t('Kohde', 'Object')}><select value={msW.c} onChange={(e) => { const c = draft.controls.find((x) => x.id === e.target.value); if (c) up({ milestones: [{ ...ms!, when: { t: 'visited', c: c.id, s: c.states[Math.min(1, c.states.length - 1)].id } }] }); }}>
                  {draft.controls.map((c) => <option key={c.id} value={c.id}>{c.id} {c.name[lang]}</option>)}</select></Field>
                <Field label={t('Käy tilassa', 'Visits state')}><select value={msW.s} onChange={(e) => up({ milestones: [{ ...ms!, when: { ...msW, s: e.target.value } }] })}>
                  {(draft.controls.find((c) => c.id === msW.c)?.states ?? []).map((s) => <option key={s.id} value={s.id}>{s.label[lang]}</option>)}</select></Field>
              </div>
            )}
          </details>
          <details>
            <summary>{t('Mittari (aikamekaniikka)', 'Meter (timed mechanic)')}</summary>
            <label className="chk"><input type="checkbox" checked={!!ch.meter} onChange={(e) => up({ meter: e.target.checked ? { id: 'mittari', label: { fi: 'Rauhallisuus', en: 'Calm' }, up: 20, down: 20, max: 100, threshold: 80 } : undefined })} /> {t('Käytössä', 'Enabled')}</label>
            {ch.meter && (
              <div className="grid2">
                <Field label={t('Nousuaika täyteen (s)', 'Seconds to full')}><NumIn v={ch.meter.max / ch.meter.up} min={1} max={60} step={1} on={(n) => up({ meter: { ...ch.meter!, up: ch.meter!.max / Math.max(1, n) } })} /></Field>
                <Field label={t('Aktivointiraja', 'Activation threshold')}><NumIn v={ch.meter.threshold} min={1} max={ch.meter.max} step={5} on={(n) => up({ meter: { ...ch.meter!, threshold: n } })} /></Field>
              </div>
            )}
          </details>
          <details>
            <summary>{t('Lisäehto (ryhmien yli)', 'Extra requirement (across groups)')}</summary>
            <label className="chk"><input type="checkbox" checked={!!extra} onChange={(e) => {
              if (!e.target.checked) { up({ extra: undefined }); return; }
              const g = draft.groups.find((x) => draft.controls.some((c) => c.group === x.id)); if (!g) return;
              const cs = draft.controls.filter((c) => c.group === g.id);
              up({ extra: { t: 'count', cs: cs.map((c) => c.id), s: commonStates(cs)[0] ?? cs[0].states[0].id, op: '>=', n: 1 } as Pred });
            }} /> {t('Käytössä', 'Enabled')}</label>
            {extra && (
              <div className="grid2">
                <Field label={t('Ryhmä', 'Group')}><select value={grpOf(extra.cs)} onChange={(e) => { const cs = draft.controls.filter((c) => c.group === e.target.value); up({ extra: { ...extra, cs: cs.map((c) => c.id), s: commonStates(cs)[0] ?? extra.s } }); }}>
                  <option value="" disabled>–</option>{draft.groups.map((g) => <option key={g.id} value={g.id}>{g.name[lang]}</option>)}</select></Field>
                <Field label={t('Tila', 'State')}><select value={extra.s} onChange={(e) => up({ extra: { ...extra, s: e.target.value } })}>
                  {commonStates(draft.controls.filter((c) => extra.cs.includes(c.id))).map((s) => <option key={s} value={s}>{s}</option>)}</select></Field>
                <Field label={t('Ehto', 'Condition')}><select value={extra.op} onChange={(e) => up({ extra: { ...extra, op: e.target.value as '>=' | '<=' | '==' } })}><option value=">=">{t('vähintään', 'at least')}</option><option value="<=">{t('enintään', 'at most')}</option><option value="==">{t('tasan', 'exactly')}</option></select></Field>
                <Field label="N"><NumIn v={extra.n} min={0} max={50} step={1} on={(n) => up({ extra: { ...extra, n } })} /></Field>
              </div>
            )}
          </details>
          <ul className="issues">{probs.map((i, k) => <li key={k} className={i.sev}>{i.msg[lang]}</li>)}{!probs.length && <li className="ok">{t('Haaste on kelvollinen ja ratkaisematta alussa.', 'Challenge is valid and unsolved at the start.')}{solvedAtStart(draft, ch) ? '' : ''}</li>}</ul>
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- check */
export function CheckPanel({ lang, issues, setSel, draft, goMode }: PanelProps & { goMode: (t: Tab) => void }) {
  const t = tt(lang);
  const errs = issues.filter((i) => i.sev === 'error').length;
  return (
    <div className="form">
      <h3>{t('Tarkistus', 'Validation')} <small>{errs ? `${errs} ${t('virhettä', 'errors')}` : t('ei virheitä', 'no errors')}</small></h3>
      <ul className="issues">
        {issues.length === 0 && <li className="ok">{t('Kaikki kunnossa.', 'All good.')}</li>}
        {issues.map((i, k) => (
          <li key={k} className={i.sev}>
            <button className="link" onClick={() => {
              if (i.target.startsWith('mode:')) goMode('modes');
              else if (i.target.startsWith('challenge:')) goMode('challenges');
              else if (draft.controls.some((c) => c.id === i.target)) { setSel({ type: 'control', id: i.target }); goMode('props'); }
              else if (draft.rooms.some((c) => c.id === i.target)) { setSel({ type: 'room', id: i.target }); goMode('props'); }
              else if (draft.decor.some((c) => c.id === i.target)) { setSel({ type: 'decor', id: i.target }); goMode('props'); }
            }}>{i.target ? <b>{i.target.replace(/^(mode|challenge):/, '')}: </b> : null}{i.sev === 'unverified' && <i>{t('Varmistamatta: ', 'Unverified: ')}</i>}{i.msg[lang]}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export { clone };
