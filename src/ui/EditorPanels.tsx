import { ID_RE, LIMITS } from '../engine/limits';
import { damperSteps, driveOf, withDrive, withSteps } from '../engine/drive';
import type { DriveCfg } from '../engine/drive';
import { useMemo, useState } from 'react';
import type { Observation, TermId } from '../engine/types';
import type { ReactNode } from 'react';
import type { Challenge, Control, Lang, Layout } from '../engine/types';
import { CONTROL_KINDS, DECOR_KINDS, FAMILIES, connOf, isInertKind, isReadonlyKind, isWallDevKind } from '../engine/kinds';
import { OUT, defaultFlow, wallInfo } from '../engine/wallconn';
import { connectionOf } from './connection';
import { CO2_LIMITS, DEFAULT_CO2_PER_PERSON, DEFAULT_OUTDOOR_PPM, co2Settings } from '../engine/co2';
import { initialOccupants, setInitialOccupants } from '../engine/occupancy';
import { TERMS, TERM_IDS } from '../engine/terminology';
import { KindPreview } from './Catalogue';
import { addLight, addLine, addMember, clone, copyLine, defaultDrawing, deleteControl, duplicateItem, moveMember, pruneMode, removeLight, removeLine, removeMember, renameControl, renameLine, rotate90, seedLineFromGroup, setCabinet, setPos, setRequirement, setTag, uniqueId, updateLight } from '../engine/editorOps';
import type { Issue } from '../engine/validate';
import { validateChallenge } from '../engine/validate';
import { modeControls, solvedAtStart, startFrom, stateLabel } from '../engine/engine';
import { modeNotes } from '../engine/lines';
import { isDoorLike } from '../engine/kinds';
import { DEFAULT_PARAMS, PARAM_RANGE, PROVENANCE, closableKind, hasClosure, hasRelief, isClosable, isDevice, paramIssues, paramsOf, withClosable } from '../engine/devices';
import { envRoleOf, setEnvRole } from '../engine/editorOps';
import type { DeviceParams } from '../engine/types';
import { assignLine, bestSuggestion, suggestLines } from '../engine/editorOps';
import { sharedBoundaries, sharedCut } from '../engine/walls';
import { OPENING_MAX, OPENING_MIN, resizeOpening } from '../engine/aperture';
import { conflictsOf, fmtArea, fmtLen, fmtNum, fmtVolume, fullyCut, isCalibrated, lengthM, mergeRooms, parseDecimal, removeWall, restoreWall, roomDims, spaceDims, spaceOf, splitSpace } from '../engine/plan';
import { detachControl, dissolveJunction, mediumName, removeEdge, removeJunction } from '../engine/netOps';
import { edgeFault } from '../engine/network';
import type { Endpoint } from '../engine/types';
import { AtmosphereCondition, LeakageSettings, OptNum, ModeRulesEditor, extraParts, joinExtra } from './AtmosphereEditor';

export type SelType = 'room' | 'control' | 'decor' | 'wall' | 'opening' | 'edge' | 'junction' | 'boundary';
export interface Sel { type: SelType; id: string }
export type Tab = 'props' | 'groups' | 'lines' | 'modes' | 'challenges' | 'check';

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
/** Metre input: accepts a Finnish decimal comma, shows the value with the language's separator, commits on blur or Enter. */
function DecIn({ v, on, lang, min = 0, max = 100, ...rest }: { v: number | undefined; on: (n: number | undefined) => void; lang: Lang; min?: number; max?: number } & Record<string, unknown>) {
  const [local, setLocal] = useState<string | null>(null);
  const shown = local ?? (v === undefined ? '' : fmtNum(v, lang, 2));
  const parsed = local === null ? null : local.trim() === '' ? undefined : parseDecimal(local);
  const bad = local !== null && parsed === null;
  const done = () => { if (local !== null && !bad && parsed !== null) { if (parsed === undefined) on(undefined); else if (parsed >= min && parsed <= max) on(parsed); } setLocal(null); };
  return <input {...rest} type="text" inputMode="decimal" value={shown} aria-invalid={bad} className={bad ? 'bad' : undefined} onChange={(e) => setLocal(e.target.value)} onBlur={done}
    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setLocal(null); }} />;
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

function ObserveEditor({ c, draft, lang, up }: { c: Control; draft: Layout; lang: Lang; up: (p: Partial<Control>) => void }) {
  const t = tt(lang);
  const obs: Observation = c.observe ?? { rules: [], fallback: c.initial };
  const sources = draft.controls.filter((x) => !isReadonlyKind(x.kind));
  const set = (o: Observation) => up({ observe: o });
  const first = sources[0];
  return (
    <details open data-testid="observe-editor">
      <summary>{t('Havaintosäännöt (lukema)', 'Observation rules (reading)')}</summary>
      <p className="muted">{t('Ensimmäinen täsmäävä sääntö määrää lukeman. Ei fysiikkaa: pelkkä pelin vaste.', 'The first matching rule sets the reading. No physics: only a game response.')}</p>
      {obs.rules.map((r, ri) => (
        <div key={ri} className="obsrow" data-rule={ri}>
          {Object.entries(r.when).map(([cid, sid]) => {
            const src = draft.controls.find((x) => x.id === cid);
            return (
              <span key={cid} className="obsrow">
                <select aria-label={t('Kohde', 'Object')} value={cid} onChange={(e) => {
                  const ns = draft.controls.find((x) => x.id === e.target.value); if (!ns) return;
                  const when = Object.fromEntries(Object.entries(r.when).filter(([k]) => k !== cid)); when[ns.id] = ns.states[0].id;
                  set({ ...obs, rules: obs.rules.map((x, i) => (i === ri ? { ...x, when } : x)) });
                }}>
                  {!src && <option value={cid}>{cid} ?</option>}
                  {sources.map((x) => <option key={x.id} value={x.id}>{x.id}</option>)}
                </select>
                =
                <select aria-label={t('Tila', 'State')} value={sid} onChange={(e) => set({ ...obs, rules: obs.rules.map((x, i) => (i === ri ? { ...x, when: { ...x.when, [cid]: e.target.value } } : x)) })}>
                  {!src?.states.some((s2) => s2.id === sid) && <option value={sid}>{sid} ?</option>}
                  {src?.states.map((s2) => <option key={s2.id} value={s2.id}>{s2.label[lang]}</option>)}
                </select>
                <button className="link" aria-label={t('Poista ehto', 'Remove condition')} onClick={() => {
                  const when = Object.fromEntries(Object.entries(r.when).filter(([k]) => k !== cid));
                  set({ ...obs, rules: Object.keys(when).length ? obs.rules.map((x, i) => (i === ri ? { ...x, when } : x)) : obs.rules.filter((_, i) => i !== ri) });
                }}>✕</button>
              </span>
            );
          })}
          {first && <button className="link" onClick={() => {
            const free = sources.find((x) => !(x.id in r.when)); if (!free) return;
            set({ ...obs, rules: obs.rules.map((x, i) => (i === ri ? { ...x, when: { ...x.when, [free.id]: free.states[0].id } } : x)) });
          }}>+ {t('ehto', 'condition')}</button>}
          <span>→</span>
          <select aria-label={t('Näytä', 'Show')} value={r.show} onChange={(e) => set({ ...obs, rules: obs.rules.map((x, i) => (i === ri ? { ...x, show: e.target.value } : x)) })}>
            {c.states.map((s2) => <option key={s2.id} value={s2.id}>{s2.label[lang]}</option>)}
          </select>
          <button className="link" aria-label={t('Poista sääntö', 'Delete rule')} onClick={() => set({ ...obs, rules: obs.rules.filter((_, i) => i !== ri) })}>🗑</button>
        </div>
      ))}
      <div className="obsrow">
        <button className="t" disabled={!first || obs.rules.length >= LIMITS.rules} onClick={() => first && set({ ...obs, rules: [...obs.rules, { when: { [first.id]: first.states[0].id }, show: c.states[Math.min(1, c.states.length - 1)].id }] })}>+ {t('Sääntö', 'Rule')}</button>
        <span>{t('Muuten', 'Otherwise')}:</span>
        <select aria-label={t('Oletuslukema', 'Fallback reading')} value={obs.fallback} onChange={(e) => set({ ...obs, fallback: e.target.value })}>
          {c.states.map((s2) => <option key={s2.id} value={s2.id}>{s2.label[lang]}</option>)}
        </select>
      </div>
    </details>
  );
}

