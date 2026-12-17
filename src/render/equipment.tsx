// Original illustrated equipment. Every model here is fictional.
import { AMBER, INK, PAPER, SERIF, TEAL } from './palette';
import { Bolt, Box, Flange, hair, ln, shadow, thin } from './art';
import type { SymProps } from './art';
import { bladeAngle, speedLevel } from '../engine/drive';

const rad = (deg: number) => (deg * Math.PI) / 180;
const FACE = '#FFFBEF';
const STEEL = '#E7DEC9';

/* ------------------------------------------------------------ protective door */
export function PDoor({ si }: SymProps) {
  const open = si === 1;
  const Leaf = () => (
    <g>
      <rect x={1.5} y={-3.6} width={60} height={9.2} rx={1.2} {...shadow} />
      <rect {...ln} x={0} y={-4.8} width={60} height={9.6} rx={1.2} fill={STEEL} />
      <rect {...thin} x={2.2} y={-2.6} width={55.6} height={5.2} fill="url(#hatchFine)" />
      <path d="M2 -4.1H58M2 4.1H58" {...hair} />
      {[10, 22, 34, 46].map((x) => <rect key={x} x={x - 3} y={-2.6} width={6} height={5.2} {...thin} fill={PAPER} />)}
      {[6, 54].map((x) => <circle key={x} cx={x} cy={0} r={0.8} fill={INK} />)}
    </g>
  );
  return (
    <g>
      {/* jambs: hatched concrete blocks with bolt pockets */}
      {[-1, 1].map((s) => (
        <g key={s}>
          <rect {...ln} x={s < 0 ? -37 : 29} y={-8} width={8} height={16} fill="url(#hatch)" />
          <rect {...ln} x={s < 0 ? -37 : 29} y={-8} width={8} height={16} fill={PAPER} opacity={0.45} />
          {[-5, -1.5, 2, 5.5].map((y) => <rect key={y} x={s < 0 ? -30 : 29} y={y - 1} width={1.6} height={2} fill={INK} />)}
        </g>
      ))}
      {open ? (
        <g>
          <path d="M30 0A60 60 0 0 0 -30 -60" {...thin} strokeDasharray="3 3" />
          <g transform="translate(-30 0) rotate(-90)"><Leaf /></g>
          {/* locking bolts withdrawn into the leaf edge */}
          {[-50, -38, -26, -14].map((y) => <path key={y} d={`M-34.8 ${y}H-33`} stroke={INK} strokeWidth={1.4} />)}
          <g transform="translate(-30 -22)"><circle r={3.4} {...ln} fill={PAPER} /><path d="M0 0H-9" {...ln} strokeWidth={1.7} /></g>
          <circle cx={-30} cy={0} r={2.6} {...ln} fill={INK} />
        </g>
      ) : (
        <g>
          <g transform="translate(-30 0)"><Leaf /></g>
          {/* locking bolts shot into the frame */}
          {[-20, -8, 8, 20].map((x) => <g key={x}><rect x={x - 1.4} y={-8.4} width={2.8} height={4} fill={INK} /><rect x={x - 1.4} y={4.4} width={2.8} height={4} fill={INK} /></g>)}
          <g transform="translate(14 0)"><circle r={3.6} {...ln} fill={PAPER} /><circle r={1.2} fill={INK} /><path d="M3 0H13" {...ln} strokeWidth={2} /></g>
          <circle cx={-30} cy={-4.8} r={2.2} {...ln} fill={INK} /><circle cx={-30} cy={4.8} r={2.2} {...ln} fill={INK} />
          <path d="M30 0A60 60 0 0 0 -30 -60" {...thin} strokeDasharray="1 4" opacity={0.45} />
        </g>
      )}
    </g>
  );
}

/* ------------------------------------------------------------ protective hatch */
export function PHatch({ si }: SymProps) {
  const open = si === 1;
  const Wheel = ({ r = 8 }: { r?: number }) => (
    <g>
      <circle {...ln} r={r} fill={STEEL} />
      <circle {...thin} r={r - 2} />
      {[0, 120, 240].map((a) => <path key={a} d={`M0 0L${Math.cos(rad(a - 90)) * (r - 2)} ${Math.sin(rad(a - 90)) * (r - 2)}`} {...ln} strokeWidth={1.3} />)}
      <circle r={2.2} {...ln} fill={INK} />
    </g>
  );
  return (
    <g>
      <Box x={-23} y={-23} w={46} h={46} r={2} />
      {[[-20, -20], [20, -20], [-20, 20], [20, 20], [0, -20.5], [0, 20.5], [-20.5, 0], [20.5, 0]].map(([x, y], i) => <Bolt key={i} x={x} y={y} r={1.3} />)}
      {open ? (
        <g>
          <rect x={-19} y={-19} width={38} height={38} fill={INK} opacity={0.88} />
          {[-12, -4, 4, 12].map((y) => <path key={y} d={`M-9 ${y}H9`} stroke={PAPER} strokeWidth={1.6} />)}
          <path d="M-9 -17V17M9 -17V17" stroke={PAPER} strokeWidth={1.1} />
          <g>
            <path d="M-21 -23L21 -23L18 -38L-18 -38Z" {...ln} fill={STEEL} />
            <path d="M-18 -35H18" {...thin} />
            <g transform="translate(0 -30) scale(0.55 0.4)"><Wheel /></g>
          </g>
        </g>
      ) : (
        <g>
          <rect {...ln} x={-19} y={-19} width={38} height={38} fill={STEEL} />
          <rect x={-19} y={-19} width={38} height={38} fill="url(#tread)" opacity={0.7} />
          <rect {...thin} x={-15} y={-15} width={30} height={30} />
          <Wheel r={9} />
          <rect {...ln} x={-12} y={-25} width={8} height={4} fill={INK} /><rect {...ln} x={4} y={-25} width={8} height={4} fill={INK} />
        </g>
      )}
    </g>
  );
}

