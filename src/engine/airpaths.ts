/**
 * Illustrative air leakage through drains (v1.3). Water supply, drainage and air communication are three separate things.
 *
 * Only a fixture or floor drain whose trap is explicitly `ineffective`, with a continuous open drain route to the sewer
 * boundary, opens an air path. An intact trap blocks it and an unknown trap is not guessed. The per-path conductance is a
 * GAME ASSUMPTION, not a measured or manufacturer value. A water pipe never leaks air in this model.
 */
import type { analyse } from './network';
import type { Layout } from './types';

export const DRAIN_AIR_G = 0.06;
export function airPathLeak(_l: Layout, an: ReturnType<typeof analyse>, _p: number): number {
  void _l; void _p;
  return an.penetrations.length * DRAIN_AIR_G;
}