const IssueList = ({ issues, lang }: { issues: Issue[]; lang: Lang }) => (
  <ul className="issues inline">{issues.map((i, k) => <li key={k} className={i.sev}>{i.msg[lang]}</li>)}</ul>
);

/** Occupancy and CO2 values of the whole shelter. */
function PeopleSettings({ draft, commit, lang }: { draft: Layout; commit: (l: Layout) => void; lang: Lang }) {
  const t = tt(lang);
  const set = co2Settings(draft);
  const total = Object.values(initialOccupants(draft)).reduce((s, n) => s + n, 0);
  const co2 = (key: 'outdoor' | 'initial' | 'perPerson') => (n: number | undefined) => {
    const { co2: cur, ...rest } = draft; const next = { ...cur }; delete next[key];
    if (n !== undefined) next[key] = n;
    commit(Object.keys(next).length ? { ...rest, co2: next } : rest);
  };
  return (
    <div className="form" data-testid="people-settings"><h3>{t('Henkilöt', 'People')}</h3>
      <p className="muted" data-testid="initial-total">{t(`Alussa ${total} henkilöä. Määrä asetetaan huoneittain: valitse huone.`, `${total} people at the start. Set the number per room: select a room.`)}</p>
      <Field label={t('Suojan mitoitus (henkilöä)', 'Shelter capacity (people)')}>
        <OptNum v={draft.capacity} lang={lang} min={1} max={LIMITS.capacity} data-testid="capacity" placeholder="–" on={(n) => { const { capacity: _c, ...rest } = draft; void _c; commit(n === undefined ? rest : { ...rest, capacity: Math.round(n) }); }} />
      </Field>
      <details data-testid="co2-settings">
        <summary>{t('Lisäasetukset: CO₂', 'Advanced: CO₂')}</summary>
        <Field label={t('Ulkoilman CO₂ (ppm)', 'Outdoor CO₂ (ppm)')}><OptNum v={draft.co2?.outdoor} lang={lang} min={0} max={CO2_LIMITS.ppm} data-testid="co2-outdoor" placeholder={String(DEFAULT_OUTDOOR_PPM)} on={co2('outdoor')} /></Field>
        <Field label={t('Sisäilman CO₂ alussa (ppm)', 'Indoor CO₂ at the start (ppm)')}><OptNum v={draft.co2?.initial} lang={lang} min={0} max={CO2_LIMITS.ppm} data-testid="co2-initial" placeholder={String(set.outdoorPpm)} on={co2('initial')} /></Field>
        <Field label={t('CO₂-tuotto henkilöä kohden (l/s)', 'CO₂ per person (l/s)')}><OptNum v={draft.co2?.perPerson} lang={lang} min={0} max={CO2_LIMITS.perPerson} data-testid="co2-per-person" placeholder={fmtNum(DEFAULT_CO2_PER_PERSON, lang, 4)} on={co2('perPerson')} /></Field>
        <p className="muted">{t('Tyhjä kenttä käyttää oletusta.', 'An empty field uses the default.')}</p>
      </details>
    </div>
  );
}