/* ----------------------------------------------------------- ventilation unit */
export function FanUnit({ si, sid, drive }: SymProps) {
  const on = si > 0;
  const lvl = drive ? speedLevel(sid, drive) : si;
  const hi = drive ? (drive.speeds === 3 ? lvl > 1 : lvl > 1 || sid === 'crank') : si > 1;
  const crank = sid === 'crank', hasCrank = !!drive?.manual;
  return (
    <g>
      <rect x={-33} y={-19} width={70} height={40} rx={6} {...shadow} />
      {/* inlet and outlet flanges */}
      <Flange x={-39} y={-13} w={5} h={26} /><Flange x={34} y={-9} w={5} h={18} />
      {/* housing */}
      <rect {...ln} x={-35} y={-21} width={70} height={42} rx={6} fill={PAPER} />
      <rect {...thin} x={-33} y={-19} width={66} height={38} rx={5} fill="url(#hatchSoft)" />
      {/* fan scroll */}
      <circle {...ln} cx={-13} cy={0} r={16} fill={FACE} />
      <circle {...thin} cx={-13} cy={0} r={13.4} />
      {on && <circle cx={-13} cy={0} r={15} fill="url(#tealGlow)" />}
      <g transform={`translate(-13 0) rotate(${hi ? 38 : on ? 16 : 0})`}>
        {[0, 1, 2, 3, 4, 5].map((i) => <path key={i} transform={`rotate(${i * 60})`} {...ln} strokeWidth={0.9} d="M0 0C2 -5 8 -11 12 -8C9 -4 5 -1.5 0 0Z" fill={on ? 'rgba(81,123,120,0.45)' : PAPER} />)}
      </g>
      <circle cx={-13} cy={0} r={3} {...ln} fill={PAPER} /><circle cx={-13} cy={0} r={1} fill={INK} />
      {on && <g stroke={TEAL} strokeWidth={1.1} fill="none" strokeLinecap="round"><path d="M-33 -6q-4 -4 -8 -2M-33 6q-4 4 -8 2" />{hi && <path d="M-34 0q-5 0 -9 0M-33 -11q-3 -5 -7 -4" />}</g>}
      {/* motor */}
      <rect {...ln} x={5} y={-12} width={25} height={24} rx={3} fill={PAPER} />
      {[9, 13, 17, 21, 25].map((x) => <path key={x} d={`M${x} -12V12`} {...thin} />)}
      <path d="M3 0H5" {...ln} strokeWidth={2} />
      <rect x={14} y={-16} width={9} height={4} rx={1} {...ln} fill={INK} />
      {/* run lamp and hand crank */}
      <circle cx={26} cy={-17} r={2.6} {...ln} fill={on ? AMBER : PAPER} />
      {on && <circle cx={26} cy={-17} r={6} fill="url(#glow)" />}
      {hasCrank
        ? <g transform={`translate(-1 30) rotate(${crank ? 50 : 0})`}><circle r={4.2} {...ln} fill={crank ? AMBER : PAPER} /><path d="M0 0H10" {...ln} strokeWidth={1.8} /><circle cx={10.5} r={2} {...ln} fill={PAPER} /></g>
        : <g><path d="M-6 21v5l5 0" {...ln} strokeWidth={1.3} /><circle cx={-1} cy={26} r={1.8} {...ln} fill={PAPER} /></g>}
      {drive && drive.electric && drive.speeds === 3 && [1, 2, 3].map((i) => <circle key={i} cx={12 + i * 5} cy={17} r={1.5} {...ln} strokeWidth={0.7} fill={lvl >= i ? AMBER : PAPER} />)}
      {[[-31, -17], [31, -17], [-31, 17], [31, 17]].map(([x, y], i) => <Bolt key={i} x={x} y={y} r={1} />)}
    </g>
  );
}

/* -------------------------------------------------------------- filter unit */
export function FilterUnit({ si }: SymProps) {
  const on = si === 1;
  return (
    <g>
      <ellipse cx={2} cy={27} rx={17} ry={4} {...shadow} />
      {/* inlet and outlet stubs */}
      <rect {...ln} x={-28} y={-13} width={14} height={8} fill={PAPER} /><Flange x={-31} y={-16} w={4} h={14} />
      <rect {...ln} x={14} y={8} width={14} height={8} fill={PAPER} /><Flange x={27} y={5} w={4} h={14} />
      {!on && <g><rect x={-34} y={-14} width={3} height={12} fill={INK} /><rect x={31} y={6} width={3} height={12} fill={INK} /></g>}
      {on && <g stroke={TEAL} strokeWidth={1.3} fill="none" strokeLinecap="round"><path d="M-26 -9H-17M-19 -12L-16 -9L-19 -6" /><path d="M17 12H26M23 9L26 12L23 15" /></g>}
      {/* canister */}
      <rect {...ln} x={-14} y={-24} width={28} height={50} rx={7} fill={PAPER} />
      <rect x={-12} y={-22} width={24} height={46} rx={5.5} fill="url(#hatchSoft)" />
      <path d="M-8 -20V22" stroke={PAPER} strokeWidth={2.4} opacity={0.8} />
      {[-15, -3, 9, 19].map((y) => <rect key={y} {...ln} x={-15.4} y={y - 1.7} width={30.8} height={3.4} rx={1.2} fill={on ? 'rgba(81,123,120,0.42)' : PAPER} />)}
      {/* cap with hand wheel */}
      <rect {...ln} x={-9} y={-30} width={18} height={7} rx={2.5} fill={PAPER} />
      <g transform="translate(0 -30)"><circle {...ln} r={5} fill={PAPER} />{[0, 60, 120].map((a) => <path key={a} d={`M${Math.cos(rad(a)) * 5} ${Math.sin(rad(a)) * 5}L${-Math.cos(rad(a)) * 5} ${-Math.sin(rad(a)) * 5}`} {...thin} />)}</g>
      {/* changeover lever */}
      <circle cx={14} cy={26} r={2.4} {...ln} fill={INK} />
      <g transform={`translate(14 26) rotate(${on ? -80 : -8})`}><path d="M0 0H15" {...ln} strokeWidth={2} /><circle cx={15} cy={0} r={2.2} {...ln} fill={PAPER} /></g>
      <path d="M14 27 A15 15 0 0 0 4 12" {...thin} strokeDasharray="1.5 2" opacity={0.6} />
      <text x={-3} y={-5} fontFamily="ui-monospace,monospace" fontSize={5.6} fill={INK} opacity={0.7} textAnchor="middle" transform="rotate(-90 -3 -5)">FILTER</text>
    </g>
  );
}

