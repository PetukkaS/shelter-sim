import { useMemo } from 'react';
import type { Lang, Layout, Run } from '../engine/types';
import { referencePa, roomReadings } from '../engine/atmosphere';
import { fmtNum, roomDims } from '../engine/plan';
import { zoneGraph } from '../engine/zones';
import { hasSim } from '../engine/physics';
import { tr } from '../i18n';

const L = (lang: Lang, fi: string, en: string) => (lang === 'fi' ? fi : en);

export const signedPa = (pa: number, lang: Lang): string => { const v = Math.round(pa) || 0; return `${v > 0 ? '+' : ''}${fmtNum(v, lang, 0)} Pa`; };

/** Calculated values of one room. Layouts without per-room readings show the plan's dimensions and the shared pressure. */
export function RoomCard({ layout, run, lang, id, onClose }: { layout: Layout; run: Run; lang: Lang; id: string; onClose: () => void }) {
  const zone = useMemo(() => { const g = zoneGraph(layout); return g.zones.find((z) => z.id === g.zoneOf[id]); }, [layout, id]);
  const room = layout.rooms.find((r) => r.id === id);
  const reading = useMemo(() => roomReadings(layout, run).find((r) => r.id === zone?.id), [layout, run, zone]);
  if (!room) return null;
  const dims = reading ?? (() => { const d = roomDims(layout, room); return { area: d.area, height: d.height, volume: d.volume }; })();
  const m = (v: number | null, unit: string, dp = 1) => (v === null ? '–' : `${fmtNum(v, lang, dp)} ${unit}`);
  return (
    <aside className="inspector roomcard" data-ui="1" data-testid="room-card" data-room={id} aria-label={L(lang, 'Huoneen tiedot', 'Room information')}>
      <div className="insp-head">
        <div className="insp-title"><b data-testid="room-name">{(reading?.name ?? room.name)[lang]}</b></div>
        <button className="icon" onClick={onClose} aria-label={tr(lang, 'close')} title={tr(lang, 'close')}>×</button>
      </div>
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