/* ---------------------------------------------------------------- props */
export function PropsPanel({ lang, draft, commit, sel, setSel, issues }: PanelProps) {
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const t = tt(lang);
  if (!sel) return (
    <>
      <p className="muted">{t('Valitse kohde piirrosta tai lisää palettista. Huone piirretään vetämällä Huone-työkalulla.', 'Select an object on the drawing or add one from the palette. Draw a room by dragging with the Room tool.')}</p>
      <div className="form" data-testid="layout-dims"><h3>{t('Mitat', 'Dimensions')}</h3>
        <p className="muted" data-testid="scale-note">{isCalibrated(draft) ? t(`Mittakaava ${fmtNum(draft.scale as number, lang, 4)} m / yksikkö.`, `Scale ${fmtNum(draft.scale as number, lang, 4)} m per unit.`) : t('Ei kalibroitu: mittoja ei näytetä. Käytä Kalibroi-työkalua.', 'Not calibrated: no dimensions are shown. Use the Calibrate tool.')}</p>
        <Field label={t('Oletuskorkeus (m)', 'Default height (m)')}><DecIn v={draft.height} lang={lang} min={0.5} max={50} data-testid="layout-height" on={(n) => commit({ ...draft, height: n })} /></Field>
        {isCalibrated(draft) && <div className="btnrow"><button className="t" data-testid="clear-scale" onClick={() => commit({ ...draft, scale: undefined })}>{t('Poista kalibrointi', 'Clear calibration')}</button></div>}
        <LeakageSettings draft={draft} commit={commit} lang={lang} />
      </div>
      <PeopleSettings draft={draft} commit={commit} lang={lang} />
    </>
  );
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
        {isCalibrated(draft) && (() => {
          const d = roomDims(draft, r); const sp = spaceOf(draft, r.id); const sd = sp ? spaceDims(draft, sp) : null;
          return (
            <p className="muted" data-testid="room-dims">{fmtLen(lengthM(draft, r.w) as number, lang)} × {fmtLen(lengthM(draft, r.h) as number, lang)} · {d.area !== null && fmtArea(d.area, lang)}{d.volume !== null && ` · ${fmtVolume(d.volume, lang)}`}
              {sp && sd && <><br />{sp.name[lang]}: {sd.area !== null && fmtArea(sd.area, lang)}{sd.volume !== null && ` · ${fmtVolume(sd.volume, lang)}`}</>}</p>
          );
        })()}
        <Field label={t('Korkeus (m)', 'Height (m)')}><DecIn v={r.height} lang={lang} min={0.5} max={50} data-testid="room-height" on={(n) => up({ height: n })} /></Field>
        <Field label={spaceOf(draft, r.id) ? t('Henkilöitä alussa (tämä osa)', 'Initial occupants (this part)') : t('Henkilöitä alussa', 'Initial occupants')}>
          <OptNum v={r.occupants ?? 0} lang={lang} min={0} max={LIMITS.occupants} data-testid="room-occupants" on={(n) => commit(setInitialOccupants(draft, r.id, Math.round(n ?? 0)))} />
        </Field>
        <div className="btnrow">{dupBtn('room')}<button className="t danger" onClick={() => { commit({ ...draft, rooms: draft.rooms.filter((x) => x.id !== r.id) }); setSel(null); }}>{t('Poista', 'Delete')}</button></div>
        <IssueList issues={mine} lang={lang} />
      </div>
    );
  }
  if (sel.type === 'control') {
    const c = draft.controls.find((x) => x.id === sel.id); if (!c) return null;
    const up = (p: Partial<Control>) => commit({ ...draft, controls: draft.controls.map((x) => (x.id === c.id ? { ...x, ...p } : x)) });
    const k = CONTROL_KINDS[c.kind];
    const refsOf = [
      ...draft.modes.filter((m) => modeControls(m).includes(c.id)).map((m) => `${t('tila', 'mode')} ${m.name[lang]}`),
      ...draft.challenges.filter((x) => c.id in x.start).map((x) => `${t('haaste', 'challenge')} ${x.id}`),
      ...draft.controls.filter((x) => x.observe?.rules.some((r) => c.id in r.when)).map((x) => `${t('lukema', 'reading')} ${x.id}`),
    ];
    return (
      <div className="form">
        <h3>{k.name[lang]} <small className="muted">{FAMILIES[k.family].name[lang]}{isReadonlyKind(c.kind) ? ` · ${t('vain lukema', 'read only')}` : ''}</small></h3>
        {k.wall && <Field label={t('Asennuskorkeus (m)', 'Installation height (m)')}><DecIn v={c.mountH} lang={lang} min={0} max={20} data-testid="mount-height" on={(n) => commit({ ...draft, controls: draft.controls.map((x) => { if (x.id !== c.id) return x; const { mountH: _m, ...r } = x; void _m; return n === undefined ? r : { ...r, mountH: n }; }) })} /></Field>}
        <div className="preview" data-testid="symbol-preview">
          <KindPreview kind={c.kind} si={Math.max(0, c.states.findIndex((s) => s.id === c.initial))} lang={lang} />
          <KindPreview kind={c.kind} si={Math.max(0, c.states.findIndex((s) => s.id === c.initial))} lang={lang} view="piirustus" />
        </div>
        {idField((to) => renameControl(draft, c.id, to))}
        <Field label={t('Nimi', 'Name')}><TextIn v={c.name.fi} on={(s) => up({ name: { fi: s, en: s } })} aria-label="name" /></Field>
        <Field label={t('Ryhmä', 'Group')}>
          <select value={c.group ?? ''} onChange={(e) => up({ group: e.target.value || undefined })}>
            <option value="">{t('Ei ryhmää', 'No group')}</option>
            {c.group && !draft.groups.some((g) => g.id === c.group) && <option value={c.group}>{c.group} ?</option>}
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
          <button className={`t ${c.flip ? 'on' : ''}`} aria-pressed={!!c.flip} onClick={() => up({ flip: !c.flip })}>{t('Peilaa', 'Flip')}</button>
          {dupBtn('control')}
          <button className="t danger" data-testid="delete-control" onClick={() => { if (refsOf.length && confirmDel !== c.id) setConfirmDel(c.id); else { commit(deleteControl(draft, c.id)); setSel(null); setConfirmDel(null); } }}>{confirmDel === c.id ? t('Vahvista poisto', 'Confirm delete') : t('Poista', 'Delete')}</button>
        </div>
        {confirmDel === c.id && refsOf.length > 0 && (
          <div className="warnbox" role="alert" data-testid="delete-refs">
            {t('Poisto päivittää viitteet:', 'Deleting updates these references:')} {refsOf.join(', ')}
          </div>
        )}
        {isInertKind(c.kind) && <CabinetLine c={c} draft={draft} commit={commit} lang={lang} />}
        {draft.net && (isDoorLike(c) || c.kind === 'elcab') && <EnvelopeRole c={c} draft={draft} commit={commit} lang={lang} />}
        {(c.kind === 'floordrain' || c.kind === 'sink' || c.kind === 'wc') && <TrapPanel c={c} draft={draft} commit={commit} lang={lang} />}
        {c.kind === 'fanunit' && <DrivePanel c={c} draft={draft} commit={commit} lang={lang} />}
        {c.kind === 'damper' && <StepsPanel c={c} draft={draft} commit={commit} lang={lang} />}
        {draft.net && isWallDevKind(c.kind) && <WallPanel c={c} draft={draft} commit={commit} lang={lang} />}
        {draft.net && isDevice(c.kind) && <DeviceParamsEditor c={c} lang={lang} up={up} />}
        {isReadonlyKind(c.kind) && <ObserveEditor c={c} draft={draft} lang={lang} up={up} />}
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
        <div className="btnrow"><button className="t danger" onClick={() => { commit({ ...draft, walls: draft.walls.filter((x) => x.id !== w.id) }); setSel(null); }}>{t('Poista seinä', 'Remove wall')}</button></div>
      </div>
    );
  }
  if (sel.type === 'boundary') {
    const s = sharedBoundaries(draft).find((x) => x.key === sel.id); if (!s) return null;
    const cut = sharedCut(draft, s.key);
    const joined = fullyCut(draft, s);
    const nameOf = (id: string) => draft.rooms.find((r) => r.id === id)?.name[lang] ?? id;
    const sp = spaceOf(draft, s.rooms[0]);
    const together = !!sp && sp === spaceOf(draft, s.rooms[1]) && joined;
    const len = lengthM(draft, s.b - s.a);
    const after = removeWall(draft, s.key);
    const lost = cut ? [] : conflictsOf(draft, after).orphans;
    return (
      <div className="form" data-testid="boundary-panel"><h3>{t('Jaettu väliseinä', 'Shared wall')}</h3>
        <p className="muted">{nameOf(s.rooms[0])} | {nameOf(s.rooms[1])} · {len === null ? `${Math.round(s.b - s.a)} ${t('yksikköä', 'units')}` : fmtLen(len, lang)}</p>
        <p className="muted">{cut ? t('Seinä on poistettu tältä väliltä. Huoneet, nimet ja pinta-alat säilyvät.', 'The wall is removed here. Both rooms, names and areas stay.') : t('Kahden huoneen yhteinen seinä on yksi muokattava raja. Vedä keskikahvaa siirtääksesi sitä: molemmat huoneet muuttuvat.', 'The wall shared by two rooms is one editable boundary. Drag the middle handle to move it: both rooms resize.')}</p>
        {lost.length > 0 && <p className="warn" data-testid="boundary-conflict">{t('Seinällä on kiinnitettyjä kohteita:', 'Objects are mounted on this wall:')} <b>{lost.join(', ')}</b></p>}
        {together && sp && <p className="muted" data-testid="space-dims">{sp.name[lang]}: {(() => { const d = spaceDims(draft, sp); return `${d.area === null ? '' : fmtArea(d.area, lang)}${d.volume === null ? '' : ` · ${fmtVolume(d.volume, lang)}`}`; })()}</p>}
        <div className="btnrow">
          {!cut && <button className="t danger" data-testid="remove-shared" onClick={() => commit(after)}>{t('Poista seinä', 'Remove wall')}</button>}
          {cut && <button className="t" data-testid="restore-shared" onClick={() => commit(restoreWall(draft, s.key))}>{t('Palauta väliseinä', 'Restore wall')}</button>}
          {!together && <button className="t" data-testid="merge-rooms" onClick={() => { const r = mergeRooms(draft, s.rooms[0], s.rooms[1]); if (r.ok) commit(r.layout); }}>{t('Yhdistä huoneet', 'Merge rooms')}</button>}
          {together && sp && <button className="t" data-testid="split-rooms" onClick={() => commit(splitSpace(draft, sp.id))}>{t('Erota huoneet', 'Split rooms')}</button>}
        </div>
        {together && sp && <Field label={t('Yhdistetyn huoneen nimi', 'Merged room name')}><TextIn v={sp.name.fi} aria-label="space-name" on={(n) => commit({ ...draft, spaces: (draft.spaces ?? []).map((x) => (x.id === sp.id ? { ...x, name: { fi: n, en: n } } : x)) })} /></Field>}
      </div>
    );
  }
  if (sel.type === 'edge') {
    const e = draft.net?.edges.find((x) => x.id === sel.id); if (!e) return null;
    const fault = edgeFault(draft, e);
    const endName = (x: Endpoint) => ('c' in x ? `${x.c}.${x.p}` : 'j' in x ? x.j : t('avoin pää', 'open end'));
    return (
      <div className="form" data-testid="edge-panel"><h3>{mediumName(e.medium, lang)} {e.id}</h3>
        <p className="muted">{endName(e.a)} → {endName(e.b)}</p>
        {fault === 'dangling' && <p className="warn">{t('Avoin pää ei johda mihinkään: tämä linja ei vaikuta mihinkään ennen kuin pää liitetään porttiin.', 'An open end leads nowhere: this run has no effect until the end is attached to a port.')}</p>}
        <p className="muted">{t('Vedä keskikahvaa siirtääksesi osuutta, kaksoisnapsauta lisätäksesi mutkan, vedä päätä liittääksesi uudelleen.', 'Drag the middle handle to move a segment, double-click to add a bend, drag an end to reattach.')}</p>
        <div className="btnrow"><button className="t danger" onClick={() => { commit(removeEdge(draft, e.id)); setSel(null); }}>{t('Poista linja', 'Delete run')}</button></div>
      </div>
    );
  }
  if (sel.type === 'junction') {
    const j = draft.net?.junctions.find((x) => x.id === sel.id); if (!j) return null;
    return (
      <div className="form"><h3>{t('Liitos', 'Junction')} {j.id}</h3>
        <p className="muted">{mediumName(j.medium, lang)}</p>
        <div className="btnrow">
          <button className="t" onClick={() => { commit(dissolveJunction(draft, j.id)); setSel(null); }}>{t('Yhdistä läpi', 'Join through')}</button>
          <button className="t danger" onClick={() => { commit(removeJunction(draft, j.id)); setSel(null); }}>{t('Poista', 'Delete')}</button>
        </div>
      </div>
    );
  }
  const o = draft.openings.find((x) => x.id === sel.id); if (!o) return null;
  const resize = (len: number) => {
    const next = resizeOpening(draft, o.id, Math.round(len));
    setRefused(next ? null : o.id);
    if (next) commit(next);
  };
  const metres = lengthM(draft, o.len);
  return (
    <div className="form"><h3>{t('Aukko', 'Opening')}</h3>
      <p className="muted">{t('Pysyvä kulkuaukko. Huoneet säilyvät erillisinä.', 'A permanent passage. The rooms stay separate rooms.')}</p>
      {idField((to) => ({ ...draft, openings: draft.openings.map((x) => (x.id === o.id ? { ...x, id: to } : x)) }))}
      {metres !== null
        ? <Field label={t('Leveys (m)', 'Width (m)')}><DecIn v={Math.round(metres * 100) / 100} lang={lang} min={0.1} max={50} data-testid="opening-width-m" on={(n) => { if (n !== undefined) resize(n / (draft.scale as number)); }} /></Field>
        : <Field label={t('Leveys', 'Width')}><NumIn v={o.len} min={OPENING_MIN} max={OPENING_MAX} on={resize} /></Field>}
      {metres !== null && <p className="muted" data-testid="opening-width">{fmtLen(metres, lang)}</p>}
      {refused === o.id && <p className="warn" role="alert" data-testid="opening-refused">{t('Tämä leveys ei mahdu: tiellä on seinän pää, ovi, laite tai toinen aukko.', 'That width does not fit: a wall end, door, device or another opening is in the way.')}</p>}
      <Field label={t('Korkeus (m)', 'Height (m)')}><DecIn v={o.h} lang={lang} min={0.1} max={50} data-testid="opening-height" on={(n) => commit({ ...draft, openings: draft.openings.map((x) => { if (x.id !== o.id) return x; const { h: _h, ...r } = x; void _h; return n === undefined ? r : { ...r, h: n }; }) })} /></Field>
      <Field label={t('Kynnyksen korkeus (m)', 'Sill height (m)')}><DecIn v={o.sill} lang={lang} min={0} max={50} data-testid="opening-sill" on={(n) => commit({ ...draft, openings: draft.openings.map((x) => { if (x.id !== o.id) return x; const { sill: _s, ...r } = x; void _s; return n === undefined ? r : { ...r, sill: n }; }) })} /></Field>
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
          <button className="t danger" title={t('Poista ryhmä (kohteet jäävät ilman ryhmää)', 'Delete group (objects stay, without a group)')} onClick={() => {
            const rest = draft.groups.filter((x) => x.id !== g.id);
            commit({ ...draft, groups: rest, controls: draft.controls.map((c) => { if (c.group !== g.id) return c; const { group: _g, ...r } = c; return r; }) });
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
            <td><select aria-label={`${t('Ryhmä', 'Group')} ${c.id}`} value={c.group ?? ''} onChange={(e) => commit({ ...draft, controls: draft.controls.map((x) => { if (x.id !== c.id) return x; const { group: _g, ...rest } = x; return e.target.value ? { ...rest, group: e.target.value } : rest; }) })}>
              <option value="">{t('Ei ryhmää', 'No group')}</option>
              {c.group && !draft.groups.some((g) => g.id === c.group) && <option value={c.group}>{c.group} ?</option>}
              {draft.groups.map((g) => <option key={g.id} value={g.id}>{g.name[lang]}</option>)}
            </select></td>
          </tr>
        ))}
      </tbody></table>
    </div>
  );
}