/* -------------------------------------------------------------------- valve */
export function Valve({ si }: SymProps) {
  const open = si === 1;
  return (
    <g>
      <rect x={-21} y={-3} width={46} height={11} rx={2} {...shadow} />
      {/* pipe run */}
      <rect {...ln} x={-23} y={-5.5} width={46} height={11} fill={PAPER} />
      <path d="M-23 -2.5H23M-23 2.5H23" {...hair} />
      <Flange x={-14.5} y={-9} w={3.6} h={18} /><Flange x={10.9} y={-9} w={3.6} h={18} />
      {open
        ? <g stroke={TEAL} strokeWidth={1.2} fill="none" strokeLinecap="round"><path d="M-21 0H-16M-18 -2L-16 0L-18 2" /><path d="M16 0H21M19 -2L21 0L19 2" /></g>
        : <g><rect x={-20} y={-5} width={4} height={10} fill={INK} /><rect x={16} y={-5} width={4} height={10} fill={INK} /></g>}
      {/* bonnet and hand wheel seen from above */}
      <circle {...ln} r={8.4} fill={STEEL} />
      <g transform={`rotate(${open ? 0 : 45})`}>
        <circle {...ln} r={12} fill="none" strokeWidth={1.8} />
        <circle {...thin} r={10.4} />
        {[0, 90].map((a) => <path key={a} d={`M${Math.cos(rad(a)) * 10.4} ${Math.sin(rad(a)) * 10.4}L${-Math.cos(rad(a)) * 10.4} ${-Math.sin(rad(a)) * 10.4}`} {...ln} strokeWidth={1.2} />)}
        <rect x={10.6} y={-2} width={3.2} height={4} rx={1} fill={INK} />
      </g>
      <circle r={3} {...ln} fill={open ? PAPER : INK} />
      {open && <circle r={1.1} fill={INK} />}
    </g>
  );
}

/* ------------------------------------------------------------------- damper */
const BLADE: Record<string, true> = { closed: true, quarter: true, half: true, threeq: true, open: true };
export function Damper({ si, n, sid, steps }: SymProps) {
  // Butterfly damper: a round bore with a disc on a shaft. Closed = disc across the bore, half = turned, open = edge-on.
  const grad = steps === 5 || (sid && sid in BLADE);
  const ang = bladeAngle(sid);
  const k = grad ? Math.max(0.06, Math.cos(rad(ang))) : [1, 0.5, 0.06][Math.min(si, 2)] ?? 1;
  const lev = grad ? ang - 45 : [-52, 0, 52][Math.min(si, 2)] ?? 0;
  void n;
  return (
    <g>
      <rect x={-23} y={-10} width={50} height={26} rx={1.5} {...shadow} />
      <rect {...ln} x={-25} y={-12} width={50} height={24} fill={PAPER} />
      <Flange x={-28} y={-12} w={3.6} h={24} /><Flange x={24.4} y={-12} w={3.6} h={24} />
      {/* bore and disc */}
      <circle {...ln} r={10.6} fill="url(#hatchSoft)" />
      <circle {...thin} r={8.8} fill={PAPER} opacity={0.9} />
      <ellipse {...ln} rx={Math.max(1.1, 8.6 * k)} ry={8.6} fill={STEEL} />
      <path d="M0 -10.6V10.6" {...thin} />
      <circle r={2} {...ln} fill={INK} />
      {/* flow arrows */}
      <g stroke={INK} strokeWidth={0.6} fill="none" opacity={0.45}><path d="M-24 -10.2H-16M-20 -11.8L-16 -10.2L-20 -8.6M16 10.2H24M20 8.6L24 10.2L20 11.8" /></g>
      {/* lever on a three-notch quadrant */}
      <path d="M-14 12L-14 16A14 14 0 0 0 14 16V12" {...thin} />
      {[-52, 0, 52].map((d) => <path key={d} d={`M${Math.sin(rad(d)) * 12} ${12 + (1 - Math.cos(rad(d))) * 4 + 2}l${Math.sin(rad(d)) * 3} 3`} {...ln} strokeWidth={0.8} />)}
      {grad && <text y={-14} textAnchor="middle" fontSize={6.5} fontFamily={SERIF} fill={INK}>{ang}°</text>}
      <g transform={`translate(0 11) rotate(${lev})`}><path d="M0 0V14" {...ln} strokeWidth={1.7} /><circle cy={14.5} r={2} {...ln} fill={PAPER} /></g>
      <circle cy={11} r={1.7} {...ln} fill={INK} />
    </g>
  );
}

