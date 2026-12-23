import type { Control, Lang, Layout, Run } from '../engine/types';
import { actionLabel } from '../engine/drive';
import { CONTROL_KINDS, FAMILIES, connOf, isInertKind, isReadonlyKind, isWallDevKind } from '../engine/kinds';
import { OUT, observeWall, passOf } from '../engine/wallconn';
import type { WallFlow } from '../engine/wallconn';
import { stateLabel } from '../engine/engine';
import { ControlSymbol } from '../render/symbols';
import { previewBox } from './Catalogue';
import { tr } from '../i18n';
import { analyse } from '../engine/network';
import { powerAvailable } from '../engine/physics';
import { PA_PER_UNIT, localAir } from '../engine/atmosphere';
import { AirReading } from './AirReading';
import { DIRECTION_LABEL, PHASE_LABEL, deviceState, isClosable, isDevice, manualClosed, paramsOf } from '../engine/devices';
import { reasonText } from './status';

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
            <ControlSymbol kind={c.kind} si={si} n={c.states.length} len={c.len ?? k.w} lang={lang} stateLabel={stateLabel(c, cur)[lang]} names={c.states.map((s) => s.label[lang])} wall={isWallDevKind(c.kind) && connOf(c) === 'wall' ? { pass: passOf(layout, c) } : undefined} sid={cur} drive={c.drive} steps={c.steps} />
          </g>
        </svg>
        <div className="insp-title">
          <b>{c.name[lang]}</b>
          <span className="insp-meta"><span className="rid">{c.id}</span> · {FAMILIES[k.family].name[lang]}</span>
          <span className="insp-state">{ro ? tr(lang, 'readingOf') : tr(lang, 'now')}: <b data-testid="insp-state">{stateLabel(c, cur)[lang]}</b></span>
        </div>
        <button className="icon" onClick={onClose} aria-label={tr(lang, 'closeInspector')} title={tr(lang, 'closeInspector')}>×</button>
      </div>
      {layout.net && isWallDevKind(c.kind) && connOf(c) === 'wall' ? <WallStatus layout={layout} run={run} c={c} lang={lang} /> : layout.net && <Status layout={layout} run={run} c={c} lang={lang} />}
      {!ro && !inert && <AirReading layout={layout} run={run} c={c} lang={lang} />}
      {c.note && <p className="insp-note">{c.note[lang]}</p>}
      {inert && <div className="insp-states"><button data-testid="open-card" onClick={() => onCabinet?.(c.id)}>{tr(lang, 'openCard')}</button></div>}
      {!ro && !inert && (
        <div className="insp-states" role="group" aria-label={tr(lang, 'setState')}>
          {c.states.map((s) => (
            <button key={s.id} data-sid={s.id} className={s.id === cur ? 'on' : ''} aria-pressed={s.id === cur} onClick={() => onSet(c.id, s.id)}>{(actionLabel(c, s.id, cur) ?? s.label)[lang]}</button>
          ))}
        </div>
      )}
      {ro && <p className="insp-note">{lang === 'fi' ? 'Lukema muuttuu muiden kohteiden tilan mukaan. Sitä ei voi asettaa.' : 'The reading follows the state of other objects. It cannot be set.'}</p>}
    </aside>
  );
}

const L = (lang: Lang, fi: string, en: string) => (lang === 'fi' ? fi : en);

