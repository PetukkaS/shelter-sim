import type { Control, Lang, Layout, Run } from '../engine/types';
import { CONTROL_KINDS, FAMILIES, isInertKind, isReadonlyKind } from '../engine/kinds';
import { stateLabel } from '../engine/engine';
import { ControlSymbol } from '../render/symbols';
import { previewBox } from './Catalogue';
import { tr } from '../i18n';

interface Props {
  layout: Layout; lang: Lang; run: Run; id: string; onClose: () => void; onSet: (cid: string, sid: string) => void; onCabinet?: (id: string) => void;
}

/** Details of one object. State buttons give a deliberate way to change it, which also serves touch input. */
export function Inspector({ layout, lang, run, id, onClose, onSet, onCabinet }: Props) {
  const c: Control | undefined = layout.controls.find((x) => x.id === id);
  if (!c) return null;
  const k = CONTROL_KINDS[c.kind];
  const inert = isInertKind(c.kind);
  const ro = isReadonlyKind(c.kind);
  const cur = run.states[c.id];
  const pb = previewBox(c.kind);
  const si = Math.max(0, c.states.findIndex((s) => s.id === cur));
  return (
    <aside className="inspector" data-ui="1" data-testid="inspector" aria-label={tr(lang, 'inspect')}>
      <div className="insp-head">
        <svg viewBox={`${pb.x} ${pb.y} ${pb.w} ${pb.h}`} className="insp-art" aria-hidden="true">
          <g transform={c.flip ? 'scale(-1 1)' : undefined}>
            <ControlSymbol kind={c.kind} si={si} n={c.states.length} len={c.len ?? k.w} lang={lang} stateLabel={stateLabel(c, cur)[lang]} names={c.states.map((s) => s.label[lang])} />
          </g>
        </svg>
        <div className="insp-title">
          <b>{c.name[lang]}</b>
          <span className="insp-meta"><span className="rid">{c.id}</span> · {FAMILIES[k.family].name[lang]}{ro && <> · <i>{tr(lang, 'readOnly')}</i></>}</span>
          <span className="insp-state">{ro ? tr(lang, 'readingOf') : tr(lang, 'now')}: <b data-testid="insp-state">{stateLabel(c, cur)[lang]}</b></span>
        </div>
        <button className="icon" onClick={onClose} aria-label={tr(lang, 'closeInspector')} title={tr(lang, 'closeInspector')}>×</button>
      </div>
      {c.note && <p className="insp-note">{c.note[lang]}</p>}
      {inert && <div className="insp-states"><button data-testid="open-card" onClick={() => onCabinet?.(c.id)}>{tr(lang, 'openCard')}</button></div>}
      {!ro && !inert && (
        <div className="insp-states" role="group" aria-label={tr(lang, 'setState')}>
          {c.states.map((s) => (
            <button key={s.id} data-sid={s.id} className={s.id === cur ? 'on' : ''} aria-pressed={s.id === cur} onClick={() => onSet(c.id, s.id)}>{s.label[lang]}</button>
          ))}
        </div>
      )}
      {ro && <p className="insp-note">{lang === 'fi' ? 'Lukema muuttuu muiden kohteiden tilan mukaan. Sitä ei voi asettaa.' : 'The reading follows the state of other objects. It cannot be set.'}</p>}
    </aside>
  );
}
