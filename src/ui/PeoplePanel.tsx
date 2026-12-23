/** Occupancy interface of v1.8: the one-line shelter summary, the per-room list and the move control. */
import { useState } from 'react';
import type { Lang, Layout, Run } from '../engine/types';
import { canEditOccupancy, initialOccupants, occupancyReadings, occupantsIn } from '../engine/occupancy';
import type { OccupancyReading } from '../engine/occupancy';
import { co2Readings } from '../engine/co2';
import type { Co2Reading } from '../engine/co2';
import { LIMITS } from '../engine/limits';
import { fmtNum } from '../engine/plan';
import { L, fmtOpt, fmtPpm } from './format';

export type OccAction =
  | { t: 'set'; zone: string; n: number }
  | { t: 'move'; from: string; to: string; n: number }
  | { t: 'example' }
  | { t: 'clear' };

/** CO2 of one volume. A layout without a drawn network has one shared volume. */
export const co2Of = (l: Layout, read: Co2Reading | null, zone: string): number | null => (read ? (l.net ? read.rooms.find((r) => r.id === zone)?.ppm : read.rooms[0]?.ppm) ?? null : null);

const capacityText = (o: OccupancyReading, lang: Lang): string => (o.capacity === null ? '' : o.free! >= 0 ? L(lang, `${o.free} paikkaa vapaana`, `${o.free} places free`) : L(lang, `${-o.free!} yli mitoituksen`, `${-o.free!} over capacity`));

export type Dock = 'people' | 'history' | null;
export function SummaryBar({ layout, run, lang, dock, setDock }: { layout: Layout; run: Run; lang: Lang; dock: Dock; setDock: (d: Dock) => void }) {
  const o = occupancyReadings(layout, run), c = co2Readings(layout, run);
  const top = c && c.rooms.length ? c.rooms.reduce((a, b) => (b.ppm > a.ppm ? b : a)) : null;
  const topName = top && layout.net && c!.rooms.length > 1 ? o.rooms.find((r) => r.id === top.id)?.name[lang] : null;
  return (
    <div className="summary" data-ui="1" data-testid="summary">
      <span className="sm-item"><span className="k">{L(lang, 'Henkilöt', 'People')}</span> <b data-testid="sum-people">{o.total}{o.capacity !== null ? ` / ${o.capacity}` : ''}</b>{o.capacity !== null && <small data-testid="sum-free" className={o.free! < 0 ? 'warn' : ''}> {capacityText(o, lang)}</small>}</span>
      {c && <span className="sm-item"><span className="k">{L(lang, 'CO₂ keskiarvo', 'Mean CO₂')}</span> <b data-testid="sum-mean">{fmtPpm(c.meanPpm, lang)} ppm</b></span>}
      {c && <span className="sm-item"><span className="k">{L(lang, 'Suurin', 'Highest')}</span> <b data-testid="sum-max">{fmtPpm(c.maxPpm, lang)} ppm</b>{topName && <small> {topName}</small>}</span>}
      <span className="sm-btns">
        <button data-testid="dock-people" aria-expanded={dock === 'people'} aria-pressed={dock === 'people'} onClick={() => setDock(dock === 'people' ? null : 'people')}>{L(lang, 'Henkilöt', 'People')}</button>
        {c && <button data-testid="dock-history" aria-expanded={dock === 'history'} aria-pressed={dock === 'history'} onClick={() => setDock(dock === 'history' ? null : 'history')}>{L(lang, 'Historia', 'History')}</button>}
      </span>
    </div>
  );
}

/** A whole number that commits on Enter or blur, so typing does not move people digit by digit. */
function Count({ v, max, on, label, testid, disabled }: { v: number; max: number; on: (n: number) => void; label: string; testid: string; disabled?: boolean }) {
  const [local, setLocal] = useState<string | null>(null);
  const done = () => { if (local !== null && /^\d+$/.test(local.trim())) on(Math.min(max, Number(local.trim()))); setLocal(null); };
  return <input type="text" inputMode="numeric" aria-label={label} data-testid={testid} disabled={disabled} value={local ?? String(v)}
    onChange={(e) => setLocal(e.target.value)} onBlur={done} onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === 'Enter') done(); if (e.key === 'Escape') setLocal(null); }} />;
}

export function Stepper({ zone, name, n, cells, on, lang, disabled }: { zone: string; name: string; n: number; cells: number; on: (a: OccAction) => void; lang: Lang; disabled: boolean }) {
  const max = LIMITS.occupants * cells;
  const set = (v: number) => on({ t: 'set', zone, n: Math.max(0, Math.min(max, v)) });
  return (
    <span className="stepper">
      <button aria-label={`${L(lang, 'Vähennä', 'Remove one')}: ${name}`} data-testid={`occ-minus-${zone}`} disabled={disabled || n <= 0} onClick={() => set(n - 1)}>−</button>
      <Count v={n} max={max} on={set} label={`${L(lang, 'Henkilömäärä', 'People')}: ${name}`} testid={`occ-${zone}`} disabled={disabled} />
      <button aria-label={`${L(lang, 'Lisää', 'Add one')}: ${name}`} data-testid={`occ-plus-${zone}`} disabled={disabled || n >= max} onClick={() => set(n + 1)}>+</button>
    </span>
  );
}

