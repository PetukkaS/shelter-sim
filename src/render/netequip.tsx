// Illustrated symbols of the v1.2 connected equipment. Every model is fictional. Local origin = object centre,
// ports sit where src/engine/kinds.ts says: flanges are drawn exactly at those points.
import { AMBER, INK, PAPER, TEAL } from './palette';
import { Bolt, Flange, hair, ln, shadow, thin } from './art';
import type { SymProps } from './art';
import type { Pass } from './art';

const rad = (deg: number) => (deg * Math.PI) / 180;
const FACE = '#FFFBEF';
const STEEL = '#E7DEC9';

export function IvUnit({ si }: SymProps) {
  const on = si > 0;
  return (
    <g>
      <rect x={-36} y={-20} width={76} height={44} rx={5} {...shadow} />
      <Flange x={-43} y={-12} w={5} h={24} /><Flange x={38} y={-12} w={5} h={24} />
      <rect {...ln} x={-38} y={-22} width={76} height={44} rx={5} fill={PAPER} />
      <rect {...thin} x={-36} y={-20} width={72} height={40} rx={4} fill="url(#hatchSoft)" />
      <circle {...ln} cx={-14} cy={0} r={15} fill={FACE} />
      <circle {...thin} cx={-14} cy={0} r={12.4} />
      <g transform={`translate(-14 0) rotate(${on ? 24 : 0})`}>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => <path key={i} transform={`rotate(${i * 51.4})`} {...ln} strokeWidth={0.9} d="M0 0C2 -5 8 -10 11 -7C8 -3 4 -1.5 0 0Z" fill={on ? 'rgba(81,123,120,0.4)' : PAPER} />)}
      </g>
      <circle cx={-14} cy={0} r={2.6} {...ln} fill={PAPER} />
      {on && <g stroke={TEAL} strokeWidth={1.1} fill="none" strokeLinecap="round"><path d="M-37 -6q-4 -3 -9 -1M-37 6q-4 3 -9 1" /></g>}
      <rect {...ln} x={8} y={-13} width={24} height={26} rx={3} fill={FACE} />
      <text x={20} y={2} textAnchor="middle" fontFamily="ui-monospace,monospace" fontSize={9} fontWeight={700} fill={INK}>IV</text>
      <path d="M11 8H29" {...thin} />
      <circle cx={30} cy={-17} r={2.6} {...ln} fill={on ? AMBER : PAPER} />
      {on && <circle cx={30} cy={-17} r={6} fill="url(#glow)" />}
      {[[-34, -18], [34, -18], [-34, 18], [34, 18]].map(([x, y], i) => <Bolt key={i} x={x} y={y} r={1} />)}
    </g>
  );
}

export function Diverter({ si }: SymProps) {
  const toB = si === 1;
  const act = toB ? 14 : -14, idle = -act;
  return (
    <g>
      <rect x={-23} y={-17} width={48} height={38} rx={4} {...shadow} />
      <Flange x={-35} y={-6} w={5} h={12} /><Flange x={30} y={-20} w={5} h={12} /><Flange x={30} y={8} w={5} h={12} />
      <path d="M-30 0H-24M24 -14H30M24 14H30" {...ln} strokeWidth={5} stroke={STEEL} />
      <rect {...ln} x={-25} y={-19} width={50} height={38} rx={4} fill={PAPER} />
      <rect {...thin} x={-23} y={-17} width={46} height={34} rx={3} fill="url(#hatchSoft)" />
      {/* active path (teal) and blocked branch (bar) */}
      <path d={`M-24 0H-8Q0 0 4 ${act / 2}T14 ${act}H24`} {...ln} stroke={TEAL} strokeWidth={2.6} />
      <path d={`M14 ${idle}H24`} {...ln} strokeDasharray="2 2.5" opacity={0.7} />
      <path d={`M10 ${idle - 4}V${idle + 4}`} {...ln} strokeWidth={2.4} />
      <circle cx={-8} cy={0} r={5} {...ln} fill={FACE} />
      <g transform={`translate(-8 0) rotate(${toB ? 35 : -35})`}><path d="M0 0L9 0" {...ln} strokeWidth={1.8} /></g>
      <text x={-30} y={-9} fontFamily="ui-monospace,monospace" fontSize={6.4} fontWeight={700} fill={INK} textAnchor="middle">C</text>
      <text x={34} y={-23} fontFamily="ui-monospace,monospace" fontSize={6.4} fontWeight={700} fill={INK} textAnchor="middle">A</text>
      <text x={34} y={31} fontFamily="ui-monospace,monospace" fontSize={6.4} fontWeight={700} fill={INK} textAnchor="middle">B</text>
    </g>
  );
}

