import { Backflow, Diffuser, Diverter, ExhIn, Intake, IvUnit, Outlet, Relief, ReliefClosure, SOut, WMain, WallVent } from './netequip';
import type { ReactElement } from 'react';
import type { ControlKind, DecorKind, Lang, Mode } from '../engine/types';
import { AMBER, INK, MONO, PAPER, SERIF, TEAL } from './palette';
import { Box, ln, shadow, thin } from './art';
import type { SymProps } from './art';
import { Damper, Duct, GDoor, PEsc, WValve, SValve, LinjaKaappi, ElCab, FanUnit, FilterUnit, FuelCan, Gauge, Generator, PDoor, PHatch, Panel, CableTray, PipeRun, Toilet, Sink, FloorDrain, Valve, WaterTank } from './equipment';
import { LineSymbol } from './linesym';

export type { SymProps };
export type View = 'kuva' | 'tunnukset' | 'piirustus';



function Lamp({ si }: SymProps) {
  const on = si === 1;
  return (
    <g>
      {on && <circle r={44} fill="url(#glow)" />}
      <circle cx={1} cy={2} r={17} {...shadow} />
      <circle {...ln} r={17} fill={PAPER} />
      <circle {...ln} r={13.6} fill={on ? AMBER : PAPER}  strokeWidth={0.8} />
      {!on && <circle r={13.2} fill="url(#hatchSoft)" />}
      {on ? (
        <g {...ln} strokeWidth={0.9}>
          {Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return <line key={i} x1={Math.cos(a) * 20} y1={Math.sin(a) * 20} x2={Math.cos(a) * 28} y2={Math.sin(a) * 28} stroke={AMBER} strokeWidth={1.6} />; })}
          <circle r={5.5} fill="#FFF3CF" /><path d="M-3 -1.5q3 -3 6 0M-3 1.5q3 3 6 0" strokeWidth={0.7} />
        </g>
      ) : (
        <g {...thin}><path d="M-8 0H8M0 -8V8" /><circle r={3.2} fill={PAPER} /></g>
      )}
      <path d="M-17 0h-3M17 0h3M0 -17v-3M0 17v3" {...thin} />
    </g>
  );
}

function DeskLamp({ si }: SymProps) {
  const on = si === 1;
  return (
    <g>
      {on && <ellipse cx={14} cy={8} rx={34} ry={26} fill="url(#glow)" transform="rotate(25 14 8)" />}
      <ellipse cx={-6} cy={11} rx={9} ry={6} {...shadow} />
      <circle {...ln} cx={-10} cy={10} r={7} fill={PAPER} />
      <circle cx={-10} cy={10} r={4.2} {...thin} />
      <path d="M-10 10L-1 -2L9 -5" {...ln} strokeWidth={1.6} />
      <circle cx={-1} cy={-2} r={1.8} fill={INK} />
      <g transform="translate(10 -5) rotate(-24)">
        <ellipse cx={1} cy={2} rx={11} ry={8.4} {...shadow} />
        <ellipse {...ln} rx={11} ry={8.4} fill={on ? AMBER : PAPER} />
        <ellipse {...thin} rx={7.2} ry={5.2} fill={on ? '#FFF1C6' : 'url(#hatchSoft)'} />
        {!on && <path d="M-9 -3q9 -4 18 0" {...thin} />}
      </g>
    </g>
  );
}

function Reading({ si }: SymProps) {
  const on = si === 1;
  return (
    <g>
      {on && <circle cx={4} cy={0} r={34} fill="url(#glow)" />}
      <circle cx={1.5} cy={2.5} r={9} {...shadow} />
      <circle {...ln} r={9} fill={PAPER} />
      <circle {...thin} r={5.5}  fill="url(#hatchSoft)" />
      <path d="M0 0C4 -10 12 -12 14 -4" {...ln} strokeWidth={1.4} />
      <g transform="translate(14 -4) rotate(70)">
        <path {...ln} d="M-5 -3L5 -3L8 7L-8 7Z" fill={on ? AMBER : PAPER} />
        <path d="M-6 7H6" {...thin} />
      </g>
    </g>
  );
}