/* -------------------------------------------------------------------- gauge */
export function Gauge({ si, n, stateLabel }: SymProps) {
  const span = 240;
  const ang = (i: number) => -210 + (n > 1 ? (span * i) / (n - 1) : span / 2);
  const a = ang(si);
  return (
    <g>
      <circle cx={1.6} cy={2.6} r={18.5} {...shadow} />
      <circle {...ln} r={18.5} fill={STEEL} strokeWidth={1.4} />
      <circle {...thin} r={16.6} fill={FACE} />
      {Array.from({ length: n }, (_, i) => i).map((i) => {
        const t = rad(ang(i));
        return <path key={i} d={`M${Math.cos(t) * 11.6} ${Math.sin(t) * 11.6}L${Math.cos(t) * 15.4} ${Math.sin(t) * 15.4}`} {...ln} strokeWidth={i === si ? 1.9 : 1} />;
      })}
      {Array.from({ length: Math.max(0, (n - 1) * 4 + 1) }, (_, i) => rad(-210 + (span * i) / Math.max(1, (n - 1) * 4))).map((t, i) => <path key={i} d={`M${Math.cos(t) * 13.6} ${Math.sin(t) * 13.6}L${Math.cos(t) * 15.4} ${Math.sin(t) * 15.4}`} {...hair} />)}
      {/* upper zone drawn as hatching so it reads without colour */}
      <path d={`M${Math.cos(rad(ang(n - 1) - 40)) * 9.6} ${Math.sin(rad(ang(n - 1) - 40)) * 9.6}A9.6 9.6 0 0 1 ${Math.cos(rad(ang(n - 1))) * 9.6} ${Math.sin(rad(ang(n - 1))) * 9.6}`} stroke={INK} strokeWidth={2.4} fill="none" strokeDasharray="1 1.4" />
      <g transform={`rotate(${a})`}>
        <path d="M-4 0H12.5" stroke={INK} strokeWidth={1.6} strokeLinecap="round" /><path d="M5 0H12.5" stroke={AMBER} strokeWidth={0.9} />
        <path d="M-4.5 -1.1V1.1" stroke={INK} strokeWidth={2.4} />
      </g>
      <circle r={2.4} {...ln} fill={PAPER} /><circle r={0.8} fill={INK} />
      <path d="M-11 -10A15 15 0 0 1 2 -15" stroke={PAPER} strokeWidth={1.4} fill="none" opacity={0.9} strokeLinecap="round" />
      {/* printed reading under the dial keeps instruments legible at small scale */}
      <rect {...ln} x={-17} y={20} width={34} height={9} rx={1.5} fill={FACE} strokeWidth={0.8} />
      <text x={0} y={27} textAnchor="middle" fontFamily="ui-monospace,monospace" fontSize={6.2} fill={INK}>{stateLabel.slice(0, 9).toUpperCase()}</text>
    </g>
  );
}

/* -------------------------------------------------------- indicator panel */
export function Panel({ si, n, names }: SymProps) {
  const lamps = Math.max(1, n - 1);
  const w = 96, gap = (w - 14) / lamps;
  return (
    <g>
      <Box x={-48} y={-20} w={w} h={40} r={3} />
      <rect x={-45} y={-17} width={90} height={34} rx={2} fill={INK} opacity={0.92} />
      <rect x={-45} y={-17} width={90} height={34} rx={2} fill="url(#hatchFine)" opacity={0.1} />
      {Array.from({ length: lamps }, (_, i) => {
        const cx = -41 + gap * (i + 0.5) + 0;
        const lit = si === i + 1;
        const label = (names?.[i + 1] ?? '').slice(0, 9).toUpperCase();
        return (
          <g key={i}>
            {lit && <circle cx={cx} cy={-3} r={17} fill="url(#glow)" />}
            <circle cx={cx} cy={-4} r={6.6} fill="#3d3a33" stroke={PAPER} strokeWidth={1} />
            <circle cx={cx} cy={-4} r={5} fill={lit ? AMBER : '#55514a'} stroke={lit ? '#FFF1C6' : 'none'} strokeWidth={0.7} />
            {lit ? <path d={`M${cx - 2.4} -5.6q2.4 -2.4 4.8 0`} stroke="#FFF4D2" strokeWidth={1.1} fill="none" strokeLinecap="round" /> : <path d={`M${cx - 3} -4H${cx + 3}`} stroke="#8c867a" strokeWidth={0.8} />}
            <text x={cx} y={12} textAnchor="middle" fontFamily="ui-monospace,monospace" fontSize={6} fill={PAPER} opacity={lit ? 1 : 0.75}>{label}</text>
          </g>
        );
      })}
      {[[-44, -16], [44, -16], [-44, 16], [44, 16]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={0.9} fill={PAPER} />)}
    </g>
  );
}

/* --------------------------------------------------------- electrical cabinet */
export function ElCab({ si }: SymProps) {
  const pos = [-56, 0, 56][Math.min(si, 2)] ?? 0;
  return (
    <g>
      <path d="M-18 -14v-5M-10 -14v-7" stroke={INK} strokeWidth={2.4} />
      <path d="M-18 -14v-5M-10 -14v-7" stroke={PAPER} strokeWidth={1} />
      <Box x={-29} y={-14} w={58} h={28} r={1.6} />
      <path d="M0 -12.3V12.3" {...ln} />
      {[-4, -1, 2].map((y, i) => <path key={i} d={`M-25 ${y - 5 + i * 1}h12`} {...hair} />)}
      {[-26.5, 26.5].map((x) => [-9, 9].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r={1} fill={PAPER} stroke={INK} strokeWidth={0.5} />))}
      {/* warning plate */}
      <path d="M-20 4L-16 -2.6L-12 4Z" {...ln} strokeWidth={0.8} fill={AMBER} /><path d="M-16 -1V1.6M-16 2.6V3" stroke={INK} strokeWidth={0.8} />
      {/* rotary selector with three positions */}
      <g transform="translate(14 0)">
        <circle {...ln} r={8.4} fill={FACE} strokeWidth={0.9} />
        {[-56, 0, 56].map((d, i) => <g key={d}><path d={`M${Math.sin(rad(d)) * 8.8} ${-Math.cos(rad(d)) * 8.8}L${Math.sin(rad(d)) * 11.6} ${-Math.cos(rad(d)) * 11.6}`} {...ln} strokeWidth={i === si ? 1.9 : 1} /></g>)}
        <circle {...ln} r={4.2} fill={PAPER} />
        <g transform={`rotate(${pos})`}><path d="M0 0V-7.2" stroke={INK} strokeWidth={2.6} strokeLinecap="round" /><path d="M0 -2V-6.4" stroke={AMBER} strokeWidth={1} strokeLinecap="round" /></g>
      </g>
      <text x={14} y={-14.6} textAnchor="middle" fontFamily="ui-monospace,monospace" fontSize={0} fill={INK}>.</text>
    </g>
  );
}

