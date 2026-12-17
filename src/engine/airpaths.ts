/**
 * Illustrative air leakage through water and sewer connections (see docs/SIMULATION.md). Liquid connectivity, fixture
 * usability and atmospheric communication are different things: only an explicit air path counts here.
 */
import { CONTROL_KINDS } from './kinds';
import type { analyse } from './network';
import type { Layout } from './types';

export function airPathLeak(l: Layout, an: ReturnType<typeof analyse>, _p: number): number {
  let g = 0;
  for (const pen of an.penetrations) {
    const c = l.controls.find((x) => x.id === pen.id);
    const coef = c?.kind === 'sout' ? 0.245 : 0.115;
    g += 0.005 + coef * Math.min(1, pen.open);
  }
  void CONTROL_KINDS; void _p;
  return g;
}
