import type { Lang } from '../engine/types';
import type { ViewPref } from '../storage';
import { tr } from '../i18n';

const VIEWS: { v: ViewPref; k: 'viewKuva' | 'viewTunnukset' | 'viewPiirustus' }[] = [
  { v: 'kuva', k: 'viewKuva' }, { v: 'tunnukset', k: 'viewTunnukset' }, { v: 'piirustus', k: 'viewPiirustus' },
];

/** Kuva / Tunnukset / Piirustus switch. The same network is drawn in every view. */
export function ViewToggle({ lang, view, onChange }: { lang: Lang; view: ViewPref; onChange: (v: ViewPref) => void }) {
  return (
    <div className="viewtoggle" data-ui="1" data-guide="view" role="group" aria-label={lang === 'fi' ? 'Esitystapa' : 'View'}>
      {VIEWS.map(({ v, k }) => (
        <button key={v} className={view === v ? 'on' : ''} aria-pressed={view === v} data-view={v} onClick={() => onChange(v)}>{tr(lang, k)}</button>
      ))}
    </div>
  );
}