/* ------------------------------------------------------------ generator set */
export function Generator({ si }: SymProps) {
  const on = si === 1;
  return (
    <g>
      <rect x={-31} y={-19} width={66} height={44} rx={2} {...shadow} />
      {/* skid */}
      <rect {...ln} x={-33} y={-21} width={66} height={44} rx={2} fill={STEEL} />
      <rect {...thin} x={-31} y={-19} width={62} height={40} fill="url(#hatchSoft)" />
      {[[-29, -17], [29, -17], [-29, 19], [29, 19]].map(([x, y], i) => <Bolt key={i} x={x} y={y} r={1.2} />)}
      {/* engine block with cooling ribs */}
      <rect {...ln} x={-27} y={-13} width={30} height={28} rx={3} fill={PAPER} />
      {[-22, -17, -12, -7, -2].map((x) => <path key={x} d={`M${x} -13V15`} {...thin} />)}
      <rect {...ln} x={-24} y={-17} width={12} height={4} fill={PAPER} /><circle cx={-18} cy={-19} r={1.4} fill={INK} />
      {/* alternator */}
      <rect {...ln} x={3} y={-10} width={26} height={22} rx={5} fill={PAPER} />
      <rect {...thin} x={5} y={-8} width={22} height={18} rx={4} fill="url(#hatch)" opacity={0.6} />
      <circle cx={16} cy={1} r={5.2} {...ln} fill={FACE} /><path d="M12.4 1q1.8 -2.4 3.6 0t3.6 0" {...thin} />
      {/* exhaust and muffler */}
      <path d="M-9 -13V-24H12" {...ln} strokeWidth={2.2} /><rect {...ln} x={12} y={-27} width={12} height={6} rx={3} fill={PAPER} />
      {/* fuel tank */}
      <rect {...ln} x={-27} y={15} width={22} height={7} rx={2.5} fill={PAPER} /><circle cx={-22} cy={18.5} r={1.4} fill={INK} />
      <circle cx={26} cy={17} r={2.5} {...ln} fill={on ? AMBER : PAPER} />
      {on && (
        <g>
          <circle cx={26} cy={17} r={8} fill="url(#glow)" />
          <g stroke={INK} strokeWidth={0.9} fill="none" strokeLinecap="round" opacity={0.7}><path d="M-35 -8q-3 3 0 6M-35 4q-3 3 0 6M37 -6q3 3 0 6M37 5q3 3 0 6" /></g>
          <g {...thin} fill={PAPER} opacity={0.9}><circle cx={26} cy={-33} r={2.2} /><circle cx={30} cy={-38} r={3} /><circle cx={26} cy={-44} r={3.6} /></g>
        </g>
      )}
    </g>
  );
}

/* ------------------------------------------------------------- water container */
export function WaterTank({ si }: SymProps) {
  const open = si === 1;
  return (
    <g>
      <ellipse cx={2} cy={3} rx={22} ry={21} {...shadow} />
      <circle {...ln} r={21} fill={PAPER} strokeWidth={1.4} />
      <circle {...thin} r={18.6} fill="url(#hatchSoft)" />
      {[30, 150, 270].map((d) => <path key={d} d={`M${Math.cos(rad(d)) * 6} ${Math.sin(rad(d)) * 6}L${Math.cos(rad(d)) * 18} ${Math.sin(rad(d)) * 18}`} {...hair} />)}
      <circle cx={-6} cy={-5} r={6.6} {...ln} fill={FACE} /><circle cx={-6} cy={-5} r={4.2} {...thin} /><path d="M-9.4 -5H-2.6" {...ln} strokeWidth={1.4} />
      <path d="M8 -14q5 3 6 10" stroke={TEAL} strokeWidth={1.3} fill="none" strokeLinecap="round" opacity={0.9} />
      <path d="M-14 9h6M-14 12h9" {...hair} />
      {/* tap */}
      <rect {...ln} x={20} y={2} width={10} height={6} rx={1.5} fill={PAPER} />
      <circle cx={31} cy={5} r={2.3} {...ln} fill={PAPER} />
      <g transform="translate(25 2)"><path d={open ? 'M0 0H-0.01' : 'M0 0V-8'} {...ln} strokeWidth={2} /><circle cy={open ? 0 : -8.4} r={2} {...ln} fill={INK} /></g>
      {open && <g><path d="M33 8v4M33 14v3" stroke={TEAL} strokeWidth={1.4} strokeLinecap="round" /><path d="M30.6 -1l5.6 -3" {...ln} strokeWidth={2} /><circle cx={36.6} cy={-4.4} r={2} {...ln} fill={INK} /></g>}
    </g>
  );
}

/* -------------------------------------------------------- sink, floor drain */
export function Sink({ si }: SymProps) {
  const on = si === 1;
  return (
    <g>
      <rect x={-20} y={-17} width={44} height={40} rx={7} {...shadow} />
      <rect {...ln} x={-22} y={-19} width={44} height={40} rx={7} fill={PAPER} />
      <ellipse {...ln} cx={0} cy={3} rx={15} ry={12} fill={FACE} />
      <ellipse {...thin} cx={0} cy={4} rx={11} ry={8} fill="url(#hatchSoft)" />
      <circle cx={0} cy={8} r={1.8} {...ln} fill={INK} />
      {/* tap on the back edge, water inlet above */}
      <path d="M-14 -22V-14" {...ln} strokeWidth={2.2} />
      <path d="M-14 -14Q-14 -9 -9 -9H-3" {...ln} strokeWidth={2} />
      <circle cx={-18} cy={-14} r={2.2} {...ln} fill={on ? AMBER : PAPER} />
      {on && <path d="M-3 -9V1" stroke={TEAL} strokeWidth={1.4} strokeDasharray="2 2" />}
    </g>
  );
}
export function FloorDrain({ trap }: SymProps) {
  return (
    <g>
      <rect x={-15} y={-15} width={34} height={34} rx={4} {...shadow} />
      <rect {...ln} x={-17} y={-17} width={34} height={34} rx={4} fill={PAPER} />
      <circle {...ln} r={12} fill={FACE} />
      <circle {...thin} r={9} fill="url(#hatchSoft)" />
      {[-6, -2, 2, 6].map((x) => <path key={x} d={`M${x} -8V8`} {...ln} strokeWidth={0.9} />)}
      {/* trap: water seal drawn as a small U beneath the grate; dashed = ineffective, question mark = unknown */}
      <path d="M-6 13V16Q0 21 6 16V13" {...ln} strokeWidth={1.2} strokeDasharray={trap === 'ineffective' ? '2 2' : undefined} fill={trap === 'intact' ? 'rgba(81,123,120,0.45)' : 'none'} />
      {trap === 'unknown' && <text y={-19.5} textAnchor="middle" fontSize={9} fontWeight={700} fill={INK}>?</text>}
    </g>
  );
}