/** Move people from one volume to another. `from` fixed: the control of a room card. */
export function MoveForm({ rooms, run, from: fixed, on, lang }: { rooms: { id: string; name: { fi: string; en: string } }[]; run: Run; from?: string; on: (a: OccAction) => void; lang: Lang }) {
  const [pick, setPick] = useState('');
  const [dest, setDest] = useState('');
  const [n, setN] = useState(5);
  if (rooms.length < 2) return null;
  const from = fixed ?? (rooms.some((r) => r.id === pick) ? pick : rooms.find((r) => occupantsIn(run, r.id) > 0)?.id ?? rooms[0].id);
  const others = rooms.filter((r) => r.id !== from);
  const to = others.some((r) => r.id === dest) ? dest : others[0].id;
  const k = Math.min(n, occupantsIn(run, from));
  return (
    <div className="moveform" data-testid="move-form">
      <span className="k">{L(lang, 'Siirrä', 'Move')}</span>
      <Count v={n} max={LIMITS.occupants} on={setN} label={L(lang, 'Siirrettävien määrä', 'Number to move')} testid="move-n" />
      {!fixed && <label>{L(lang, 'mistä', 'from')} <select data-testid="move-from" value={from} onChange={(e) => setPick(e.target.value)}>{rooms.map((r) => <option key={r.id} value={r.id}>{r.name[lang]} ({occupantsIn(run, r.id)})</option>)}</select></label>}
      <label>{L(lang, 'mihin', 'to')} <select data-testid="move-to" value={to} onChange={(e) => setDest(e.target.value)}>{others.map((r) => <option key={r.id} value={r.id}>{r.name[lang]}</option>)}</select></label>
      <button data-testid="move-go" disabled={k <= 0} onClick={() => on({ t: 'move', from, to, n })}>{L(lang, 'Siirrä', 'Move')}</button>
    </div>
  );
}

export function PeoplePanel({ layout, run, lang, on, onRoom }: { layout: Layout; run: Run; lang: Lang; on: (a: OccAction) => void; onRoom: (zone: string) => void }) {
  const o = occupancyReadings(layout, run), c = co2Readings(layout, run), edit = canEditOccupancy(run);
  const example = Object.keys(initialOccupants(layout)).length > 0;
  const cellsOf = (zone: string) => (layout.spaces ?? []).find((s) => s.id === zone)?.cells.length ?? 1;
  return (
    <div data-testid="people-panel">
      {!edit && <p className="dnote" data-testid="people-locked">{L(lang, 'Haasteen henkilömäärää ei voi muuttaa.', 'Occupancy is fixed in a challenge.')}</p>}
      <p className="dnote">
        {L(lang, 'Pinta-ala', 'Area')} {fmtNum(o.area, lang, 0)} m² · {fmtNum(o.volume, lang, 0)} m³
        {o.total > 0 && <> · {fmtOpt(o.areaPer, lang)} m²/{L(lang, 'hlö', 'person')} · {fmtOpt(o.volumePer, lang)} m³/{L(lang, 'hlö', 'person')}</>}
      </p>
      <ul className="roomlist">
        {o.rooms.map((r) => (
          <li key={r.id} data-zone={r.id}>
            <button className="rname" onClick={() => onRoom(r.id)} title={L(lang, 'Näytä huoneen tiedot', 'Show room details')}>{r.name[lang]}</button>
            <Stepper zone={r.id} name={r.name[lang]} n={r.occupants} cells={cellsOf(r.id)} on={on} lang={lang} disabled={!edit} />
            <small data-testid={`row-info-${r.id}`}>{fmtOpt(r.area > 0 ? r.occupants / r.area : 0, lang, 2)} {L(lang, 'hlö/m²', '/m²')}{c && layout.net ? ` · ${fmtPpm(co2Of(layout, c, r.id), lang)} ppm` : ''}</small>
          </li>
        ))}
      </ul>
      {edit && <>
        <MoveForm rooms={o.rooms} run={run} on={on} lang={lang} />
        <div className="dbtns">
          {example && <button data-testid="occ-example" onClick={() => on({ t: 'example' })}>{L(lang, 'Palauta esimerkki', 'Restore example')}</button>}
          <button data-testid="occ-clear" disabled={o.total === 0} onClick={() => on({ t: 'clear' })}>{L(lang, 'Tyhjennä', 'Clear')}</button>
        </div>
      </>}
    </div>
  );
}