function Switch({ si }: SymProps) {
  const on = si === 1;
  return (
    <g>
      <Box x={-9} y={-14} w={18} h={28} r={3} />
      <circle cx={0} cy={-10.5} r={0.9} fill={INK} /><circle cx={0} cy={10.5} r={0.9} fill={INK} />
      <rect {...ln} x={-5} y={-8} width={10} height={16} rx={2} fill={PAPER} />
      <path d={on ? 'M-5 -8H5V-1H-5Z' : 'M-5 1H5V8H-5Z'} fill={on ? AMBER : INK} opacity={on ? 1 : 0.5} />
      <path d={on ? 'M-5 -1H5' : 'M-5 1H5'} {...ln} />
      <path d={on ? 'M-5 1H5V8H-5Z' : 'M-5 -8H5V-1H-5Z'} fill="url(#hatchFine)" opacity={0.7} />
    </g>
  );
}

function Divider({ si, len = 120 }: SymProps) {
  const ext = si === 1;
  const t = 5;
  const half = len / 2;
  const panels = Math.max(4, Math.round(len / 18));
  const span = ext ? len : 24;
  const pts = Array.from({ length: panels + 1 }, (_, i) => `${i === 0 ? 'M' : 'L'}${(-half + (i * span) / panels).toFixed(1)} ${i % 2 ? -t : t}`).join('');
  const pts2 = Array.from({ length: panels + 1 }, (_, i) => `${i === 0 ? 'M' : 'L'}${(-half + (i * span) / panels).toFixed(1)} ${i % 2 ? -t + 3 : t + 3}`).join('');
  return (
    <g>
      <path d={pts2} stroke={INK} strokeWidth={4} opacity={0.14} fill="none" strokeLinejoin="round" />
      <path d={`M${-half} -11H${half}`} {...thin} strokeDasharray="5 3" />
      <rect {...ln} x={-half - 5} y={-8} width={7} height={16} rx={1.5} fill={PAPER} />
      <path d={pts} stroke={INK} strokeWidth={4.4} fill="none" strokeLinejoin="round" />
      <path d={pts} stroke={PAPER} strokeWidth={2.3} fill="none" strokeLinejoin="round" />
      {Array.from({ length: panels + 1 }, (_, i) => <circle key={i} cx={-half + (i * span) / panels} cy={i % 2 ? -t : t} r={1.5} fill={INK} />)}
      {ext && <rect {...ln} x={half - 3} y={-7} width={5} height={14} rx={1.5} fill={PAPER} />}
    </g>
  );
}

function Icon({ si }: { si: number }) {
  if (si === 0) return <g {...ln} strokeWidth={0.9}><circle r={3.2} fill={AMBER} />{Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return <line key={i} x1={Math.cos(a) * 5} y1={Math.sin(a) * 5} x2={Math.cos(a) * 7.6} y2={Math.sin(a) * 7.6} />; })}</g>;
  if (si === 1) return <g {...ln} strokeWidth={0.9}><path d="M-6 3a6 6 0 0 1 12 0Z" fill={AMBER} /><path d="M-8 3H8M-5 6H5" /></g>;
  if (si === 2) return <g {...ln} strokeWidth={0.9}><path d="M2 -6a6.4 6.4 0 1 0 4.4 9.4A5.2 5.2 0 0 1 2 -6Z" fill={PAPER} /></g>;
  return <circle {...ln} r={3.5} fill={AMBER} />;
}

function Sign({ si, stateLabel }: SymProps) {
  const band = si === 0 ? AMBER : si === 1 ? TEAL : INK;
  const txt = si === 2 ? PAPER : INK;
  return (
    <g>
      <path d="M-18 -17V-22M18 -17V-22" {...thin} />
      <Box x={-32} y={-17} w={64} h={34} r={3} />
      <rect {...thin} x={-29.2} y={-14.2} width={58.4} height={28.4} rx={2} fill={PAPER} />
      <rect x={-29.2} y={-14.2} width={19} height={28.4} rx={2} fill={band} opacity={0.9} />
      <g transform="translate(-19.7 0)" style={{ color: txt }}>{si === 2 ? <g {...ln} strokeWidth={0.9}><path d="M2 -6a6.4 6.4 0 1 0 4.4 9.4A5.2 5.2 0 0 1 2 -6Z" fill={PAPER} stroke={PAPER} /></g> : <Icon si={si} />}</g>
      <text x={4} y={4} fontFamily={SERIF} fontSize={11.5} fontWeight={700} textAnchor="middle" fill={INK}>{stateLabel}</text>
      {[[-27, -12], [27, -12], [-27, 12], [27, 12]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={0.9} fill={INK} />)}
    </g>
  );
}