/* ------------------------------------------------------------------- toilet */
export function Toilet({ si }: SymProps) {
  const open = si === 1;
  return (
    <g>
      <ellipse cx={2} cy={8} rx={14} ry={16} {...shadow} />
      {/* cistern / back box */}
      <rect {...ln} x={-13} y={-22} width={26} height={10} rx={2} fill={PAPER} />
      <path d="M-9 -17H9" {...thin} /><circle cx={0} cy={-17} r={1.6} {...ln} fill={INK} />
      {/* bowl */}
      <ellipse {...ln} cx={0} cy={4} rx={13} ry={16} fill={PAPER} />
      {open ? (
        <g>
          <ellipse {...ln} cx={0} cy={4} rx={9.6} ry={12.6} fill={FACE} />
          <ellipse {...thin} cx={0} cy={5} rx={6} ry={8.4} fill="url(#hatch)" />
          <path d="M-9.6 -9.5Q0 -14.5 9.6 -9.5" {...ln} />
          {/* raised lid seen foreshortened */}
          <path d="M-10 -12L-7 -21H7L10 -12Z" {...ln} fill={PAPER} opacity={0.95} />
        </g>
      ) : (
        <g>
          <ellipse {...ln} cx={0} cy={4} rx={10.6} ry={13.4} fill={STEEL} />
          <ellipse {...thin} cx={0} cy={4} rx={8} ry={10.6} fill="url(#hatchSoft)" />
          <path d="M-3 17.4H3" {...ln} strokeWidth={1.4} />
          <rect x={-6} y={-12.6} width={12} height={2.4} rx={1} {...ln} fill={INK} />
        </g>
      )}
    </g>
  );
}

/* --------------------------------------------------------------------- decor */
export function Duct({ w, h }: { w: number; h: number }) {
  const x = -w / 2, y = -h / 2;
  const joints = Math.max(1, Math.floor(w / 40));
  return (
    <g>
      <rect x={x + 1.5} y={y + 2.5} width={w} height={h} {...shadow} />
      <rect {...ln} x={x} y={y} width={w} height={h} fill={PAPER} />
      <rect {...thin} x={x + 2} y={y + 2.5} width={w - 4} height={h - 5} fill="url(#hatchSoft)" />
      {Array.from({ length: joints + 1 }, (_, i) => <rect key={i} {...ln} x={x + (i * w) / joints - 1.6} y={y - 1.6} width={3.2} height={h + 3.2} rx={0.6} fill={PAPER} />)}
      <path d={`M${x + 8} 0H${x + w - 8}M${x + w - 12} -3L${x + w - 8} 0L${x + w - 12} 3`} stroke={INK} strokeWidth={0.6} fill="none" opacity={0.5} />
    </g>
  );
}
export function PipeRun({ w, h }: { w: number; h: number }) {
  const x = -w / 2;
  const clamps = Math.max(1, Math.floor(w / 30));
  return (
    <g>
      <rect x={x + 1.2} y={-h / 2 + 2} width={w} height={h} {...shadow} />
      <rect {...ln} x={x} y={-h / 2} width={w} height={h} fill={PAPER} />
      <path d={`M${x} ${-h / 6}H${x + w}`} {...hair} />
      {Array.from({ length: clamps }, (_, i) => <rect key={i} {...ln} x={x + ((i + 0.5) * w) / clamps - 2} y={-h / 2 - 1.8} width={4} height={h + 3.6} rx={1} fill={INK} />)}
    </g>
  );
}
export function CableTray({ w, h }: { w: number; h: number }) {
  const x = -w / 2;
  const rungs = Math.floor(w / 9);
  return (
    <g>
      <rect x={x + 1.2} y={-h / 2 + 1.6} width={w} height={h} {...shadow} />
      <path d={`M${x} ${-h / 2}H${x + w}M${x} ${h / 2}H${x + w}`} {...ln} strokeWidth={1.5} />
      {Array.from({ length: rungs + 1 }, (_, i) => <path key={i} d={`M${x + (i * w) / rungs} ${-h / 2}V${h / 2}`} {...thin} />)}
      <path d={`M${x + 2} -2H${x + w - 2}M${x + 2} 2H${x + w - 2}`} stroke={INK} strokeWidth={1.6} opacity={0.7} strokeDasharray="14 2" />
    </g>
  );
}
export function FuelCan() {
  return (
    <g>
      <rect x={-9} y={-11} width={20} height={26} rx={2.5} {...shadow} />
      <rect {...ln} x={-10} y={-13} width={20} height={26} rx={2.5} fill={PAPER} />
      <rect {...thin} x={-7.6} y={-10.6} width={15.2} height={21.2} rx={1.6} fill="url(#hatchSoft)" />
      <path d="M-5 -2L5 8M5 -2L-5 8" {...thin} />
      <path d="M-5 -13v-3h6v3" {...ln} /><circle cx={6} cy={-15} r={1.6} {...ln} fill={INK} />
    </g>
  );
}

/* ------------------------------------------------------------ gas-tight door
 * Lighter than the pressure door: thin leaf, gasket loop along the frame, two lever latches. */