/* ---------------------------------------------------------------- modes */
/** Select value of a cell where the mode accepts several positions. */
const PERMIT = '\u0000permits';
export function ModesPanel({ lang, draft, commit, setSel, issues }: PanelProps) {
  const t = tt(lang);
  const setReq = (mid: string, cid: string, sid: string) => { if (sid !== PERMIT) commit({ ...draft, modes: draft.modes.map((m) => (m.id === mid ? setRequirement(m, cid, sid) : m)) }); };
  const missing = (m: Layout['modes'][number]) => modeControls(m).filter((c) => !draft.controls.some((x) => x.id === c));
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
                  <select className="termsel" aria-label={`${t('Termi', 'Term')} ${m.id}`} value={m.term ?? ''} onChange={(e) => commit({ ...draft, modes: draft.modes.map((x) => { if (x.id !== m.id) return x; const { term: _t, ...rest } = x; return e.target.value ? { ...rest, term: e.target.value as TermId } : rest; }) })}>
                    <option value="">{t('Ei termiä', 'No term')}</option>
                    {TERM_IDS.map((id) => <option key={id} value={id}>{TERMS[id][lang]}</option>)}
                  </select>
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
                    <select aria-label={`${m.name.fi} / ${c.id}`} value={m.requires[c.id] ?? (m.permits?.[c.id] ? PERMIT : '')} onChange={(e) => setReq(m.id, c.id, e.target.value)}>
                      <option value="">–</option>
                      {m.permits?.[c.id] && <option value={PERMIT}>{m.permits[c.id].map((s) => stateLabel(c, s)[lang]).join(' / ')}</option>}
                      {m.requires[c.id] && !c.states.some((s) => s.id === m.requires[c.id]) && <option value={m.requires[c.id]}>{m.requires[c.id]} ?</option>}
                      {c.states.map((s) => <option key={s.id} value={s.id}>{s.label[lang]}</option>)}
                    </select>
                  </td>
                ))}
              </tr>
            ))}
            {draft.modes.some((m) => missing(m).length) && (
              <tr><th colSpan={draft.modes.length + 1} className="ferr error">{t('Puuttuvia kohteita: ', 'Missing objects: ')}{draft.modes.flatMap((m) => missing(m).map((c) => `${m.name.fi}/${c}`)).join(', ')}
                <button className="link" onClick={() => commit({ ...draft, modes: draft.modes.map((m) => pruneMode(m, (id) => draft.controls.some((x) => x.id === id))) })}>{t('Poista viitteet', 'Remove references')}</button></th></tr>
            )}
          </tbody>
        </table>
      </div>
      {modeNotes(draft).map(({ mode: m, text }) => (
        <p key={m.id} className="muted">{m.name[lang]}: {text[lang]} <button className="link" onClick={() => commit({ ...draft, modes: draft.modes.map((x) => { if (x.id !== m.id) return x; const { condition: _c, ...rest } = x; void _c; return rest; }) })}>{t('Poista ehto', 'Remove condition')}</button></p>
      ))}
      <ModeRulesEditor draft={draft} commit={commit} lang={lang} />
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
    const n: Challenge = { id, title: { fi: `Haaste ${draft.challenges.length + 1}`, en: `Challenge ${draft.challenges.length + 1}` }, target, startMode: first && first.id !== target ? first.id : null, start: first ? startFrom(draft, first) : {} };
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
  const parts = extraParts(ch?.extra);
  const extra = parts.count ?? null;
  const setCount = (count: typeof parts.count) => up({ extra: joinExtra({ ...parts, count }) });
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
          <Field label={t('Sähkökatko (s, tyhjä = ei)', 'Blackout at (s, empty = none)')}>
            <input type="number" min={1} max={3600} aria-label="challenge-blackout" value={ch.blackoutAt ?? ''} onChange={(e) => { const v = e.target.value; const { blackoutAt: _b, ...rest } = ch; void _b; commit({ ...draft, challenges: draft.challenges.map((c) => (c.id === ch.id ? (v === '' ? rest : { ...rest, blackoutAt: Math.min(3600, Math.max(1, Math.round(Number(v)))) }) : c)) }); }} />
          </Field>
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
              <button className="link" onClick={(e) => { e.preventDefault(); const m = draft.modes.find((x) => x.id === ch.startMode); if (m) up({ start: Object.fromEntries(Object.entries(startFrom(draft, m)).filter(([c, s]) => draft.controls.find((x) => x.id === c)?.initial !== s)) }); }}>{t('kopioi aktiivisesta tilasta', 'copy from active mode')}</button>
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
              if (!e.target.checked) { setCount(undefined); return; }
              const g = draft.groups.find((x) => draft.controls.some((c) => c.group === x.id)); if (!g) return;
              const cs = draft.controls.filter((c) => c.group === g.id);
              setCount({ t: 'count', cs: cs.map((c) => c.id), s: commonStates(cs)[0] ?? cs[0].states[0].id, op: '>=', n: 1 });
            }} /> {t('Käytössä', 'Enabled')}</label>
            {extra && (
              <div className="grid2">
                <Field label={t('Ryhmä', 'Group')}><select value={grpOf(extra.cs)} onChange={(e) => { const cs = draft.controls.filter((c) => c.group === e.target.value); setCount({ ...extra, cs: cs.map((c) => c.id), s: commonStates(cs)[0] ?? extra.s }); }}>
                  <option value="" disabled>–</option>{draft.groups.map((g) => <option key={g.id} value={g.id}>{g.name[lang]}</option>)}</select></Field>
                <Field label={t('Tila', 'State')}><select value={extra.s} onChange={(e) => setCount({ ...extra, s: e.target.value })}>
                  {commonStates(draft.controls.filter((c) => extra.cs.includes(c.id))).map((s) => <option key={s} value={s}>{s}</option>)}</select></Field>
                <Field label={t('Ehto', 'Condition')}><select value={extra.op} onChange={(e) => setCount({ ...extra, op: e.target.value as '>=' | '<=' | '==' })}><option value=">=">{t('vähintään', 'at least')}</option><option value="<=">{t('enintään', 'at most')}</option><option value="==">{t('tasan', 'exactly')}</option></select></Field>
                <Field label="N"><NumIn v={extra.n} min={0} max={50} step={1} on={(n) => setCount({ ...extra, n })} /></Field>
              </div>
            )}
          </details>
          <AtmosphereCondition draft={draft} ch={ch} up={up} lang={lang} />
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