function Selector({ si, n }: SymProps) {
  const span = n > 1 ? 240 : 0;
  const ang = (i: number) => ((-120 + (n > 1 ? (span * i) / (n - 1) : 120)) * Math.PI) / 180 - Math.PI / 2;
  const a = ang(si);
  return (
    <g>
      <circle cx={1.5} cy={2.5} r={22} {...shadow} />
      <circle {...ln} r={22} fill={PAPER} />
      <circle r={19.2} {...thin} />
      {Array.from({ length: n }, (_, i) => {
        const t = ang(i);
        return (
          <g key={i}>
            <line x1={Math.cos(t) * 14.5} y1={Math.sin(t) * 14.5} x2={Math.cos(t) * 19} y2={Math.sin(t) * 19} {...ln} strokeWidth={i === si ? 1.8 : 1} />
            <circle cx={Math.cos(t) * 16.8} cy={Math.sin(t) * 16.8} r={i === si ? 2 : 1} fill={i === si ? AMBER : INK} stroke={INK} strokeWidth={0.5} />
          </g>
        );
      })}
      <circle {...ln} r={10.5} fill={PAPER} />
      {Array.from({ length: 14 }, (_, i) => { const t = (i * Math.PI * 2) / 14; return <line key={i} x1={Math.cos(t) * 8.6} y1={Math.sin(t) * 8.6} x2={Math.cos(t) * 10.5} y2={Math.sin(t) * 10.5} {...thin} />; })}
      <circle {...thin} r={6.8} fill="url(#hatchSoft)" />
      <path d={`M${Math.cos(a) * 1} ${Math.sin(a) * 1}L${Math.cos(a) * 9.4} ${Math.sin(a) * 9.4}`} stroke={AMBER} strokeWidth={2.6} strokeLinecap="round" />
      <path d={`M${Math.cos(a) * 1} ${Math.sin(a) * 1}L${Math.cos(a) * 9.4} ${Math.sin(a) * 9.4}`} stroke={INK} strokeWidth={0.7} strokeLinecap="round" />
    </g>
  );
}

function Cupboard({ si }: SymProps) {
  const open = si === 1;
  return (
    <g>
      <rect x={-26} y={-12} width={54} height={26} rx={1.5} {...shadow} transform="translate(2 3)" />
      {open && (
        <g>
          <path d="M-27 14L-38 27M27 14L38 27" stroke={INK} strokeWidth={4} strokeLinecap="round" />
          <path d="M-27 14L-38 27M27 14L38 27" stroke={PAPER} strokeWidth={2} strokeLinecap="round" />
          <path d="M-27 14Q-27 24 -38 27M27 14Q27 24 38 27" {...thin} strokeDasharray="2 2" />
        </g>
      )}
      <rect {...ln} x={-27} y={-13} width={54} height={27} rx={1.5} fill={open ? INK : PAPER} />
      {open ? (
        <g>
          <rect {...thin} x={-24.5} y={-10.5} width={49} height={22} fill={PAPER} />
          <rect x={-24.5} y={-10.5} width={49} height={22} fill="url(#hatchSoft)" />
          <path d="M-24.5 0.5H24.5M0 -10.5V11.5" {...ln} />
          <rect {...thin} x={-20} y={-7} width={10} height={6}  fill={PAPER} /><rect {...thin} x={6} y={3} width={13} height={6}  fill={PAPER} />
        </g>
      ) : (
        <g>
          <rect x={-24.6} y={-10.6} width={49.2} height={22.2} {...thin} />
          <path d="M0 -10.6V11.6" {...ln} />
          <path d="M-25 -9H25" stroke={INK} strokeWidth={0.4} opacity={0.5} />
          <rect x={-5} y={0} width={3} height={7} rx={1} fill={INK} /><rect x={2} y={0} width={3} height={7} rx={1} fill={INK} />
          {[[-26, -8], [-26, 8], [26, -8], [26, 8]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={1.1} fill={PAPER} stroke={INK} strokeWidth={0.6} />)}
        </g>
      )}
    </g>
  );
}

