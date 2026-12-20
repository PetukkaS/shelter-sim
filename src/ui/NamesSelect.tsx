import type { Lang } from '../engine/types';
import { NAMES_LABEL, NAMES_MODES } from '../engine/names';
import type { NamesMode } from '../engine/names';

/** Nimet: how much of an object's name is drawn in the scene. Separate from the drawing-layer selector. */
export function NamesSelect({ lang, value, onChange, locked }: { lang: Lang; value: NamesMode; onChange: (v: NamesMode) => void; locked?: boolean }) {
  return (
    <label className="namesel" data-ui="1" data-guide="names">
      <span>{lang === 'fi' ? 'Nimet' : 'Names'}</span>
      <select data-testid="names-select" value={value} disabled={locked} onChange={(e) => onChange(e.target.value as NamesMode)} aria-label={lang === 'fi' ? 'Nimet' : 'Names'}>
        {NAMES_MODES.map((m) => <option key={m} value={m}>{NAMES_LABEL[m][lang]}</option>)}
      </select>
    </label>
  );
}