/* ---------------------------------------------------------------- lines (linjakortit) */
export function LinesPanel({ lang, draft, commit, setSel }: PanelProps) {
  const t = tt(lang);
  const [cur, setCur] = useState<string | null>(null);
  const lines = draft.lines ?? [];
  const line = lines.find((l) => l.id === cur) ?? lines[0] ?? null;
  const cabinets = draft.controls.filter((c) => isInertKind(c.kind));
  const free = line ? draft.controls.filter((c) => !isInertKind(c.kind) && !line.members.some((m) => m.c === c.id)) : [];
  const ctlName = (id: string) => draft.controls.find((c) => c.id === id)?.name[lang] ?? id;
  const [grp, setGrp] = useState('');
  return (
    <div className="form wide" data-testid="lines-panel">
      <h3>{t('Linjakortit', 'Line cards')}</h3>
      {cabinets.length === 0 && <p className="muted">{t('Aseta ensin linjakaappi (Ovet ja luukut ... Linjakaappi) piirrokseen.', 'Place a line cabinet on the drawing first.')}</p>}
      <div className="row2">
        <select aria-label={t('Valitse linja', 'Select line')} value={line?.id ?? ''} onChange={(e) => setCur(e.target.value)}>
          {lines.map((l) => <option key={l.id} value={l.id}>{l.id} {l.name.fi}</option>)}
          {!lines.length && <option value="">{t('(ei linjoja)', '(no lines)')}</option>}
        </select>
        <button className="t" data-testid="line-add" onClick={() => { const r = addLine(draft, cabinets.find((c) => !lines.some((l) => l.cabinet === c.id))?.id ?? ''); if (r) { commit(r.layout); setCur(r.id); } }}>{t('+ Uusi linja', '+ New line')}</button>
      </div>
      {line && (
        <>
          <label className="fld"><span>{t('Linjan nimi', 'Line name')}</span>
            <input type="text" aria-label="line-name" maxLength={LIMITS.text} value={line.name.fi} onChange={(e) => commit(renameLine(draft, line.id, e.target.value))} /></label>
          <label className="fld"><span>{t('Linjakaappi', 'Line cabinet')}</span>
            <select aria-label="line-cabinet" value={line.cabinet} onChange={(e) => commit(setCabinet(draft, line.id, e.target.value))}>
              <option value="">{t('(ei kaappia)', '(no cabinet)')}</option>
              {line.cabinet && !cabinets.some((c) => c.id === line.cabinet) && <option value={line.cabinet}>{line.cabinet} ?</option>}
              {cabinets.map((c) => { const other = lines.find((x) => x.id !== line.id && x.cabinet === c.id); return <option key={c.id} value={c.id}>{c.id} {c.name[lang]}{other ? ` (${t('avaa nyt linjan', 'now opens line')} ${other.id})` : ''}</option>; })}
            </select></label>
          {!line.cabinet && <p className="warn" role="alert">{t('Linjalla ei ole kaappia: mikään kaappi ei avaa sitä.', 'This line has no cabinet: nothing opens it.')}</p>}
          <table className="mini" data-testid="line-members"><thead><tr><th>{t('Kohde', 'Object')}</th><th>{t('Nro', 'No.')}</th><th>x</th><th>y</th><th /></tr></thead><tbody>
            {line.members.map((m, i) => (
              <tr key={m.c}>
                <th><button className="link" onClick={() => setSel({ type: 'control', id: m.c })}><span className="rid">{m.c}</span> {ctlName(m.c)}</button></th>
                <td><input type="text" className="tagin" aria-label={`${t('Numero', 'Number')} ${m.c}`} maxLength={LIMITS.tag} value={m.tag} onChange={(e) => commit(setTag(draft, line.id, m.c, e.target.value))} /></td>
                <td><NumIn v={line.pos?.[m.c]?.x ?? 0} min={0} max={100} step={5} on={(n) => commit(setPos(draft, line.id, m.c, n, line.pos?.[m.c]?.y ?? 50))} /></td>
                <td><NumIn v={line.pos?.[m.c]?.y ?? 0} min={0} max={100} step={5} on={(n) => commit(setPos(draft, line.id, m.c, line.pos?.[m.c]?.x ?? 50, n))} /></td>
                <td className="nowrap">
                  <button className="t" aria-label={`${t('Ylös', 'Up')} ${m.c}`} disabled={i === 0} onClick={() => commit(moveMember(draft, line.id, m.c, -1))}>↑</button>
                  <button className="t" aria-label={`${t('Alas', 'Down')} ${m.c}`} disabled={i === line.members.length - 1} onClick={() => commit(moveMember(draft, line.id, m.c, 1))}>↓</button>
                  <button className="t danger" aria-label={`${t('Poista linjalta', 'Remove from line')} ${m.c}`} onClick={() => commit(removeMember(draft, line.id, m.c))}>✕</button>
                </td>
              </tr>
            ))}
          </tbody></table>
          {line.members.length === 0 && <p className="muted">{t('Linja on tyhjä. Lisää kohteita tai kopioi ryhmästä.', 'The line is empty. Add objects or seed from a group.')}</p>}
          <div className="row2">
            <select aria-label={t('Lisää kohde linjalle', 'Add object to line')} value="" onChange={(e) => e.target.value && commit(addMember(draft, line.id, e.target.value))}>
              <option value="">{t('+ Lisää kohde', '+ Add object')}</option>
              {free.map((c) => <option key={c.id} value={c.id}>{c.id} {c.name[lang]}</option>)}
            </select>
          </div>
          <div className="row2">
            <select aria-label={t('Ryhmä', 'Group')} value={grp} onChange={(e) => setGrp(e.target.value)}>
              <option value="">{t('Ryhmästä...', 'From group...')}</option>
              {draft.groups.map((g) => <option key={g.id} value={g.id}>{g.name[lang]}</option>)}
            </select>
            <button className="t" data-testid="line-seed" disabled={!grp} onClick={() => commit(seedLineFromGroup(draft, line.id, grp))}>{t('Lisää ryhmän kohteet', 'Seed from group')}</button>
          </div>
          <div className="row2">
            <button className="t" data-testid="line-default" disabled={!line.pos} onClick={() => commit(defaultDrawing(draft, line.id))}>{t('Oletuspiirros', 'Default drawing')}</button>
            <button className="t" onClick={() => { const r = copyLine(draft, line.id, line.cabinet); if (r) { commit(r.layout); setCur(r.id); } }}>{t('Kopioi linja', 'Copy line')}</button>
            <button className="t danger" data-testid="line-del" onClick={() => { commit(removeLine(draft, line.id)); setCur(null); }}>{t('Poista linja', 'Delete line')}</button>
          </div>
        </>
      )}
      <h3>{t('Sähkö ja valot', 'Power and lights')}</h3>
      <label className="fld"><span>{t('Varavoimakone', 'Generator')}</span>
        <select aria-label="power-generator" value={draft.power?.generator ?? ''} onChange={(e) => commit({ ...draft, power: e.target.value ? { generator: e.target.value } : undefined })}>
          <option value="">{t('(ei valittu)', '(none)')}</option>
          {draft.controls.filter((c) => c.kind === 'generator').map((c) => <option key={c.id} value={c.id}>{c.id} {c.name[lang]}</option>)}
        </select></label>
      <table className="mini" data-testid="lights"><tbody>
        {(draft.lights ?? []).map((li) => (
          <tr key={li.id}>
            <th>{li.id}</th>
            <td><NumIn v={li.x} on={(n) => commit(updateLight(draft, li.id, { x: n }))} /></td>
            <td><NumIn v={li.y} on={(n) => commit(updateLight(draft, li.id, { y: n }))} /></td>
            <td><NumIn v={li.r} min={8} max={400} on={(n) => commit(updateLight(draft, li.id, { r: n }))} /></td>
            <td><label className="chk"><input type="checkbox" checked={!!li.backup} aria-label={`${t('Varavalo', 'Backup light')} ${li.id}`} onChange={(e) => commit(updateLight(draft, li.id, { backup: e.target.checked || undefined }))} /> {t('vara', 'backup')}</label></td>
            <td><button className="t danger" aria-label={`${t('Poista valo', 'Delete light')} ${li.id}`} onClick={() => commit(removeLight(draft, li.id))}>✕</button></td>
          </tr>
        ))}
      </tbody></table>
      <div className="row2">
        <button className="t" data-testid="light-add" onClick={() => commit(addLight(draft, Math.round(draft.world.w / 2), Math.round(draft.world.h / 2), false))}>{t('+ Hätävalo', '+ Emergency light')}</button>
        <button className="t" onClick={() => commit(addLight(draft, Math.round(draft.world.w / 2), Math.round(draft.world.h / 2), true))}>{t('+ Varavalo', '+ Backup light')}</button>
      </div>
      <p className="muted">{t('Hätävalot palavat sähkökatkossa. Varavalot palavat vain, kun varavoimakone käy.', 'Emergency lights burn in a blackout. Backup lights burn only while the generator runs.')}</p>
    </div>
  );
}

