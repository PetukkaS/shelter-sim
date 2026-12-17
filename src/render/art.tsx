import type { ReactNode } from 'react';
import { INK, PAPER } from './palette';

/** Shared stroke vocabulary: heavy outline, fine detail line, soft contact shadow. */
export const ln = { stroke: INK, strokeWidth: 1.1, fill: 'none', strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
export const thin = { ...ln, strokeWidth: 0.65 } as const;
export const hair = { ...ln, strokeWidth: 0.4 } as const;
export const shadow = { fill: INK, opacity: 0.16 } as const;

/** Double-outlined rectangle with contact shadow. */
export function Box({ x, y, w, h, r = 2.5, fill = PAPER, inset = 1.7 }: { x: number; y: number; w: number; h: number; r?: number; fill?: string; inset?: number }) {
  return (
    <g>
      <rect x={x + 1.6} y={y + 2.4} width={w} height={h} rx={r} {...shadow} />
      <rect x={x + 3} y={y + 4} width={w} height={h} rx={r} {...shadow} opacity={0.07} />
      <rect {...ln} x={x} y={y} width={w} height={h} rx={r} fill={fill} />
      <rect x={x + inset} y={y + inset} width={w - inset * 2} height={h - inset * 2} rx={Math.max(0, r - 1)} {...thin} />
    </g>
  );
}

export const Bolt = ({ x, y, r = 1.1 }: { x: number; y: number; r?: number }) => (
  <g><circle cx={x} cy={y} r={r} fill={PAPER} stroke={INK} strokeWidth={0.5} /><path d={`M${x - r * 0.6} ${y}H${x + r * 0.6}`} stroke={INK} strokeWidth={0.35} /></g>
);

export const Flange = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => {
  const k = Math.max(2, Math.floor(h / 6));
  return (
    <g>
      <rect {...ln} x={x} y={y} width={w} height={h} rx={0.8} fill={PAPER} />
      {Array.from({ length: k }, (_, i) => <Bolt key={i} x={x + w / 2} y={y + ((i + 0.5) * h) / k} r={0.8} />)}
    </g>
  );
};

/** `dev` carries the time-dependent state of a wall-mounted relief or closure device (phase and closure progress). */
export type SymProps = { si: number; n: number; len?: number; lang: 'fi' | 'en'; stateLabel: string; names?: string[]; dev?: { phase: 'open' | 'closing' | 'closed' | 'residual'; progress: number };
  /** Standalone wall device (no duct): which way air may pass. f2b = from the front (body-facing, -y) to the back (+y). null = unresolved wall. */
  wall?: { pass: 'f2b' | 'b2f' | 'both' | null };
  /** Current state id, and the blower drive (crank, speeds) or damper step count, for symbols that show them. */
  trap?: 'intact' | 'ineffective' | 'unknown';
  sid?: string; drive?: { electric: boolean; manual: boolean; speeds: 1 | 2 | 3 }; steps?: 3 | 5 };
export type Pass = 'f2b' | 'b2f' | 'both';
export type Wrap = (p: { children: ReactNode }) => ReactNode;