export function GDoor({ si }: SymProps) {
  const open = si === 1;
  const Leaf = () => (
    <g>
      <rect x={1.2} y={-2.6} width={60} height={6.4} rx={1} {...shadow} />
      <rect {...ln} x={0} y={-3.4} width={60} height={6.8} rx={1} fill={FACE} />
      <path d="M3 -1.6H57M3 1.6H57" {...hair} strokeDasharray="1.5 1.5" />
      <rect {...thin} x={24} y={-2.2} width={12} height={4.4} fill={PAPER} />
    </g>
  );
  return (
    <g>
      {[-1, 1].map((s) => (
        <g key={s}>
          <rect {...ln} x={s < 0 ? -35 : 29} y={-7} width={6} height={14} fill="url(#hatch)" />
          <rect {...ln} x={s < 0 ? -35 : 29} y={-7} width={6} height={14} fill={PAPER} opacity={0.5} />
        </g>
      ))}
      {/* gasket seat in the frame, drawn as a teal strip */}
      <path d="M-29 0H29" stroke={TEAL} strokeWidth={2.6} opacity={open ? 0.25 : 0.85} strokeLinecap="round" />
      {open ? (
        <g>
          <path d="M30 0A60 60 0 0 0 -30 -60" {...thin} strokeDasharray="3 3" />
          <g transform="translate(-30 0) rotate(-90)"><Leaf /></g>
          <circle cx={-30} cy={0} r={2.2} {...ln} fill={INK} />
        </g>
      ) : (
        <g>
          <g transform="translate(-30 0)"><Leaf /></g>
          {[-14, 14].map((x) => (
            <g key={x} transform={`translate(${x} 0)`}><circle r={2.4} {...ln} fill={PAPER} /><path d="M0 0L7 -6" {...ln} strokeWidth={1.8} /><circle cx={7} cy={-6} r={1.3} fill={INK} /></g>
          ))}
          <circle cx={-30} cy={0} r={2} {...ln} fill={INK} />
          <path d="M30 0A60 60 0 0 0 -30 -60" {...thin} strokeDasharray="1 4" opacity={0.4} />
        </g>
      )}
    </g>
  );
}

/* ------------------------------------------------------------- escape hatch */
export function PEsc({ si }: SymProps) {
  const open = si === 1;
  return (
    <g>
      <Box x={-23} y={-23} w={46} h={46} r={2} />
      <circle {...ln} r={17} fill={open ? INK : STEEL} />
      {open ? (
        <g>
          <path d="M-7 -15V15M7 -15V15" stroke={PAPER} strokeWidth={1.6} />
          {[-10, -3, 4, 11].map((y) => <path key={y} d={`M-7 ${y}H7`} stroke={PAPER} strokeWidth={1.4} />)}
          <path d="M-15 -15A21 21 0 0 1 15 -15" {...ln} strokeDasharray="3 2" />
        </g>
      ) : (
        <g>
          <circle {...thin} r={13} />
          <path d="M-13 0H13M0 -13V13" {...ln} strokeWidth={1.2} />
          <circle r={4} {...ln} fill={PAPER} /><path d="M0 0L9 -3" {...ln} strokeWidth={2.2} />
          {[0, 90, 180, 270].map((a) => <circle key={a} cx={Math.cos(rad(a + 45)) * 15} cy={Math.sin(rad(a + 45)) * 15} r={1.2} fill={INK} />)}
        </g>
      )}
      {/* green-style exit arrow plate, drawn in teal so it reads as an exit route */}
      <rect x={-8} y={19} width={16} height={7} rx={1} fill={TEAL} stroke={INK} strokeWidth={0.6} transform="translate(0 -1)" />
      <path d="M-4 22.5H4M1 20L4 22.5L1 25" stroke={PAPER} strokeWidth={1} fill="none" />
    </g>
  );
}

/* ------------------------------------------- supply-water and sewer valves */
function BandValve({ si, band }: { si: number; band: string }) {
  const open = si === 1;
  return (
    <g>
      <rect x={-21} y={-3} width={46} height={11} rx={2} {...shadow} />
      <rect {...ln} x={-23} y={-5.5} width={46} height={11} fill={PAPER} />
      <rect x={-23} y={-5.5} width={9} height={11} fill={band} stroke={INK} strokeWidth={0.6} />
      <rect x={14} y={-5.5} width={9} height={11} fill={band} stroke={INK} strokeWidth={0.6} />
      <Flange x={-14.5} y={-9} w={3.6} h={18} /><Flange x={10.9} y={-9} w={3.6} h={18} />
      <circle {...ln} r={8} fill={STEEL} />
      <g transform={`rotate(${open ? 0 : 45})`}>
        <circle {...ln} r={11.5} fill="none" strokeWidth={1.8} />
        <path d="M-11 0H11M0 -11V11" {...ln} strokeWidth={1.2} />
      </g>
      <circle r={2.6} {...ln} fill={open ? PAPER : INK} />
    </g>
  );
}
export const WValve = ({ si }: SymProps) => <BandValve si={si} band="#8FB4C8" />;
/** Sewer valve: flap seen from above instead of a hand wheel, brown band. */
export function SValve({ si }: SymProps) {
  const open = si === 1;
  return (
    <g>
      <rect x={-21} y={-3} width={46} height={11} rx={2} {...shadow} />
      <rect {...ln} x={-23} y={-5.5} width={46} height={11} fill={PAPER} />
      <rect x={-23} y={-5.5} width={9} height={11} fill="#B79468" stroke={INK} strokeWidth={0.6} />
      <rect x={14} y={-5.5} width={9} height={11} fill="#B79468" stroke={INK} strokeWidth={0.6} />
      <rect {...ln} x={-9} y={-11} width={18} height={22} rx={3} fill={STEEL} />
      <path d={open ? 'M-5 0H5' : 'M0 -7V7'} {...ln} strokeWidth={3} />
      <path d={open ? 'M-5 -7L-5 7' : 'M-6 -3H6'} {...thin} />
      <rect x={-3} y={-14} width={6} height={4} fill={INK} />
    </g>
  );
}

