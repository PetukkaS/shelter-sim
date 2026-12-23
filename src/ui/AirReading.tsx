import { useMemo } from 'react';
import type { Control, Lang, Layout, Run } from '../engine/types';
import { deviceReadings } from '../engine/atmosphere';
import { zoneGraph } from '../engine/zones';
import { stateLabel } from '../engine/engine';
import { isDriverKind } from '../engine/network';
import { fmtNum } from '../engine/plan';
import { reasonText } from './status';

const L = (lang: Lang, fi: string, en: string) => (lang === 'fi' ? fi : en);
/** Below this an object passes no air worth showing, l/s. */
export const MIN_LPS = 1;

/** Name of an air node: a room, a duct run or the outside. */
export function nodeName(layout: Layout, id: string, lang: Lang): string {
  if (id === 'out') return L(lang, 'ulkoilma', 'outside');
  if (id.startsWith('duct:')) return L(lang, 'kanava', 'duct');
  return zoneGraph(layout).zones.find((z) => z.id === id)?.name[lang] ?? L(lang, 'suoja', 'shelter');
}

/** Selected setting, actual position, automatic behaviour, airflow and the reason for no effect, kept apart. */
export function AirReading({ layout, run, c, lang }: { layout: Layout; run: Run; c: Control; lang: Lang }) {
  const r = useMemo(() => deviceReadings(layout, run)[c.id], [layout, run, c.id]);
  if (!r) return null;
  const fan = isDriverKind(c.kind);
  const pct = Math.round(r.opening * 100);
  const flow = Math.abs(r.lps);
  const [from, to] = r.lps >= 0 ? [r.from, r.to] : [r.to, r.from];
  const actual = fan ? (pct > 0 ? L(lang, `käy, ${pct} % teho`, `running, ${pct} % power`) : L(lang, 'ei käy', 'not running'))
    : pct <= 0 ? L(lang, 'kiinni (0 %)', 'closed (0 %)') : L(lang, `auki ${pct} %`, `open ${pct} %`);
  const idle = flow < MIN_LPS;
  return (
    <details className="airbox" data-testid="air-reading" open={typeof window === 'undefined' || window.innerWidth >= 700}>
    <summary>{L(lang, 'Ilmavirta ja asento', 'Airflow and position')}: {fmtNum(flow, lang, flow < 10 ? 1 : 0)} l/s</summary>
    <dl className="airread">
      <dt>{L(lang, 'Valittu asetus', 'Selected setting')}</dt><dd data-testid="ar-setting">{stateLabel(c, r.setting)[lang]}</dd>
      <dt>{L(lang, 'Todellinen asento', 'Actual position')}</dt><dd data-testid="ar-actual">{actual}</dd>
      <dt>{L(lang, 'Automatiikka', 'Automatic')}</dt><dd data-testid="ar-auto">{r.automatic === null ? L(lang, 'ei, vain käsiasetus', 'none, manual only') : L(lang, `ohjaisi ${Math.round(r.automatic * 100)} % auki`, `would hold ${Math.round(r.automatic * 100)} % open`)}</dd>
      <dt>{L(lang, 'Ilmavirta', 'Airflow')}</dt><dd data-testid="ar-flow">{idle ? '0 l/s' : <>{fmtNum(flow, lang, flow < 10 ? 1 : 0)} l/s <small>{nodeName(layout, from, lang)} → {nodeName(layout, to, lang)}</small></>}</dd>
      {idle && <><dt>{L(lang, 'Miksi ei virtausta', 'Why no flow')}</dt><dd data-testid="ar-reason">{r.reason === 'ok' ? L(lang, 'Ei paine-eroa laitteen yli.', 'No pressure difference across it.') : reasonText(r.reason, lang)}</dd></>}
    </dl>
    </details>
  );
}