function EnvelopeRole({ c, draft, commit, lang }: { c: Control; draft: Layout; commit: (l: Layout) => void; lang: Lang }) {
  const t = tt(lang);
  const role = envRoleOf(draft, c.id);
  const value = role.kind === 'entrance' ? `e${role.group}` : role.kind;
  const door = c.kind !== 'elcab';
  return (
    <Field label={t('Rooli suojassa', 'Role in the shelter')}>
      <select data-testid="env-role" value={value} onChange={(e) => {
        const v = e.target.value;
        commit(setEnvRole(draft, c.id, v.startsWith('e') ? { kind: 'entrance', group: Number(v.slice(1)) } : v === 'seal' ? { kind: 'seal' } : v === 'electrical' ? { kind: 'electrical' } : { kind: 'none' }));
      }}>
        <option value="none">{t('Ei roolia', 'No role')}</option>
        {door && [1, 2, 3, 4].map((n) => <option key={n} value={`e${n}`}>{t(`Sisäänkäynti ${n} (sarjassa saman numeron kanssa)`, `Entrance ${n} (in series with the same number)`)}</option>)}
        {door && <option value="seal">{t('Yksittäinen läpivienti', 'Single penetration')}</option>}
        {!door && <option value="electrical">{t('Sähkökeskus (valitsee verkon tai varavoiman)', 'Electrical cabinet (selects mains or backup)')}</option>}
      </select>
    </Field>
  );
}

