import { useMemo } from 'react';
import type { Lang, Layout, Run } from '../engine/types';
import { referencePa, roomReadings } from '../engine/atmosphere';
import { fmtNum, roomDims } from '../engine/plan';
import { zoneGraph } from '../engine/zones';
import { hasSim } from '../engine/physics';
import { tr } from '../i18n';
import { canEditOccupancy, occupancyReadings } from '../engine/occupancy';
import { co2Readings } from '../engine/co2';
import { MoveForm, Stepper, co2Of } from './PeoplePanel';
import type { OccAction } from './PeoplePanel';
import { fmtOpt, fmtPpm } from './format';

const L = (lang: Lang, fi: string, en: string) => (lang === 'fi' ? fi : en);

export const signedPa = (pa: number, lang: Lang): string => { const v = Math.round(pa) || 0; return `${v > 0 ? '+' : ''}${fmtNum(v, lang, 0)} Pa`; };

/** Calculated values of one room. Layouts without per-room readings show the plan's dimensions and the shared pressure. */
export function RoomCard({ layout, run, lang, id, onClose, onOcc }: { layout: Layout; run: Run; lang: Lang; id: string; onClose: () => void; /** Missing = people are not shown (guide). */ onOcc?: (a: OccAction) => void }) {
  const zone = useMemo(() => { const g = zoneGraph(layout); return g.zones.find((z) => z.id === g.zoneOf[id]); }, [layout, id]);
  const room = layout.rooms.find((r) => r.id === id);
  const reading = useMemo(() => roomReadings(layout, run).find((r) => r.id === zone?.id), [layout, run, zone]);
  if (!room) return null;
  const dims = reading ?? (() => { const d = roomDims(layout, room); return { area: d.area, height: d.height, volume: d.volume }; })();
  const m = (v: number | null, unit: string, dp = 1) => (v === null ? '–' : `${fmtNum(v, lang, dp)} ${unit}`);
  const occ = onOcc && zone ? occupancyReadings(layout, run) : null;
  const q = occ?.rooms.find((r) => r.id === zone!.id);
  const co2 = q ? co2Of(layout, co2Readings(layout, run), q.id) : null;
  const edit = canEditOccupancy(run);
  return (
    <aside className="inspector roomcard" data-ui="1" data-testid="room-card" data-room={id} aria-label={L(lang, 'Huoneen tiedot', 'Room information')}>
      <div className="insp-head">
        <div className="insp-title"><b data-testid="room-name">{(reading?.name ?? room.name)[lang]}</b></div>
        <button className="icon" onClick={onClose} aria-label={tr(lang, 'close')} title={tr(lang, 'close')}>×</button>
      </div>
      {q && <div className="occbox" data-testid="room-occupancy">
        <div className="occrow"><span>{L(lang, 'Henkilömäärä', 'People')}</span><Stepper zone={q.id} name={q.name[lang]} n={q.occupants} cells={zone!.cells.length} on={onOcc!} lang={lang} disabled={!edit} /></div>
        <dl className="airread">
          <dt>{L(lang, 'Henkilötiheys', 'Density')}</dt><dd data-testid="room-density">{fmtOpt(q.area > 0 ? q.occupants / q.area : 0, lang, 2)} {L(lang, 'hlö/m²', 'persons/m²')}</dd>
          <dt>{L(lang, 'Pinta-ala / hlö', 'Area per person')}</dt><dd data-testid="room-area-per">{q.areaPer === null ? '–' : `${fmtOpt(q.areaPer, lang)} m²`}</dd>
          <dt>{L(lang, 'Ilmatilavuus / hlö', 'Air volume per person')}</dt><dd data-testid="room-volume-per">{q.volumePer === null ? '–' : `${fmtOpt(q.volumePer, lang)} m³`}</dd>
          {co2 !== null && <><dt>{L(lang, layout.net ? 'CO₂-pitoisuus' : 'CO₂ (koko suoja)', layout.net ? 'CO₂' : 'CO₂ (whole shelter)')}</dt><dd data-testid="room-co2">{fmtPpm(co2, lang)} ppm</dd></>}
        </dl>
        {edit && <MoveForm rooms={occ!.rooms} run={run} from={q.id} on={onOcc!} lang={lang} />}
      </div>}
      <dl className="airread">
        <dt>{L(lang, 'Pinta-ala', 'Area')}</dt><dd data-testid="room-area">{m(dims.area, 'm²')}</dd>
        <dt>{L(lang, 'Huonekorkeus', 'Ceiling height')}</dt><dd data-testid="room-h">{m(dims.height, 'm', 2)}</dd>
        <dt>{L(lang, 'Tilavuus', 'Volume')}</dt><dd data-testid="room-volume">{m(dims.volume, 'm³')}</dd>
        {reading ? <>
          <dt>{L(lang, 'Paine ulkoilmaan nähden', 'Relative pressure')}</dt><dd data-testid="room-pa">{signedPa(reading.pressurePa, lang)}</dd>
          <dt>{L(lang, 'Ilmaa sisään', 'Air in')}</dt><dd data-testid="room-in">{fmtNum(reading.inflowLps, lang, 0)} l/s</dd>
          <dt>{L(lang, 'Ilmaa ulos', 'Air out')}</dt><dd data-testid="room-out">{fmtNum(reading.outflowLps, lang, 0)} l/s</dd>
        </> : hasSim(layout) && run.air ? <><dt>{L(lang, 'Suojan paine', 'Shelter pressure')}</dt><dd data-testid="room-pa">{signedPa(referencePa(layout, run.air), lang)}</dd></> : null}
      </dl>
      {reading && !reading.calibrated && <p className="insp-note">{L(lang, 'Pohjaa ei ole kalibroitu: mitat ovat oletusarvoja.', 'The plan is not calibrated: the dimensions are defaults.')}</p>}
      {!reading && <p className="insp-note" data-testid="room-fallback">{L(lang, 'Tällä pohjalla ei lasketa huonekohtaisia arvoja.', 'This layout has no per-room readings.')}</p>}
    </aside>
  );
}