/** Wall grille seen from above. The wall runs along x through y = 0, the duct side is -y. `dirOut`: air leaves the duct toward +y. */
function Grille({ dirOut, band, hood }: { dirOut: boolean; band?: string; hood?: boolean }) {
  return (
    <g>
      <rect x={-17} y={-1} width={36} height={13} rx={1.5} {...shadow} />
      <rect {...ln} x={-18} y={-3} width={36} height={14} fill={PAPER} />
      <rect x={-18} y={-3} width={36} height={14} fill="url(#hatch)" opacity={0.55} />
      {[-12, -6, 0, 6, 12].map((x) => <path key={x} d={`M${x} 0L${x + 3} 8`} {...thin} />)}
      {hood && <path d="M-20 12H20" {...ln} strokeWidth={2.2} />}
      {band && <rect x={-18} y={-3} width={36} height={4} fill={band} stroke={INK} strokeWidth={0.5} />}
      <path d="M-5 -3V-12H5V-3" {...ln} fill={STEEL} />
      <Flange x={-7} y={-16} w={14} h={4} />
      <g stroke={TEAL} strokeWidth={1.3} fill="none" strokeLinecap="round">
        {dirOut ? <path d="M0 -12V-4M-2.5 -6.5L0 -4L2.5 -6.5" /> : <path d="M0 -4V-12M-2.5 -9.5L0 -12L2.5 -9.5" />}
      </g>
    </g>
  );
}
export const Intake = (_p: SymProps) => <Grille dirOut={false} />; // eslint-disable-line @typescript-eslint/no-unused-vars
export const Outlet = (_p: SymProps) => <Grille dirOut hood />; // eslint-disable-line @typescript-eslint/no-unused-vars
export const WMain = (_p: SymProps) => <Grille dirOut={false} band="#8FB4C8" />; // eslint-disable-line @typescript-eslint/no-unused-vars
export const SOut = (_p: SymProps) => <Grille dirOut band="#B79468" hood />; // eslint-disable-line @typescript-eslint/no-unused-vars

function Terminal({ side, into }: { side: -1 | 1; into: boolean }) {
  return (
    <g>
      <rect x={-17} y={-11} width={40} height={26} rx={3} {...shadow} />
      <path d={`M${side * 24} 0H${side * 14}`} {...ln} strokeWidth={5} stroke={STEEL} />
      <Flange x={side < 0 ? -29 : 24} y={-6} w={5} h={12} />
      <rect {...ln} x={-20} y={-13} width={40} height={26} rx={3} fill={PAPER} />
      <rect {...thin} x={-18} y={-11} width={36} height={22} rx={2} fill="url(#hatchSoft)" />
      {[10, 6.5, 3].map((r) => <circle key={r} {...thin} r={r} fill="none" />)}
      <circle r={1.4} fill={INK} />
      <path d="M-11 0H11M0 -11V11" {...hair} />
      <g stroke={TEAL} strokeWidth={1.2} fill="none" strokeLinecap="round">
        {into ? <path d="M-30 -9h-0" /> : null}
      </g>
    </g>
  );
}
export const Diffuser = (_p: SymProps) => <Terminal side={-1} into />; // eslint-disable-line @typescript-eslint/no-unused-vars
export const ExhIn = (_p: SymProps) => <Terminal side={1} into={false} />; // eslint-disable-line @typescript-eslint/no-unused-vars

/** Wall-mounted relief and closure devices. Spring = relief capability, hinged flap = reverse-event closure. */
/** Direction marks of a standalone wall device: front (body-facing) is -y, back is +y. Drawn in every view. */
export function WallMark({ pass, line }: { pass: Pass | null; line?: boolean }) {
  const col = line ? INK : TEAL;
  const arrow = (dir: 1 | -1, x: number) => <path key={x} d={`M${x} ${dir > 0 ? -6 : 6}V${dir > 0 ? 6 : -6}M${x - 2.4} ${dir > 0 ? 3.4 : -3.4}L${x} ${dir > 0 ? 6 : -6}L${x + 2.4} ${dir > 0 ? 3.4 : -3.4}`} />;
  return (
    <g data-wallmark={pass ?? 'none'} transform="translate(0 4)">
      {pass === null ? <text x={27} y={3} fontFamily="ui-monospace,monospace" fontSize={9} fontWeight={700} fill="#b4452f">?</text> : (
        <g stroke={col} strokeWidth={1.3} fill="none" strokeLinecap="round" strokeLinejoin="round">
          {pass === 'f2b' && arrow(1, 27)}{pass === 'b2f' && arrow(-1, 27)}{pass === 'both' && <>{arrow(1, 25)}{arrow(-1, 30)}</>}
        </g>
      )}
      <circle cx={-27} cy={-9} r={1.8} fill={INK} stroke="none"><title>front</title></circle>
    </g>
  );
}