/** Electrical availability, switch position and effective connected operation, kept apart on purpose. */
function Status({ layout, run, c, lang }: { layout: Layout; run: Run; c: Control; lang: Lang }) {
  const powered = powerAvailable(layout, run);
  const an = analyse(layout, run.states, powered);
  const d = an.drivers[c.id];
  const reason = an.reason[c.id];
  if (isDevice(c.kind)) {
    const ds = deviceState(c, localAir(layout, run, c.id).p, run.simMs, run.reverseAt, manualClosed(c, run.states));
    const p = paramsOf(c);
    return (
      <div className="insp-status" data-testid="insp-device">
        <div><span>{L(lang, 'Tila', 'Phase')}</span> <b data-testid="insp-phase">{PHASE_LABEL[ds.phase][lang]}</b></div>
        <div><span>{L(lang, 'Suunta', 'Direction')}</span> <b>{DIRECTION_LABEL[ds.direction][lang]}</b></div>
        {isClosable(c) && <div><span>{L(lang, 'Käsiasetus', 'Manual setting')}</span> <b data-testid="insp-manual">{run.states[c.id] === 'closed' ? L(lang, 'Suljettu', 'Closed') : L(lang, 'Automaattinen', 'Automatic')}</b></div>}
        {isClosable(c) && <div><span>{L(lang, 'Automaattinen asento', 'Automatic position')}</span> <b data-testid="insp-autopos">{Math.round((ds.autoFraction ?? ds.fraction) * 100)} %</b></div>}
        <div><span>{L(lang, 'Todellinen aukko', 'Effective passage')}</span> <b data-testid="insp-passage">{Math.round(ds.fraction * 100)} %</b> <small>({L(lang, 'peli, ei mitattu arvo', 'game value, not a measurement')})</small></div>
        {ds.phase === 'closing' && <progress max={1} value={ds.progress} aria-label={L(lang, 'Sulkeutumisen eteneminen', 'Closing progress')} />}
        <small>{L(lang, 'Kynnys', 'Threshold')} {Math.round(p.threshold * PA_PER_UNIT)} Pa · {L(lang, 'viive', 'delay')} {p.delay} s ({L(lang, 'peliarvoja', 'game values')})</small>
      </div>
    );
  }
  if (!d) return reason && reason !== 'ok' ? <p className="insp-note" data-testid="insp-reason">{reasonText(reason, lang)}</p> : null;
  return (
    <div className="insp-status" data-testid="insp-status">
      <div><span>{L(lang, 'Sähkö', 'Power')}</span> <b data-testid="st-power">{d.power ? L(lang, 'saatavilla', 'available') : L(lang, 'ei saatavilla', 'unavailable')}</b></div>
      <div><span>{L(lang, 'Kytkin', 'Switch')}</span> <b data-testid="st-switch">{d.switchOn ? L(lang, 'päällä', 'on') : L(lang, 'pois', 'off')}</b></div>
      <div><span>{L(lang, 'Käyttö verkossa', 'Connected operation')}</span> <b data-testid="st-eff">{d.effective ? L(lang, 'toimii', 'operating') : L(lang, 'ei vaikutusta', 'no effect')}</b></div>
      {!d.effective && <p className="insp-note" data-testid="insp-reason">{reasonText(d.reason, lang)}</p>}
    </div>
  );
}

const FLOW_TEXT: Record<WallFlow, [string, string]> = {
  out: ['Ulospäin', 'Outward'], in: ['Sisäänpäin', 'Inward'], none: ['Ei virtausta', 'No flow'],
  blocked: ['Estetty: suunta ei ole sallittu', 'Blocked: the direction is not allowed'],
  internal: ['Sisäinen yhteys huoneiden välillä', 'Internal connection between rooms'],
  unresolved: ['Seinä tai puolet ratkaisematta', 'Wall or sides unresolved'],
};
/** Setting, automatic position and observed flow of a standalone wall device, kept apart. */
function WallStatus({ layout, run, c, lang }: { layout: Layout; run: Run; c: Control; lang: Lang }) {
  const o = observeWall(layout, c, { ...run, local: localAir(layout, run, c.id) });
  const nm = (id: string | null) => (id === null ? '?' : id === OUT ? L(lang, 'Ulkopuoli', 'Outside') : layout.rooms.find((r) => r.id === id)?.name[lang] ?? id);
  return (
    <div className="insp-status" data-testid="insp-wall">
      <div><span>{L(lang, 'Yhdistää', 'Joins')}</span> <b data-testid="wall-joins">{nm(o.info.sides.front)} ⇄ {nm(o.info.sides.back)}</b></div>
      {o.setting !== null && <div><span>{L(lang, 'Asetus', 'Setting')}</span> <b data-testid="wall-setting">{stateLabel(c, o.setting)[lang]}</b></div>}
      {o.auto && <div><span>{L(lang, 'Automaattinen asento', 'Automatic position')}</span> <b data-testid="wall-auto">{o.auto.manual ? `${Math.round((o.auto.autoFraction ?? 0) * 100)} %` : PHASE_LABEL[o.auto.phase][lang]}</b> <small>({o.auto.manual ? '' : `${Math.round(o.fraction * 100)} %, `}{L(lang, 'peliarvo', 'game value')})</small></div>}
      <div><span>{L(lang, 'Todellinen aukko', 'Effective passage')}</span> <b data-testid="wall-passage">{Math.round(o.fraction * 100)} %</b> <small>({L(lang, 'peliarvo', 'game value')})</small></div>
      {c.kind === 'transfer' || c.kind === 'transferdamper'
        ? <div><span>{L(lang, 'Ilmanvaihto huoneiden välillä', 'Exchange between rooms')}</span> <b data-testid="wall-transfer">{o.fraction > 0 ? L(lang, 'Avoin yhteys', 'Open connection') : L(lang, 'Suljettu', 'Closed')}</b> <small>({L(lang, 'näkyy Ilmavirtaus- ja Merkkiaine-tasoilla', 'shown in the Airflow and Marker layers')})</small></div>
        : <div><span>{L(lang, 'Havaittu virtaus', 'Observed flow')}</span> <b data-testid="wall-flow-obs">{FLOW_TEXT[o.flow][lang === 'fi' ? 0 : 1]}</b></div>}
    </div>
  );
}
