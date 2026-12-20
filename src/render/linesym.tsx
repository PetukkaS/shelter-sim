// Piirustus view: original, consistent monochrome line symbols. App-specific, not an engineering standard.
// Conventions (see the legend): heavy outline = equipment, dashed = not in service or withdrawn, solid fill = active/closed.
import type { ReactElement } from 'react';
import type { ControlKind, DecorKind } from '../engine/types';
import { INK } from './palette';
import type { SymProps } from './art';
import { WallMark } from './netequip';
import { bladeAngle } from '../engine/drive';

const W = '#FFFEFA';
const k = { stroke: INK, strokeWidth: 1.5, fill: 'none', strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
const f = { stroke: INK, strokeWidth: 0.9, fill: 'none', strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
const rad = (d: number) => (d * Math.PI) / 180;

const Lamp = ({ si }: SymProps) => <g><circle {...k} r={11} fill={si ? INK : W} /><path d="M-7.8 -7.8L7.8 7.8M7.8 -7.8L-7.8 7.8" {...k} stroke={si ? W : INK} /></g>;
const Small = ({ si }: SymProps) => <g><circle {...k} r={7} fill={si ? INK : W} /><path d="M-5 -5L5 5M5 -5L-5 5" {...f} stroke={si ? W : INK} /></g>;
const Switch = ({ si }: SymProps) => <g><circle {...k} cx={-5} r={2.4} fill={W} /><path d={si ? 'M-3 -1L6 -9' : 'M-3 0H8'} {...k} /><circle cx={8} cy={si ? -9 : 0} r={0.01} /></g>;
const Divider = ({ si, len = 120 }: SymProps) => {
  const half = len / 2, span = si ? len : 24, n = Math.max(4, Math.round(len / 18));
  const d = Array.from({ length: n + 1 }, (_, i) => `${i ? 'L' : 'M'}${(-half + (i * span) / n).toFixed(1)} ${i % 2 ? -4 : 4}`).join('');
  return <g><path d={d} {...k} /><path d={`M${-half} -10H${half}`} {...f} strokeDasharray="4 3" /></g>;
};
const Sign = ({ si }: SymProps) => <g><rect {...k} x={-20} y={-11} width={40} height={22} fill={W} /><path d="M-20 -11L20 11" {...f} />{[0, 1, 2].map((i) => <circle key={i} cx={-12 + i * 12} cy={-5} r={1.8} fill={i === si ? INK : W} stroke={INK} strokeWidth={0.7} />)}</g>;
const Selector = ({ si, n }: SymProps) => { const a = rad(-120 + (n > 1 ? (240 * si) / (n - 1) : 120) - 90); return <g><circle {...k} r={14} fill={W} /><path d={`M0 0L${Math.cos(a) * 12} ${Math.sin(a) * 12}`} {...k} strokeWidth={2.2} /><circle r={2.2} fill={INK} /></g>; };
const Cupboard = ({ si }: SymProps) => <g><rect {...k} x={-20} y={-9} width={40} height={18} fill={W} strokeDasharray={si ? '4 2' : undefined} /><path d="M-20 -9L20 9M20 -9L-20 9" {...f} />{si === 1 && <path d="M-20 9L-28 17M20 9L28 17" {...f} />}</g>;
const Bin = ({ si }: SymProps) => <g><rect {...k} x={-15} y={-10} width={30} height={20} fill={si ? W : INK} opacity={1} /><rect x={-12} y={-7} width={24} height={14} fill={W} stroke={INK} strokeWidth={0.8} />{si === 1 && <path d="M-15 -10L-10 -18H18L15 -10" {...f} />}</g>;
const Chairs = ({ si }: SymProps) => <g>{(si ? [-27, -9, 9, 27] : [-4, -2, 0, 2]).map((x, i) => <rect key={i} {...k} strokeWidth={1.1} x={x - 5} y={-5 + (si ? 0 : -i * 1.8)} width={10} height={10} fill={W} />)}</g>;
const Hatch = ({ si }: SymProps) => <g><rect {...k} x={-16} y={-16} width={32} height={32} fill={W} />{si ? <rect {...f} x={-10} y={-10} width={20} height={20} strokeDasharray="3 2" /> : <path d="M-16 -16L16 16M16 -16L-16 16" {...k} strokeWidth={1.1} />}</g>;
const Door = ({ si }: SymProps) => <g><rect {...k} x={-33} y={-3} width={6} height={6} fill={INK} /><rect {...k} x={27} y={-3} width={6} height={6} fill={INK} />{si ? <g><path d="M-30 0V-60" {...k} strokeWidth={3} /><path d="M30 0A60 60 0 0 0 -30 -60" {...f} strokeDasharray="3 3" /></g> : <g><path d="M-30 0H30" {...k} strokeWidth={3} /><path d="M30 0A60 60 0 0 0 -30 -60" {...f} strokeDasharray="1 4" opacity={0.55} /></g>}</g>;
const Vent = ({ si }: SymProps) => <g><circle {...k} r={13} fill={W} /><g>{[0, 1, 2, 3, 4].map((i) => <path key={i} transform={`rotate(${i * 72 + (si ? 20 : 0)})`} d="M0 0C2 -4 7 -8 10 -4C8 -2 4 -1 0 0Z" {...f} fill={si ? INK : W} />)}</g></g>;
const Boards = ({ si, len = 200 }: SymProps) => <g><rect {...k} x={-len / 2} y={-5} width={si ? len : 44} height={10} fill={W} /><path d={`M${-len / 2} 0H${-len / 2 + (si ? len : 44)}`} {...f} strokeDasharray="6 3" /></g>;

/* ---- catalogue ---- */
const PDoor = ({ si }: SymProps) => (
  <g>
    <rect {...k} x={-37} y={-6} width={8} height={12} fill={INK} /><rect {...k} x={29} y={-6} width={8} height={12} fill={INK} />
    {si ? <g><path d="M-30 0V-60" {...k} strokeWidth={4} /><path d="M30 0A60 60 0 0 0 -30 -60" {...f} strokeDasharray="3 3" /></g>
      : <g><rect {...k} x={-30} y={-3.5} width={60} height={7} fill={W} /><path d="M-26 0H26" {...f} /></g>}
    <path d="M-30 0m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0" fill={INK} />
  </g>
);
const PHatch = ({ si }: SymProps) => (
  <g>
    <rect {...k} x={-21} y={-21} width={42} height={42} fill={W} /><rect {...f} x={-17} y={-17} width={34} height={34} />
    {si ? <g><path d="M-17 -17L17 17M17 -17L-17 17" {...f} strokeDasharray="3 2" /><path d="M-21 -21L-18 -34H18L21 -21" {...f} /></g>
      : <path d="M-17 -17L17 17M17 -17L-17 17" {...k} />}
    <circle r={4} {...k} fill={si ? W : INK} />
  </g>
);
const FanUnit = ({ si, sid, drive }: SymProps) => (
  <g>
    <rect {...k} x={-34} y={-20} width={68} height={40} rx={4} fill={W} />
    <circle {...k} cx={-12} r={14} fill={W} />
    <g transform="translate(-12 0)">{[0, 1, 2, 3].map((i) => <path key={i} transform={`rotate(${i * 90 + si * 18})`} d="M0 0C1 -5 7 -10 11 -6C8 -3 4 -1 0 0Z" {...f} fill={si ? INK : W} />)}</g>
    <rect {...k} x={8} y={-10} width={22} height={20} fill={W} /><path d="M8 0H3" {...k} />
    {drive?.manual && <g><circle cx={-1} cy={27} r={3} {...k} fill={sid === 'crank' ? INK : W} /><path d="M-1 27H9" {...k} /></g>}
    {si > 0 && <path d="M-34 -6q-5 -3 -9 0M-34 6q-5 3 -9 0" {...f} />}{si > 1 && <path d="M-34 0q-6 0 -10 0" {...f} />}
  </g>
);
const Filter = ({ si }: SymProps) => (
  <g>
    <rect {...k} x={-14} y={-24} width={28} height={48} rx={6} fill={W} strokeDasharray={si ? undefined : '5 3'} />
    {[-16, -8, 0, 8, 16].map((y) => <path key={y} d={`M-12 ${y}L12 ${y + 6}`} {...f} opacity={si ? 1 : 0.5} />)}
    <path d="M-14 -9H-26M14 10H26" {...k} />
    {si ? <path d="M-24 -12L-20 -9L-24 -6M22 7L26 10L22 13" {...f} /> : <path d="M-27 -13V-5M27 6V14" {...k} strokeWidth={2.6} />}
  </g>
);
const Valve = ({ si }: SymProps) => (
  <g>
    <path d="M-23 0H23" {...k} />
    <path d="M-10 -9L10 9V-9L-10 9Z" {...k} fill={si ? W : INK} />
    <path d="M0 0V-12" {...k} /><path d="M-6 -12H6" {...k} strokeWidth={2.4} />
    {si ? <path d="M-19 -4L-16 0L-19 4M16 -4L19 0L16 4" {...f} /> : null}
  </g>
);
const Damper = ({ si, sid, steps }: SymProps) => {
  const a = steps === 5 || (sid && ['quarter', 'threeq'].includes(sid)) ? 90 - bladeAngle(sid) : [90, 45, 0][Math.min(si, 2)] ?? 0;
  return (
    <g>
      <rect {...k} x={-25} y={-12} width={50} height={24} fill={W} />
      <g transform={`rotate(${a})`}><path d="M-12 0H12" {...k} strokeWidth={3} /></g>
      <circle r={2.2} fill={INK} />
      <path d={`M0 12V20`} {...f} transform={`rotate(${[-52, 0, 52][Math.min(si, 2)] ?? 0} 0 12)`} strokeWidth={1.6} />
      <path d="M-12 18A14 14 0 0 0 12 18" {...f} />
    </g>
  );
};
const Gauge = ({ si, n }: SymProps) => {
  const a = -210 + (n > 1 ? (240 * si) / (n - 1) : 120);
  return (
    <g>
      <circle {...k} r={17} fill={W} />
      {Array.from({ length: n }, (_, i) => rad(-210 + (n > 1 ? (240 * i) / (n - 1) : 120))).map((t, i) => <path key={i} d={`M${Math.cos(t) * 11} ${Math.sin(t) * 11}L${Math.cos(t) * 15} ${Math.sin(t) * 15}`} {...k} strokeWidth={1.2} />)}
      <g transform={`rotate(${a})`}><path d="M-3 0H12" {...k} strokeWidth={2} /></g>
      <circle r={2.4} fill={INK} />
    </g>
  );
};
const Panel = ({ si, n }: SymProps) => {
  const lamps = Math.max(1, n - 1), gap = 84 / lamps;
  return <g><rect {...k} x={-48} y={-18} width={96} height={36} fill={W} />{Array.from({ length: lamps }, (_, i) => <circle key={i} {...k} strokeWidth={1.2} cx={-42 + gap * (i + 0.5)} cy={0} r={6} fill={si === i + 1 ? INK : W} />)}</g>;
};
const ElCab = ({ si }: SymProps) => (
  <g>
    <rect {...k} x={-29} y={-14} width={58} height={28} fill={W} /><path d="M0 -14V14" {...f} />
    <path d="M-29 -14L-14 14M-29 14L-14 -14" {...f} opacity={0.0} />
    <g transform="translate(14 0)"><circle {...k} r={8} fill={W} /><g transform={`rotate(${[-56, 0, 56][Math.min(si, 2)] ?? 0})`}><path d="M0 0V-7" {...k} strokeWidth={2.4} /></g></g>
    <path d="M-22 4L-18 -3L-14 4Z" {...f} />
  </g>
);
const Generator = ({ si }: SymProps) => (
  <g>
    <rect {...k} x={-33} y={-21} width={66} height={42} fill={W} />
    <circle {...k} r={14} fill={si ? INK : W} />
    <text y={5} textAnchor="middle" fontFamily="ui-monospace,monospace" fontSize={14} fontWeight={700} fill={si ? W : INK}>G</text>
    {si === 1 && <path d="M-37 -8q-3 3 0 6M-37 4q-3 3 0 6M37 -8q3 3 0 6M37 4q3 3 0 6" {...f} />}
  </g>
);
const WaterTank = ({ si }: SymProps) => (
  <g>
    <circle {...k} r={20} fill={W} />
    <path d="M-12 -4q3 -3 6 0t6 0t6 0M-12 4q3 -3 6 0t6 0t6 0" {...f} />
    <path d="M20 5H30" {...k} />{si ? <path d="M30 5V15M27 12L30 15L33 12" {...f} /> : <path d="M30 -2V12" {...k} strokeWidth={2.6} />}
  </g>
);
const Sink = ({ si }: SymProps) => (
  <g>
    <rect {...k} x={-22} y={-19} width={44} height={40} rx={7} fill={W} />
    <ellipse {...k} cy={3} rx={14} ry={11} fill={W} />
    <path d="M-14 -22V-12H-3" {...k} />{si === 1 && <path d="M-3 -12V0" {...f} strokeDasharray="2 2" />}
  </g>
);
const FloorDrain = ({ trap }: SymProps) => (
  <g>
    <rect {...k} x={-17} y={-17} width={34} height={34} fill={W} />
    <circle {...k} r={11} fill={W} />
    {[-5, 0, 5].map((x) => <path key={x} d={`M${x} -8V8`} {...f} />)}
    <path d="M-6 13V16Q0 21 6 16V13" {...k} strokeDasharray={trap === 'ineffective' ? '2 2' : undefined} />
    {trap === 'unknown' && <text y={-20} textAnchor="middle" fontSize={9} fill={INK}>?</text>}
  </g>
);
const Toilet = ({ si }: SymProps) => (
  <g>
    <rect {...k} x={-12} y={-22} width={24} height={9} fill={W} />
    <ellipse {...k} cy={4} rx={12} ry={15} fill={si ? W : INK} />
    {si ? <ellipse {...f} cy={4} rx={7} ry={10} /> : <ellipse {...f} cy={4} rx={9} ry={12} stroke={W} />}
  </g>
);

/* Distinct technical symbols for the door types, valves and cabinet (original, not a standard). */
const GDoor = ({ si }: SymProps) => (
  <g>
    <rect {...k} x={-35} y={-5} width={6} height={10} fill={W} /><rect {...k} x={29} y={-5} width={6} height={10} fill={W} />
    {si ? <g><path d="M-30 0V-60" {...f} strokeWidth={1.8} /><path d="M-27 0V-60" {...f} strokeWidth={0.8} /><path d="M30 0A60 60 0 0 0 -30 -60" {...f} strokeDasharray="3 3" /></g>
      : <g><path d="M-30 -2H30M-30 2H30" {...k} strokeWidth={1.1} /><path d="M-30 0H30" {...f} strokeDasharray="1.5 2.5" /><path d="M-14 -2L-8 -9M14 -2L20 -9" {...k} /></g>}
    <circle cx={-30} cy={0} r={2.2} fill={INK} />
  </g>
);
const Esc = ({ si }: SymProps) => (
  <g>
    <circle {...k} r={16} fill={W} />
    {si ? <g><path d="M-6 -12V12M6 -12V12" {...f} />{[-7, 0, 7].map((y) => <path key={y} d={`M-6 ${y}H6`} {...f} />)}</g>
      : <g><circle {...f} r={11} /><path d="M-11 0H11M0 -11V11" {...f} /></g>}
    <path d="M-6 21H6M2 18L6 21L2 24" {...f} />
  </g>
);
const BandV = ({ si, mark }: { si: number; mark: string }) => (
  <g>
    <path d="M-23 0H23" {...k} />
    <path d="M-10 -9L10 9V-9L-10 9Z" {...k} fill={si ? W : INK} />
    <circle cx={0} cy={-15} r={6} {...f} fill={W} />
    <text y={-12.2} textAnchor="middle" fontFamily="ui-monospace,monospace" fontSize={8} fontWeight={700} fill={INK}>{mark}</text>
    {si ? <path d="M-19 -4L-16 0L-19 4M16 -4L19 0L16 4" {...f} /> : null}
  </g>
);
const WValve = ({ si }: SymProps) => <BandV si={si} mark="V" />;
const SValve = ({ si }: SymProps) => <g><BandV si={si} mark="J" /><path d="M-23 7H23" {...f} strokeDasharray="5 2" /></g>;
const LinjaKaappi = () => (
  <g>
    <rect {...k} x={-26} y={-17} width={52} height={34} fill={W} />
    <path d="M0 -17V17" {...f} />
    <rect {...f} x={-23} y={-14} width={20} height={28} /><rect {...f} x={3} y={-14} width={20} height={28} />
    <path d="M-12 -4L-6 6H-18Z" {...k} fill={INK} />
    <path d="M-26 -17H26" {...k} strokeWidth={2.6} />
    <path d="M7 -2H19M7 3H19" {...f} />
  </g>
);


const IvUnit = ({ si }: SymProps) => <g><rect {...k} x={-38} y={-20} width={76} height={40} fill={W} /><circle {...f} cx={-14} r={13} /><path d={si ? 'M-14 -9V9M-23 0H-5' : 'M-23 -9L-5 9'} {...f} /><text x={14} y={3.5} textAnchor="middle" fontFamily="ui-monospace,monospace" fontSize={10} fontWeight={700} fill={INK}>IV</text><path d="M-43 0H-38M38 0H43" {...k} /></g>;
const Diverter = ({ si }: SymProps) => <g><rect {...k} x={-24} y={-18} width={48} height={36} fill={W} /><path d={`M-30 0H-24M24 -14H30M24 14H30M-24 0H-6L6 ${si ? 14 : -14}H24`} {...k} /><path d={`M10 ${si ? -14 : 14}H24`} {...f} strokeDasharray="2 2" /><text x={-30} y={-5} fontFamily="ui-monospace,monospace" fontSize={7} fontWeight={700} fill={INK} textAnchor="middle">C</text></g>;
const Grille = ({ out, mark }: { out: boolean; mark?: string }) => <g><rect {...k} x={-18} y={-3} width={36} height={14} fill={W} />{[-12, -6, 0, 6, 12].map((x) => <path key={x} d={`M${x} 0L${x + 3} 8`} {...f} />)}<path d="M0 -3V-15" {...k} /><path d={out ? 'M-3 -8L0 -5L3 -8' : 'M-3 -10L0 -13L3 -10'} {...f} />{mark && <text x={0} y={22} textAnchor="middle" fontFamily="ui-monospace,monospace" fontSize={7.5} fontWeight={700} fill={INK}>{mark}</text>}</g>;
const Intake = () => <Grille out={false} />;
const Outlet = () => <Grille out />;
const WMain = () => <Grille out={false} mark="V" />;
const SOut = () => <Grille out mark="J" />;
const Diffuser = () => <g><rect {...k} x={-20} y={-13} width={40} height={26} fill={W} /><circle {...f} r={9} /><circle {...f} r={4.5} /><path d="M-24 0H-20" {...k} /><path d="M-9 -20L0 -16L9 -20" {...f} /></g>;
const ExhIn = () => <g><rect {...k} x={-20} y={-13} width={40} height={26} fill={W} /><circle {...f} r={9} /><circle {...f} r={4.5} /><path d="M20 0H24" {...k} /><path d="M-9 -16L0 -20L9 -16" {...f} /></g>;
const Dev = ({ relief, closure, dev, wall }: { relief: boolean; closure: boolean; dev?: SymProps['dev']; wall?: SymProps['wall'] }) => (
  <g><rect {...k} x={-20} y={-4} width={40} height={16} fill={W} />{wall ? <WallMark pass={wall.pass} line /> : <path d="M0 -4V-16" {...k} />}
    {relief && <path d="M-15 8C-13 3 -11 13 -9 8S-5 3 -3 8" {...f} />}
    {closure && <path d={`M10 8L${dev?.phase === 'closed' || dev?.phase === 'residual' ? '1 8' : '2 0'}`} {...k} />}
    <text x={0} y={-19} textAnchor="middle" fontFamily="ui-monospace,monospace" fontSize={6.5} fontWeight={700} fill={INK}>{relief && closure ? 'P+S' : relief ? 'P' : 'S'}</text></g>
);
const Relief = (p: SymProps) => <Dev relief closure={false} dev={p.dev} wall={p.wall} />;
const Backflow = (p: SymProps) => <Dev relief={false} closure dev={p.dev} wall={p.wall} />;
const ReliefClosure = (p: SymProps) => <Dev relief closure dev={p.dev} wall={p.wall} />;
const WallVent = ({ si, wall }: SymProps) => (
  <g><rect {...k} x={-20} y={-4} width={40} height={16} fill={W} />
    {[-12, -6, 0, 6, 12].map((x) => <path key={x} d={si ? `M${x} -1V9` : `M${x - 3} 4H${x + 3}`} {...f} />)}
    <WallMark pass={wall?.pass ?? 'both'} line />
    <text x={0} y={-8} textAnchor="middle" fontFamily="ui-monospace,monospace" fontSize={6.5} fontWeight={700} fill={INK}>SP</text></g>
);

const LINE: Record<ControlKind, (p: SymProps) => ReactElement> = {
  lamp: Lamp, desklamp: Small, reading: Small, switch: Switch, divider: Divider, sign: Sign, selector: Selector, cupboard: Cupboard, bin: Bin, chairs: Chairs,
  hatch: Hatch, door: Door, vent: Vent, boards: Boards,
  gdoor: GDoor, pesc: Esc, wvalve: WValve, svalve: SValve, linjakaappi: LinjaKaappi,
  pdoor: PDoor, phatch: PHatch, fanunit: FanUnit, filter: Filter, valve: Valve, damper: Damper, gauge: Gauge, panel: Panel, elcab: ElCab, generator: Generator, watertank: WaterTank, toilet: Toilet, sink: Sink, wc: Toilet, drytoilet: Toilet, floordrain: FloorDrain,
  ivunit: IvUnit, diverter: Diverter, intake: Intake, diffuser: Diffuser, exhin: ExhIn, outlet: Outlet, relief: Relief, backflow: Backflow, reliefclosure: ReliefClosure, wmain: WMain, sout: SOut, wallvent: WallVent, transfer: WallVent, transferdamper: WallVent,
};
export function LineSymbol(p: SymProps & { kind: ControlKind }) { const C = LINE[p.kind]; return <C {...p} />; }

/** Simplified furnishing for the drawing view: outline only, light weight, no texture. */
export function DecorLine({ kind, w, h }: { kind: DecorKind; w: number; h: number }) {
  const x = -w / 2, y = -h / 2;
  const light = { stroke: INK, strokeWidth: 0.8, fill: W, opacity: 0.75, strokeLinejoin: 'round' } as const;
  switch (kind) {
    case 'pillar': return <g><circle {...light} r={w / 2} fill={INK} opacity={0.85} /><circle r={w / 2 - 3} fill="none" stroke={W} strokeWidth={0.7} /></g>;
    case 'bunk': return <g><rect {...light} x={x} y={y} width={w} height={h} /><rect {...light} x={x + 3} y={y + 3} width={16} height={h - 6} rx={3} /></g>;
    case 'sink': return <g><rect {...light} x={x} y={y} width={w} height={h} /><ellipse {...light} rx={w * 0.3} ry={h * 0.28} /></g>;
    case 'rug': return <g><rect {...light} x={x} y={y} width={w} height={h} strokeDasharray="2 3" /></g>;
    case 'stairs': return <g><rect {...light} x={x} y={y} width={w} height={h} />{Array.from({ length: Math.max(3, Math.floor(h / 9)) }, (_, i) => <path key={i} d={`M${x} ${y + ((i + 1) * h) / Math.max(4, Math.floor(h / 9))}H${x + w}`} {...light} />)}</g>;
    case 'court': return <g><rect {...light} x={x} y={y} width={w} height={h} strokeDasharray="8 5" fill="none" /><path d={`M0 ${y}V${-y}`} {...light} fill="none" /><circle r={h * 0.1} {...light} fill="none" /></g>;
    case 'duct': return <g><rect {...light} x={x} y={y} width={w} height={h} /><path d={`M${x + 6} 0H${x + w - 6}M${x + w - 10} -3L${x + w - 6} 0L${x + w - 10} 3`} {...light} fill="none" /></g>;
    case 'pipe': return <g><path d={`M${x} ${-h / 2}H${-x}M${x} ${h / 2}H${-x}`} {...light} fill="none" /></g>;
    case 'cabletray': return <g><path d={`M${x} ${-h / 2}H${-x}M${x} ${h / 2}H${-x}`} {...light} fill="none" strokeDasharray="1 3" /></g>;
    case 'fuelcan': return <g><rect {...light} x={x} y={y} width={w} height={h} rx={2} /><path d={`M${x} ${y}L${-x} ${-y}`} {...light} fill="none" /></g>;
    case 'table': case 'shelf': case 'bench': case 'lockers': case 'cabinet': case 'crates': case 'goal': case 'stackedChairs': case 'stackedBoards': case 'indicator':
    default: return <g><rect {...light} x={x} y={y} width={w} height={h} rx={1} />{(kind === 'shelf' || kind === 'cabinet' || kind === 'lockers') && <path d={`M${x} ${y}L${-x} ${-y}`} {...light} fill="none" />}</g>;
  }
}