function Bin({ si }: SymProps) {
  const open = si === 1;
  return (
    <g>
      <Box x={-20} y={-14} w={40} h={28} r={3.5} />
      {open ? (
        <g>
          <rect x={-17} y={-11} width={34} height={22} rx={2} fill={INK} opacity={0.82} />
          <rect {...thin} x={-13} y={-6} width={11} height={8} rx={1} fill={PAPER} /><rect {...thin} x={1} y={-4} width={13} height={10} rx={1} fill={PAPER} />
          <path {...ln} d="M-18 -13L18 -13L22 -23L-14 -23Z" fill={PAPER} />
          <path d="M-14 -23L22 -23" {...ln} strokeWidth={1.6} />
          <rect x={-5} y={-20} width={14} height={3.2} rx={1.6} {...thin} />
        </g>
      ) : (
        <g>
          <rect {...ln} x={-16.5} y={-10.5} width={33} height={21} rx={2.5}  fill="url(#hatchSoft)" />
          <path d="M-16 -4H16M-16 3H16" {...thin} />
          <rect x={-6} y={-1.6} width={12} height={3.2} rx={1.6} fill={INK} />
          <circle cx={-14} cy={-9} r={0.9} fill={INK} /><circle cx={14} cy={-9} r={0.9} fill={INK} />
        </g>
      )}
    </g>
  );
}

