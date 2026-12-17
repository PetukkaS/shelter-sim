import { useMemo } from 'react';
import type { ControlKind, Lang, Layout } from '../engine/types';
import { CONTROL_KINDS } from '../engine/kinds';
import { KindPreview } from './Catalogue';
import { tr } from '../i18n';

/** Selite: one line symbol per kind of object present in the layout. */
export function Legend({ layout, lang, onClose }: { layout: Layout; lang: Lang; onClose: () => void }) {
  const kinds = useMemo(() => [...new Set(layout.controls.map((c) => c.kind))] as ControlKind[], [layout]);
  return (
    <aside className="legend-card" data-ui="1" data-testid="legend" aria-label={tr(lang, 'legend')}>
      <div className="insp-head"><b>{tr(lang, 'legend')}</b><button className="icon" onClick={onClose} aria-label={tr(lang, 'closeInspector')}>×</button></div>
      <ul>
        {kinds.map((k) => (
          <li key={k}><KindPreview kind={k} si={0} lang={lang} view="piirustus" size={0.5} /><span><b>{CONTROL_KINDS[k].code}</b> {CONTROL_KINDS[k].name[lang]}</span></li>
        ))}
      </ul>
      <p className="legend-note">{lang === 'fi' ? 'Kuvitteelliset symbolit. Eivät noudata piirustusstandardia.' : 'Fictional symbols. They do not follow a drawing standard.'}</p>
    </aside>
  );
}