/** Game parameters of a pressure-relief or reverse-closure device. Dimensionless game values, not ratings. */
function DeviceParamsEditor({ c, lang, up }: { c: Control; lang: Lang; up: (p: Partial<Control>) => void }) {
  const t = tt(lang);
  const p = paramsOf(c);
  const set = (k: keyof DeviceParams, v: number | string) => up({ params: { ...p, [k]: v } as DeviceParams });
  const problems = paramIssues(p);
  const bad = (f: string) => problems.find((x) => x.field === f);
  const row = (k: 'threshold' | 'delay' | 'residual' | 'recoveryTime', fi: string, en: string) => (
    <Field label={`${t(fi, en)} (${PARAM_RANGE[k].unit[lang]})`}>
      <NumIn v={p[k]} min={PARAM_RANGE[k].min} max={PARAM_RANGE[k].max} step={PARAM_RANGE[k].step} on={(n) => set(k, n)} />
      {bad(k) && <span className="warn" role="alert">{bad(k)![lang]}</span>}
    </Field>
  );
  return (
    <details data-testid="device-params">
      <summary>{t('Pelin ominaisuudet', 'Game properties')}</summary>
      <p className="muted">{PROVENANCE[lang]}</p>
      {closableKind(c.kind) && (
        <label className="chk" data-testid="closable-toggle">
          <input type="checkbox" checked={isClosable(c)} onChange={(e) => { const n = withClosable(c, e.target.checked); up({ closable: n.closable, states: n.states, initial: n.initial }); }} />
          {t('Suljettava: Automaattinen / Suljettu', 'Closable: Automatic / Closed')}
          <small className="muted"> {t('Suljettu poistaa aukon pelin idealisoidussa mallissa. Ei lupaa fyysistä tiiviyttä.', 'Closed removes the passage in the idealised game model. It promises no physical airtightness.')}</small>
        </label>
      )}
      {hasRelief(c.kind) && row('threshold', 'Avautumiskynnys', 'Response threshold')}
      {hasClosure(c.kind) && <>
        {row('delay', 'Sulkeutumisviive', 'Closure delay')}
        {row('residual', 'Jäännösvuoto', 'Residual leakage')}
        <Field label={t('Palautuminen', 'Recovery')}>
          <select value={p.recovery} onChange={(e) => set('recovery', e.target.value)}><option value="auto">{t('Automaattinen', 'Automatic')}</option><option value="manual">{t('Käsin', 'Manual')}</option></select>
        </Field>
        {p.recovery === 'auto' && row('recoveryTime', 'Palautumisaika', 'Recovery time')}
      </>}
      <button className="t" onClick={() => up({ params: undefined })} disabled={!c.params}>{t('Palauta oletukset', 'Restore defaults')}</button>
      <small className="muted"> {t('Oletus', 'Default')}: {DEFAULT_PARAMS.threshold} / {DEFAULT_PARAMS.delay} s</small>
    </details>
  );
}

/** The line a cabinet opens. One cabinet, one line: pick, take a suggestion, or make a new line for it. */
function CabinetLine({ c, draft, commit, lang }: { c: Control; draft: Layout; commit: (l: Layout) => void; lang: Lang }) {
  const t = tt(lang);
  const lines = draft.lines ?? [];
  const mine = lines.filter((ln) => ln.cabinet === c.id);
  const best = bestSuggestion(draft, c.id);
  const sug = suggestLines(draft, c.id);
  return (
    <div className="cabline" data-testid="cabinet-line">
      <Field label={t('Linja, jonka kaappi avaa', 'Line this cabinet opens')}>
        <select data-testid="cabinet-line-select" value={mine[0]?.id ?? ''} onChange={(e) => commit(e.target.value ? assignLine(draft, c.id, e.target.value) : unassignCab(draft, c.id))}>
          <option value="">{t('(ei linjaa)', '(no line)')}</option>
          {lines.map((ln) => <option key={ln.id} value={ln.id}>{ln.id} {ln.name[lang]}{ln.cabinet && ln.cabinet !== c.id ? ` (${t('nyt', 'now')} ${ln.cabinet})` : ''}</option>)}
        </select>
      </Field>
      {mine.length > 1 && <p className="warn" role="alert">{t(`Kaapilla on ${mine.length} linjaa. Yksi kaappi avaa yhden linjan: valitse yksi.`, `This cabinet has ${mine.length} lines. One cabinet opens one line: choose one.`)}</p>}
      {!mine.length && (
        <div className="btnrow">
          {best && <button className="t" data-testid="suggest-line" onClick={() => commit(assignLine(draft, c.id, best.id))}>{t(`Lähin linja: ${best.id}`, `Nearest line: ${best.id}`)}</button>}
          {!best && sug.length > 1 && <span className="muted">{t('Useampi linja on yhtä lähellä. Valitse käsin.', 'Several lines are equally near. Choose by hand.')}</span>}
          <button className="t" onClick={() => { const r = addLine(draft, c.id); if (r) commit(r.layout); }}>{t('Luo uusi linja', 'Create a new line')}</button>
        </div>
      )}
    </div>
  );
}
const unassignCab = (l: Layout, cab: string): Layout => ({ ...l, lines: (l.lines ?? []).map((ln) => (ln.cabinet === cab ? { ...ln, cabinet: '' } : ln)) });

/* ---------------------------------------------------------------- wall devices (schema 6) */
const SPACE_NAME = (draft: Layout, id: string | null, lang: Lang): string => (id === null ? '?' : id === OUT ? (lang === 'fi' ? 'Ulkopuoli' : 'Outside') : draft.rooms.find((r) => r.id === id)?.name[lang] ?? id);