function DeviceBody({ relief, closure, dev, wall }: { relief: boolean; closure: boolean; dev?: SymProps['dev']; wall?: SymProps['wall'] }) {
  const phase = dev?.phase ?? 'open';
  const flapAng = closure ? (phase === 'open' ? -50 : phase === 'closing' ? -50 + 50 * (dev?.progress ?? 0) : 0) : -50;
  const ringCol = phase === 'closed' ? '#b4452f' : phase === 'closing' ? AMBER : phase === 'residual' ? AMBER : TEAL;
  return (
    <g>
      <rect x={-19} y={-2} width={40} height={16} rx={2} {...shadow} />
      <rect {...ln} x={-20} y={-4} width={40} height={16} rx={2} fill={PAPER} />
      <rect {...thin} x={-18} y={-2} width={36} height={12} fill="url(#hatchSoft)" />
      {!wall && <path d="M-6 -4V-13H6V-4" {...ln} fill={STEEL} />}
      {!wall && <Flange x={-8} y={-17} w={16} h={4} />}
      {wall && <path d="M-20 -4V-8M20 -4V-8" {...ln} strokeWidth={2.4} />}
      {wall && <WallMark pass={wall.pass} />}
      {relief && (
        <g>
          <path d="M-14 8C-12 4 -10 12 -8 8S-4 4 -2 8" {...ln} strokeWidth={0.9} />
          <path d="M-2 8H2" {...ln} strokeWidth={0.9} />
          <text x={-11} y={1.6} fontFamily="ui-monospace,monospace" fontSize={5} fontWeight={700} fill={INK}>P</text>
        </g>
      )}
      {closure && (
        <g transform="translate(10 8)">
          <circle r={1.4} fill={INK} />
          <g transform={`rotate(${flapAng})`}><path d="M0 0H-9" {...ln} strokeWidth={1.8} /></g>
          <path d="M-9 0A9 9 0 0 1 -6 -6" {...hair} />
        </g>
      )}
      <circle cx={0} cy={-8} r={2.2} {...ln} fill={ringCol} />
      <path d="M0 14V19M-2 17L0 19L2 17" {...ln} stroke={INK} strokeWidth={0.9} />
    </g>
  );
}
export const Relief = (p: SymProps) => <DeviceBody relief closure={false} dev={p.dev} wall={p.wall} />;
export const Backflow = (p: SymProps) => <DeviceBody relief={false} closure dev={p.dev} wall={p.wall} />;
export const ReliefClosure = (p: SymProps) => <DeviceBody relief closure dev={p.dev} wall={p.wall} />;

/** Plain controllable wall vent: a louvre in a frame, blades turn flat when closed. */
export function WallVent({ si, wall }: SymProps) {
  const open = si === 1;
  return (
    <g>
      <rect x={-19} y={-2} width={40} height={16} rx={2} {...shadow} />
      <rect {...ln} x={-20} y={-4} width={40} height={16} rx={2} fill={PAPER} />
      <rect {...thin} x={-18} y={-2} width={36} height={12} fill="url(#hatchSoft)" />
      {[-12, -6, 0, 6, 12].map((x) => <path key={x} d={open ? `M${x} -1L${x} 9` : `M${x - 3} 4H${x + 3}`} {...ln} strokeWidth={1.2} />)}
      {!wall && <path d="M-20 -4V-8M20 -4V-8" {...ln} strokeWidth={2.4} />}
      <path d="M-20 -4V-8M20 -4V-8" {...ln} strokeWidth={2.4} />
      <WallMark pass={wall?.pass ?? 'both'} />
      <circle cx={0} cy={-8} r={2.2} {...ln} fill={open ? TEAL : '#b4452f'} />
    </g>
  );
}
void rad;
