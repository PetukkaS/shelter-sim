import type { ControlKind, Lang } from '../engine/types';
import { CONTROL_KINDS, FAMILIES } from '../engine/kinds';
import { ControlSymbol } from '../render/symbols';
import { Defs } from '../render/Defs';
import { lt } from '../i18n';

export function previewBox(kind: ControlKind) {
  const k = CONTROL_KINDS[kind];
  if (k.swing) return { x: -42, y: -68, w: 84, h: 82 };
  const w = Math.min(k.w, 120) + 26, h = Math.min(Math.max(k.h, 30), 64) + 40;
  return { x: -w / 2, y: -h / 2 + 3, w, h };
}

export function KindPreview({ kind, si, lang, view = 'kuva', size = 1 }: { kind: ControlKind; si: number; lang: Lang; view?: 'kuva' | 'piirustus'; size?: number }) {
  const k = CONTROL_KINDS[kind]; const b = previewBox(kind);
  return (
    <svg viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`} width={Math.round(b.w * 1.15 * size)} height={Math.round(b.h * 1.15 * size)} role="img" aria-label={`${k.name[lang]}: ${k.states[si]?.label[lang] ?? ''}`}>
      <ControlSymbol kind={kind} view={view} si={si} n={k.states.length} len={Math.min(k.w, 100)} lang={lang} stateLabel={k.states[si]?.label[lang] ?? ''} names={k.states.map((s) => s.label[lang])} wall={k.walldev ? { pass: 'f2b' } : undefined} />
    </svg>
  );
}

interface Props { lang: Lang; onPick?: (kind: ControlKind) => void; onClose?: () => void; standalone?: boolean }

/** Every equipment family, each state drawn in the illustration and as a drawing symbol. */
export function Catalogue({ lang, onPick, onClose, standalone }: Props) {
  const fam = Object.entries(FAMILIES).sort((a, b) => a[1].order - b[1].order);
  const L = (fi: string, en: string) => (lang === 'fi' ? fi : en);
  return (
    <div className={`catalogue ${standalone ? 'standalone' : ''}`} data-testid="catalogue">
      <svg width={0} height={0} aria-hidden="true" style={{ position: 'absolute' }}><Defs /></svg>
      <header className="cat-head">
        <h2>{L('Laitekatalogi', 'Equipment catalogue')}</h2>
        <p>{L('Kuvitteellisia malleja. Jokainen asento näkyy sekä kuvana että piirustussymbolina. Mittarit ja paneelit ovat vain lukemia.', 'Fictional models. Every state is shown as an illustration and as a drawing symbol. Gauges and panels are readings only.')}</p>
        {onClose && <button className="t" onClick={onClose}>{L('Sulje', 'Close')}</button>}
      </header>
      {fam.map(([id, f]) => {
        const kinds = (Object.keys(CONTROL_KINDS) as ControlKind[]).filter((k) => CONTROL_KINDS[k].family === id);
        if (!kinds.length) return null;
        return (
          <section key={id} className="cat-fam">
            <h3>{lt(lang, f.name)}</h3>
            <div className="cat-grid">
              {kinds.map((kind) => {
                const sp = CONTROL_KINDS[kind];
                return (
                  <article key={kind} className="cat-card" data-kind={kind}>
                    <div className="cat-title">
                      <b>{lt(lang, sp.name)}</b> <code>{sp.code}</code>
                      {sp.readonly && <em className="tagro">{L('vain lukema', 'read only')}</em>}
                    </div>
                    <p className="cat-desc">{lt(lang, sp.desc)}</p>
                    <div className="cat-states">
                      {sp.states.map((s, i) => (
                        <figure key={s.id}>
                          <KindPreview kind={kind} si={i} lang={lang} />
                          <KindPreview kind={kind} si={i} lang={lang} view="piirustus" size={0.7} />
                          <figcaption>{lt(lang, s.label)}</figcaption>
                        </figure>
                      ))}
                    </div>
                    {onPick && <button className="t primary" onClick={() => onPick(kind)}>{L('Aseta piirrokseen', 'Place on drawing')}</button>}
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