function Chair({ x, y, a = 0, tone = 1 }: { x: number; y: number; a?: number; tone?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${a})`} opacity={tone}>
      <rect x={-6.5} y={-5.5} width={13} height={12} rx={2.2} {...shadow} transform="translate(1.2 1.6)" />
      <rect {...ln} x={-6.5} y={-6} width={13} height={12} rx={2.2} fill={PAPER} />
      <rect {...ln} x={-6.5} y={-9.5} width={13} height={3.6} rx={1.4} fill={PAPER} />
      <path d="M-4 -2H4M-4 1.5H4" {...thin} />
      {[[-5, -5], [5, -5], [-5, 5], [5, 5]].map(([lx, ly], i) => <circle key={i} cx={lx} cy={ly} r={0.9} fill={INK} />)}
    </g>
  );
}

function Chairs({ si }: SymProps) {
  if (si === 0) {
    return (
      <g>
        <rect x={-15} y={-15} width={30} height={34} rx={5} {...shadow} transform="translate(2 3)" />
        {[0, 1, 2, 3].map((i) => <Chair key={i} x={-8 + i * 4.2} y={4 - i * 4} tone={1} />)}
        <path d="M-12 14H12" {...thin} strokeDasharray="1.5 2" />
      </g>
    );
  }
  return <g>{[-27, -9, 9, 27].map((x, i) => <Chair key={i} x={x} y={i % 2 ? 1 : -1} a={i % 2 ? 4 : -3} />)}</g>;
}

function Hatch({ si }: SymProps) {
  const open = si === 1;
  return (
    <g>
      <Box x={-23} y={-23} w={46} h={46} r={2} />
      {open ? (
        <g>
          <rect x={-19} y={-19} width={38} height={38} fill={INK} opacity={0.85} />
          {[-12, -4, 4, 12].map((y) => <path key={y} d={`M-9 ${y}H9`} stroke={PAPER} strokeWidth={1.6} />)}
          <path d="M-9 -16V16M9 -16V16" stroke={PAPER} strokeWidth={1.1} />
          <path {...ln} d="M-22 -22L22 -22L19 -34L-19 -34Z" fill={PAPER} />
          <path d="M-18 -30H18" {...thin} />
        </g>
      ) : (
        <g>
          <rect {...ln} x={-19} y={-19} width={38} height={38} fill="url(#tread)" />
          <rect x={-19} y={-19} width={38} height={38} fill={PAPER} opacity={0.35} />
          <circle {...ln} cx={0} cy={9} r={5} fill={PAPER} /><path d="M-2.8 9H2.8" {...ln} strokeWidth={1.8} />
          <rect x={-12} y={-24} width={6} height={3} fill={INK} /><rect x={6} y={-24} width={6} height={3} fill={INK} />
        </g>
      )}
    </g>
  );
}

function Door({ si }: SymProps) {
  const open = si === 1;
  return (
    <g>
      <rect {...ln} x={-33} y={-5} width={4} height={10} fill={PAPER} /><rect {...ln} x={29} y={-5} width={4} height={10} fill={PAPER} />
      {open ? (
        <g>
          <path d="M30 0A60 60 0 0 0 -30 -60" {...thin} strokeDasharray="3 3" />
          <rect {...ln} x={-33} y={-60} width={5} height={60} fill={PAPER}  transform="translate(2 1)" opacity={0.2} />
          <rect {...ln} x={-32.5} y={-62} width={5} height={62} rx={1} fill={PAPER} />
          <path d="M-30 -55V-6" {...thin} />
          <circle cx={-30} cy={0} r={2.2} fill={INK} /><rect x={-34} y={-18} width={3} height={5} fill={INK} />
        </g>
      ) : (
        <g>
          <rect {...ln} x={-31} y={-2.6} width={62} height={5.2} rx={1} fill={PAPER} />
          <path d="M-28 0H28" {...thin} />
          <circle cx={-30} cy={0} r={2} fill={INK} /><rect x={20} y={-4.2} width={7} height={2.6} rx={1} fill={INK} />
          <path d="M30 0A60 60 0 0 0 -30 -60" {...thin} strokeDasharray="1 4" opacity={0.5} />
        </g>
      )}
    </g>
  );
}

function Vent({ si }: SymProps) {
  const on = si === 1;
  return (
    <g>
      <Box x={-16} y={-16} w={32} h={32} r={3} />
      <circle {...ln} r={12.4} fill={PAPER} />
      <circle r={9.4} {...thin} />
      {on && <circle r={15} fill="url(#tealGlow)" />}
      <g transform={on ? 'rotate(24)' : 'rotate(0)'}>
        {[0, 1, 2, 3, 4].map((i) => (
          <path {...ln} key={i} transform={`rotate(${i * 72})`} d="M0 0C2 -4 7 -8 10 -4C8 -2 4 -1 0 0Z" fill={on ? 'rgba(81,123,120,0.5)' : PAPER}  strokeWidth={0.9} />
        ))}
      </g>
      <circle r={1.8} fill={INK} />
      {on && <g stroke={TEAL} strokeWidth={1.2} fill="none" strokeLinecap="round"><path d="M-21 -4q3 -6 8 -6M21 4q-3 6 -8 6" /><path d="M-23 4q2 -2 4 -2M23 -4q-2 2 -4 2" /></g>}
    </g>
  );
}

function Boards({ si, len = 200 }: SymProps) {
  const half = len / 2;
  if (si === 0) {
    return (
      <g>
        <rect x={-half + 2} y={-5} width={44} height={13} rx={1} {...shadow} />
        {[0, 1, 2].map((i) => <rect {...ln} key={i} x={-half + (2 - i) * 1.2} y={-8 + (2 - i) * 2.2} width={44} height={10} rx={1.5} fill={PAPER} />)}
        <path d={`M${-half + 8} -8V2M${-half + 24} -8V2M${-half + 40} -8V2`} {...thin} />
        <path d={`M${-half + 46} -2H${half}`} {...thin} strokeDasharray="1 5" />
      </g>
    );
  }
  const n = Math.max(2, Math.round(len / 50));
  const w = len / n;
  return (
    <g>
      <rect x={-half + 1.5} y={-5} width={len} height={10} {...shadow} />
      {Array.from({ length: n }, (_, i) => (
        <g key={i}>
          <rect {...ln} x={-half + i * w + 0.6} y={-6} width={w - 1.2} height={12} rx={2} fill={PAPER} />
          <rect {...thin} x={-half + i * w + 2.6} y={-4} width={w - 5.2} height={8} rx={1} fill={TEAL} opacity={0.2} />
          <path d={`M${-half + i * w + 6} 0H${-half + (i + 1) * w - 6}`} {...thin} />
        </g>
      ))}
      {Array.from({ length: n + 1 }, (_, i) => <rect key={i} x={-half + i * w - 2.4} y={-7} width={4.8} height={14} rx={1.4} fill={INK} />)}
    </g>
  );
}

const SYMBOLS: Record<ControlKind, (p: SymProps) => ReactElement> = {
  lamp: Lamp, desklamp: DeskLamp, reading: Reading, switch: Switch, divider: Divider, sign: Sign, selector: Selector,
  cupboard: Cupboard, bin: Bin, chairs: Chairs, hatch: Hatch, door: Door, vent: Vent, boards: Boards,
  gdoor: GDoor, pesc: PEsc, wvalve: WValve, svalve: SValve, linjakaappi: LinjaKaappi,
  pdoor: PDoor, phatch: PHatch, fanunit: FanUnit, filter: FilterUnit, valve: Valve, damper: Damper, gauge: Gauge, panel: Panel, elcab: ElCab, generator: Generator, watertank: WaterTank, toilet: Toilet, sink: Sink, wc: Toilet, drytoilet: Toilet, floordrain: FloorDrain,
  ivunit: IvUnit, diverter: Diverter, intake: Intake, diffuser: Diffuser, exhin: ExhIn, outlet: Outlet, relief: Relief, backflow: Backflow, reliefclosure: ReliefClosure, wmain: WMain, sout: SOut, wallvent: WallVent, transfer: WallVent, transferdamper: WallVent,
};
export function ControlSymbol(p: SymProps & { kind: ControlKind; view?: View }) {
  if (p.view === 'piirustus') return <LineSymbol {...p} />;
  const C = SYMBOLS[p.kind];
  return <C {...p} />;
}

/* ---------------------------- static decor ---------------------------- */

function woodLines(w: number, h: number, step = 5) {
  const l: ReactElement[] = [];
  for (let y = step; y < h; y += step) l.push(<path key={y} d={`M2 ${y}H${w - 2}`} stroke={INK} strokeWidth={0.35} opacity={0.4} />);
  return l;
}

export function DecorSymbol({ kind, w, h, modes, activeMode, settling, lang }: { kind: DecorKind; w: number; h: number; modes?: Mode[]; activeMode?: string | null; settling?: boolean; lang?: Lang }) {
  const x = -w / 2, y = -h / 2;
  switch (kind) {
    case 'table':
      return (
        <g>
          <Box x={x} y={y} w={w} h={h} r={3} />
          <g transform={`translate(${x} ${y})`}>{woodLines(w, h, 5.5)}</g>
          {[[x + 4, y + 4], [x + w - 4, y + 4], [x + 4, y + h - 4], [x + w - 4, y + h - 4]].map(([cx, cy], i) => <rect key={i} x={cx - 2} y={cy - 2} width={4} height={4} fill={INK} opacity={0.55} />)}
        </g>
      );
    case 'shelf': {
      const n = Math.max(2, Math.round(w / 26));
      return (
        <g>
          <Box x={x} y={y} w={w} h={h} r={1.5} />
          {Array.from({ length: n - 1 }, (_, i) => <path key={i} d={`M${x + ((i + 1) * w) / n} ${y}V${y + h}`} {...ln} />)}
          {Array.from({ length: n }, (_, i) => <rect {...thin} key={i} x={x + (i * w) / n + 3} y={y + 3.5} width={(w / n) * (0.35 + ((i * 37) % 5) / 12)} height={h - 7} fill={i % 3 === 1 ? TEAL : PAPER} opacity={i % 3 === 1 ? 0.45 : 1} />)}
        </g>
      );
    }
    case 'bench':
      return (
        <g>
          <Box x={x} y={y} w={w} h={h} r={2} />
          {Array.from({ length: Math.floor(w / 14) - 1 }, (_, i) => <path key={i} d={`M${x + (i + 1) * 14} ${y + 1.5}V${y + h - 1.5}`} {...thin} />)}
          <rect x={x + 6} y={y + h - 1} width={5} height={3} fill={INK} opacity={0.6} /><rect x={x + w - 11} y={y + h - 1} width={5} height={3} fill={INK} opacity={0.6} />
        </g>
      );
    case 'lockers': {
      const n = Math.max(2, Math.round(w / 22));
      return (
        <g>
          <Box x={x} y={y} w={w} h={h} r={1} />
          {Array.from({ length: n }, (_, i) => {
            const lx = x + (i * w) / n;
            return (
              <g key={i}>
                <path d={`M${lx} ${y}V${y + h}`} {...ln} />
                <path d={`M${lx + 4} ${y + 4}h${w / n - 8}M${lx + 4} ${y + 7}h${w / n - 8}`} {...thin} />
                <rect x={lx + w / n - 6} y={y + h - 7} width={2.4} height={4} fill={INK} />
              </g>
            );
          })}
        </g>
      );
    }
    case 'pillar':
      return (
        <g>
          <circle cx={1.5} cy={2.5} r={w / 2} {...shadow} />
          <circle {...ln} r={w / 2} fill={PAPER}  strokeWidth={1.6} />
          <circle {...thin} r={w / 2 - 3} fill="url(#hatch)" />
          <circle {...thin} r={w / 2 - 7} fill={PAPER} />
        </g>
      );
    case 'goal':
      return (
        <g>
          <path {...ln} d={`M${x} ${y + 2}H${x + w * 0.4}V${y + h - 2}H${x}`} fill="url(#hatchFine)" />
          <path d={`M${x + w * 0.4} ${y + 2}V${y + h - 2}`} stroke={INK} strokeWidth={2.4} />
          <path d={`M${x} ${y + 2}V${y + h - 2}`} stroke={INK} strokeWidth={2} />
          <circle cx={x + w * 0.4 + 7} cy={0} r={0} />
        </g>
      );
    case 'court': {
      const r = Math.min(w, h) * 0.07;
      const cx = 0, cy = 0;
      const crease = Math.min(h * 0.3, 80);
      return (
        <g stroke={TEAL} strokeWidth={2} fill="none" opacity={0.78} strokeLinecap="round">
          <rect x={x} y={y} width={w} height={h} rx={r * 1.8} />
          <rect x={x + 3.5} y={y + 3.5} width={w - 7} height={h - 7} rx={r * 1.6} strokeWidth={0.6} />
          <path d={`M0 ${y}V${-y}`} />
          <circle r={h * 0.1} /><circle r={2} fill={TEAL} />
          <path d={`M${x} ${-crease / 2}H${x + crease * 0.6}V${crease / 2}H${x}M${-x} ${-crease / 2}H${-x - crease * 0.6}V${crease / 2}H${-x}`} />
          <path d={`M${x} ${-crease}H${x + crease}V${crease}H${x}M${-x} ${-crease}H${-x - crease}V${crease}H${-x}`} strokeDasharray="6 5" strokeWidth={1.2} />
          {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy], i) => <circle key={i} cx={cx + sx * (w / 2 - w * 0.22)} cy={cy + sy * (h / 2 - h * 0.2)} r={2.2} fill={TEAL} />)}
        </g>
      );
    }
    case 'crates':
      return (
        <g>
          <Box x={x} y={y} w={w * 0.62} h={h * 0.62} r={1.2} />
          <Box x={x + w * 0.3} y={y + h * 0.34} w={w * 0.7} h={h * 0.66} r={1.2} />
          <path d={`M${x + w * 0.3} ${y + h * 0.34}L${x + w} ${y + h}M${x + w} ${y + h * 0.34}L${x + w * 0.3} ${y + h}`} {...thin} />
          <path d={`M${x} ${y}L${x + w * 0.62} ${y + h * 0.62}`} {...thin} />
        </g>
      );
    case 'stairs': {
      const n = Math.max(4, Math.floor(h / 8));
      return (
        <g>
          <Box x={x} y={y} w={w} h={h} r={1} />
          {Array.from({ length: n - 1 }, (_, i) => <path key={i} d={`M${x + 1.5} ${y + ((i + 1) * h) / n}H${x + w - 1.5}`} {...ln} strokeWidth={0.8} />)}
          <path d={`M0 ${y + h - 8}V${y + 9}M-4 ${y + 14}L0 ${y + 8}L4 ${y + 14}`} stroke={TEAL} strokeWidth={1.3} fill="none" />
        </g>
      );
    }
    case 'sink':
      return (
        <g>
          <Box x={x} y={y} w={w} h={h} r={2.5} />
          <ellipse {...ln} cx={-2} cy={1} rx={w * 0.3} ry={h * 0.28} fill={PAPER} />
          <ellipse {...thin} cx={-2} cy={1} rx={w * 0.2} ry={h * 0.16} fill="url(#hatchSoft)" />
          <circle {...ln} cx={w * 0.34} cy={-h * 0.18} r={2.4} fill={PAPER} /><path d={`M${w * 0.34} ${-h * 0.18}L${w * 0.16} -2`} {...ln} strokeWidth={1.6} />
        </g>
      );
    case 'rug':
      return (
        <g>
          <rect x={x} y={y} width={w} height={h} rx={2} fill={TEAL} opacity={0.14} />
          <rect x={x} y={y} width={w} height={h} rx={2} fill="url(#stipple)" opacity={0.5} />
          <rect x={x} y={y} width={w} height={h} rx={2} {...ln} strokeDasharray="1 2.4" stroke={TEAL} strokeWidth={1.4} />
          <rect x={x + 6} y={y + 6} width={w - 12} height={h - 12} {...thin} stroke={TEAL} />
          <path d={`M${x + 12} 0H${x + w - 12}M0 ${y + 12}V${y + h - 12}`} stroke={TEAL} strokeWidth={0.5} opacity={0.6} />
        </g>
      );
    case 'bunk':
      return (
        <g>
          <Box x={x} y={y} w={w} h={h} r={2.5} />
          <rect {...ln} x={x + 3} y={y + 3} width={16} height={h - 6} rx={3.5} fill={PAPER} />
          <path d={`M${x + 24} ${y + 4}Q${x + 30} 0 ${x + 24} ${y + h - 4}M${x + 30} ${y + 4}H${x + w - 4}M${x + 30} ${y + h - 4}H${x + w - 4}`} {...thin} />
          <rect x={x + 24} y={y + 3} width={w - 27} height={h - 6} fill="url(#hatchSoft)" />
        </g>
      );
    case 'cabinet':
      return (
        <g>
          <Box x={x} y={y} w={w} h={h} r={1.2} />
          <path d={`M${x + 1.8} ${y + 4}h${w - 3.6}`} {...thin} />
          {Array.from({ length: Math.max(1, Math.round(w / 30)) }, (_, i) => <path key={i} d={`M${x + ((i + 1) * w) / Math.max(1, Math.round(w / 30))} ${y}V${y + h}`} {...thin} />)}
          <rect x={-3} y={y + h - 8} width={6} height={2.4} rx={1} fill={INK} />
        </g>
      );
    case 'stackedChairs':
      return (
        <g>
          <rect x={-10} y={-10} width={20} height={22} rx={4} {...shadow} transform="translate(1.5 2)" />
          {[0, 1, 2, 3].map((i) => <Chair key={i} x={-3 + i * 2} y={3 - i * 2.4} />)}
        </g>
      );
    case 'stackedBoards':
      return (
        <g>
          {[0, 1, 2, 3].map((i) => <rect {...ln} key={i} x={x + i * 1.2} y={y + 12 - i * 3.4} width={w - 8} height={9} rx={1.5} fill={PAPER} />)}
          <path d={`M${x + 8} ${y + 2}V${y + 20}M${x + w - 14} ${y + 2}V${y + 20}`} {...thin} />
        </g>
      );
    case 'duct': return <Duct w={w} h={h} />;
    case 'pipe': return <PipeRun w={w} h={h} />;
    case 'cabletray': return <CableTray w={w} h={h} />;
    case 'fuelcan': return <FuelCan />;
    case 'indicator': {
      const ms = modes ?? [];
      const gap = w / Math.max(ms.length, 1);
      return (
        <g>
          <Box x={x} y={y} w={w} h={h} r={3} />
          <rect x={x + 3} y={y + 3} width={w - 6} height={h - 6} rx={2} fill={INK} opacity={0.9} />
          {ms.map((m, i) => {
            const cx = x + gap * (i + 0.5);
            const lit = activeMode === m.id;
            return (
              <g key={m.id}>
                {lit && <circle cx={cx} cy={-2} r={16} fill="url(#glow)" />}
                <circle cx={cx} cy={-3} r={5.6} fill={lit ? AMBER : '#4a463d'} stroke={PAPER} strokeWidth={0.9} className={settling && !lit ? 'blink' : undefined} />
                {lit && <circle cx={cx - 1.5} cy={-4.6} r={1.6} fill="#FFF4D2" />}
                <text x={cx} y={h / 2 - 5} textAnchor="middle" fontFamily={SERIF} fontSize={Math.min(7.8, (gap - 5) / Math.max(6, (lang === 'en' ? m.name.en : m.name.fi).length * 0.66))} fill={PAPER} letterSpacing={0.2}>{(lang === 'en' ? m.name.en : m.name.fi).toUpperCase()}</text>
              </g>
            );
          })}
        </g>
      );
    }
  }
}

export const labelFont = { fontFamily: SERIF } as const;
export const idFont = { fontFamily: MONO } as const;