/* ------------------------------------------------------------ line cabinet (linjakaappi)
 * Steel wall cabinet with two doors, hinges, a lock, louvres, a nameplate and the civil protection sign
 * (blue triangle on an orange square). si = 0: closed. si = 1: doors swung open on a pinned line card and terminals.
 * The sign is the generally recognised civil protection symbol; no certification or approval mark is shown. */
const SAGE = '#D3D9CB', SAGE_D = '#B7C0B0', ORANGE = '#F08A00', BLUE = '#0E4C9C';

/** Civil protection / VSS sign: orange square with a blue equilateral triangle. */
export function VssSign({ s = 14 }: { s?: number }) {
  const h = s / 2, t = s * 0.3;
  return (
    <g>
      <rect x={-h} y={-h} width={s} height={s} rx={s * 0.08} fill={ORANGE} stroke={INK} strokeWidth={0.6} />
      <path d={`M0 ${-t * 1.05}L${t * 1.05} ${t * 0.8}H${-t * 1.05}Z`} fill={BLUE} stroke={BLUE} strokeWidth={0.4} strokeLinejoin="round" />
    </g>
  );
}

export function LinjaKaappi({ si }: SymProps) {
  const open = si === 1;
  return (
    <g>
      {/* body */}
      <rect x={-31} y={-20} width={66} height={46} rx={2.5} {...shadow} />
      <rect {...ln} x={-33} y={-23} width={66} height={46} rx={2.5} fill={open ? '#6E7468' : SAGE} />
      {open ? (
        <g>
          {/* interior: pinned line card, terminal rail with tag plates */}
          <rect {...thin} x={-29} y={-19} width={58} height={38} fill="#4C5148" />
          <rect {...thin} x={-25} y={-17} width={26} height={22} fill={PAPER} />
          {[-13, -9, -5, -1, 3].map((y) => <path key={y} d={`M-23 ${y}H-3`} {...hair} />)}
          <path d="M-23 -15H-9" stroke={INK} strokeWidth={1} />
          <rect {...thin} x={5} y={-17} width={20} height={8} fill="#2E322B" />
          {[8, 12.5, 17, 21.5].map((x, i) => <circle key={x} cx={x} cy={-13} r={1.5} fill={i === 1 ? AMBER : '#F2EAD3'} stroke={INK} strokeWidth={0.3} />)}
          <path d="M-27 11H27" stroke="#2E322B" strokeWidth={4} />
          {[-22, -15, -8, -1, 6, 13, 20].map((x, i) => <rect key={x} x={x - 2.4} y={8.6} width={4.8} height={5.6} fill={i % 3 === 0 ? '#DDB155' : '#E9E1CB'} stroke={INK} strokeWidth={0.35} />)}
          <path d="M-27 17H27" {...hair} />
          {/* open doors, foreshortened */}
          <path {...ln} d="M-33 -23L-47 -19V19L-33 23Z" fill={SAGE} />
          <path {...thin} d="M-36 -19L-44 -16.5V16.5L-36 19Z" />
          <g transform="translate(-41 -8) scale(0.5 0.7)"><VssSign s={14} /></g>
          <path {...ln} d="M33 -23L47 -19V19L33 23Z" fill={SAGE} />
          <path {...thin} d="M36 -19L44 -16.5V16.5L36 19Z" />
          <path d="M42 -2V8" stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
          {[-14, 14].map((y) => <rect key={y} x={-34} y={y - 2} width={2.4} height={4} fill={INK} />)}
          {[-14, 14].map((y) => <rect key={y} x={31.6} y={y - 2} width={2.4} height={4} fill={INK} />)}
        </g>
      ) : (
        <g>
          {/* doors */}
          <rect {...thin} x={-30.5} y={-20.5} width={30} height={41} fill={SAGE} />
          <rect {...thin} x={0.5} y={-20.5} width={30} height={41} fill={SAGE} />
          <rect {...hair} x={-28} y={-18} width={25} height={36} />
          <rect {...hair} x={3} y={-18} width={25} height={36} />
          {/* louvres */}
          {[0, 1, 2, 3].map((i) => <path key={'l' + i} d={`M-26 ${9 + i * 2.4}H-6M5 ${9 + i * 2.4}H25`} stroke={SAGE_D} strokeWidth={1} />)}
          {[0, 1, 2, 3].map((i) => <path key={'m' + i} d={`M-26 ${9.9 + i * 2.4}H-6M5 ${9.9 + i * 2.4}H25`} stroke={INK} strokeWidth={0.25} opacity={0.5} />)}
          {/* hinges */}
          {[-14, 14].map((y) => <g key={y}><rect x={-34} y={y - 2.4} width={3.4} height={4.8} rx={0.8} fill={INK} /><rect x={30.6} y={y - 2.4} width={3.4} height={4.8} rx={0.8} fill={INK} /></g>)}
          {/* handle and lock */}
          <rect {...ln} x={-3.4} y={-4.5} width={2.6} height={13} rx={1.1} fill="#EDE6D2" />
          <circle {...ln} cx={5} cy={2} r={2.3} fill="#EDE6D2" /><path d="M5 0.8V3.2" {...thin} />
          {/* civil protection sign and nameplate */}
          <g transform="translate(-16 -9.5)"><VssSign s={15} /></g>
          <rect {...thin} x={5} y={-17} width={21} height={10.5} fill="#F7F1DD" />
          <text x={15.5} y={-11.6} textAnchor="middle" fontFamily="ui-monospace,monospace" fontWeight={700} fontSize={3.5} fill={INK}>LINJAKAAPPI</text>
          <text x={15.5} y={-8.2} textAnchor="middle" fontFamily="ui-monospace,monospace" fontSize={3.6} fill={INK} opacity={0.8}>VSS · LK</text>
          {[-27, 27].map((x) => [-17.5, 17.5].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r={0.7} fill={INK} opacity={0.6} />))}
        </g>
      )}
    </g>
  );
}