/** The wall is the connection: which two spaces it joins, which way air may pass, and whether it is ducted at all. */
function WallPanel({ c, draft, commit, lang }: { c: Control; draft: Layout; commit: (l: Layout) => void; lang: Lang }) {
  const t = tt(lang);
  const conn = connOf(c);
  const info = wallInfo(draft, c);
  const flow = c.flow ?? defaultFlow(c.kind);
  const up = (p: Partial<Control>) => commit({ ...draft, controls: draft.controls.map((x) => (x.id === c.id ? { ...x, ...p } : x)) });
  const setConn = (to: 'wall' | 'duct') => {
    if (to === conn) return;
    // Leaving the duct model keeps every run: the ends stay as open ends where the port was.
    commit(to === 'wall' ? { ...detachControl(draft, c.id), controls: draft.controls.map((x) => (x.id === c.id ? { ...x, conn: 'wall' } : x)) } : { ...draft, controls: draft.controls.map((x) => (x.id === c.id ? { ...x, conn: 'duct' } : x)) });
  };
  const spaces = [{ id: OUT, name: SPACE_NAME(draft, OUT, lang) }, ...draft.rooms.map((r) => ({ id: r.id, name: r.name[lang] }))];
  const sel = (side: 'front' | 'back') => (
    <select aria-label={side === 'front' ? t('Edessä oleva tila', 'Space in front') : t('Takana oleva tila', 'Space behind')} data-testid={`wall-${side}`} value={c.sides?.[side] ?? ''}
      onChange={(e) => up({ sides: { ...c.sides, [side]: e.target.value || undefined } })}>
      <option value="">{t('Automaattinen', 'Automatic')}: {SPACE_NAME(draft, info.sides[side], lang)}</option>
      {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
  return (
    <details open data-testid="wall-panel">
      <summary>{t('Seinäliitäntä', 'Wall connection')}</summary>
      {c.kind !== 'wallvent' && c.kind !== 'transfer' && c.kind !== 'transferdamper' && (
        <Field label={t('Liitäntätapa', 'Connection type')}>
          <select value={conn} data-testid="wall-conn" onChange={(e) => setConn(e.target.value as 'wall' | 'duct')}>
            <option value="wall">{t('Pelkkä seinä (ei kanavaa)', 'The wall itself (no duct)')}</option>
            <option value="duct">{t('Kanavapääte (vanha malli)', 'Ducted endpoint (legacy variant)')}</option>
          </select>
        </Field>
      )}
      {conn === 'wall' && (
        <>
          {(() => {
            const cn = connectionOf(draft, c);
            return (
              <div className="connbox" data-testid="wall-connection" data-connects={cn.volumes.connects}>
                <b>{cn.path[lang]}</b><br />{cn.status[lang]}
                {cn.fix && <p className="warn" role="alert">{cn.fix[lang]}</p>}
              </div>
            );
          })()}
          <Field label={t('Edessä (laitteen kasvot)', 'Front (the side it faces)')}>{sel('front')}</Field>
          <Field label={t('Takana', 'Behind')}>{sel('back')}</Field>
          <Field label={t('Sallittu suunta', 'Allowed direction')}>
            <select value={flow} data-testid="wall-flow" disabled={c.kind !== 'wallvent'} onChange={(e) => up({ flow: e.target.value as 'out' | 'in' | 'both' })}>
              <option value="out">{t('Vain ulospäin (suojatilasta poispäin)', 'Outward only (away from the protected side)')}</option>
              <option value="in">{t('Vain sisäänpäin', 'Inward only')}</option>
              <option value="both">{t('Molempiin suuntiin', 'Both directions')}</option>
            </select>
          </Field>
          <p className="muted">{t('Avoin aukko sallii virtauksen, mutta ei määrää sen suuntaa tai määrää. Käännä laite (R) vaihtaaksesi puolet.', 'An open aperture permits flow; it does not prescribe its direction or amount. Rotate the device (R) to swap the sides.')}</p>
        </>
      )}
    </details>
  );
}

function DrivePanel({ c, draft, commit, lang }: { c: Control; draft: Layout; commit: (l: Layout) => void; lang: Lang }) {
  const t = tt(lang);
  const d = driveOf(c);
  const set = (nd: DriveCfg) => commit({ ...draft, controls: draft.controls.map((x) => (x.id === c.id ? withDrive(x, nd) : x)) });
  return (
    <fieldset className="field" data-testid="drive-panel">
      <legend>{t('Käyttö', 'Drive')}</legend>
      <label><input type="checkbox" checked={d.electric} disabled={!d.manual} onChange={(e) => set({ ...d, electric: e.target.checked })} /> {t('Sähkökäyttö', 'Electric drive')}</label>
      <label><input type="checkbox" checked={d.manual} disabled={!d.electric} onChange={(e) => set({ ...d, manual: e.target.checked })} /> {t('Käsikäyttö (veivi)', 'Manual drive (crank)')}</label>
      {d.electric && (
        <label>{t('Sähkönopeudet', 'Electric speeds')}{' '}
          <select value={d.speeds} onChange={(e) => set({ ...d, speeds: Number(e.target.value) as 1 | 2 | 3 })}>
            <option value={1}>1</option><option value={2}>2 ({t('hidas, nopea', 'low, high')})</option><option value={3}>3 (I, II, III)</option>
          </select>
        </label>
      )}
      <p className="muted">{t('Tilat vaihtuvat; vanhat tilavaatimukset, jotka viittaavat poistuneeseen tilaan, tarkistetaan tallennettaessa.', 'The state list changes; modes that require a removed state are flagged on save.')}</p>
    </fieldset>
  );
}
function StepsPanel({ c, draft, commit, lang }: { c: Control; draft: Layout; commit: (l: Layout) => void; lang: Lang }) {
  const t = tt(lang);
  return (
    <fieldset className="field" data-testid="steps-panel">
      <legend>{t('Säätöportaat', 'Adjustment steps')}</legend>
      <select value={damperSteps(c)} onChange={(e) => commit({ ...draft, controls: draft.controls.map((x) => (x.id === c.id ? withSteps(x, Number(e.target.value) as 3 | 5) : x)) })}>
        <option value={3}>{t('3: kiinni, puoliksi, auki', '3: closed, half, open')}</option>
        <option value={5}>{t('5: terän kulma 0 / 22 / 45 / 67 / 90 °', '5: blade angle 0 / 22 / 45 / 67 / 90 deg')}</option>
      </select>
    </fieldset>
  );
}

function TrapPanel({ c, draft, commit, lang }: { c: Control; draft: Layout; commit: (l: Layout) => void; lang: Lang }) {
  const t = tt(lang);
  const up = (trap: Control['trap']) => commit({ ...draft, controls: draft.controls.map((x) => { if (x.id !== c.id) return x; const { trap: _o, ...rest } = x; void _o; return trap ? { ...rest, trap } : rest; }) });
  return (
    <fieldset className="field" data-testid="trap-panel">
      <legend>{t('Vesilukko', 'Trap (water seal)')}</legend>
      <select value={c.trap ?? 'unknown'} onChange={(e) => up(e.target.value as Control['trap'])}>
        <option value="intact">{t('Ehjä: estää ilmareitin', 'Intact: blocks the air path')}</option>
        <option value="ineffective">{t('Tehoton: ilmareitti on mahdollinen', 'Ineffective: an air path is possible')}</option>
        <option value="unknown">{t('Tuntematon: ei päätellä mitään', 'Unknown: nothing is inferred')}</option>
      </select>
      <p className="muted">{t('Ilmavuoto vaatii tehottoman vesilukon ja yhtenäisen viemärireitin ulos. Veden saatavuus ei ole ilmareitti.', 'Air leakage needs an ineffective trap and a continuous drain route to the outside. Water supply is not an air path.')}</p>
    </fieldset>
  );
}
