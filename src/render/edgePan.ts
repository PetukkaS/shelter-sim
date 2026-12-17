// Pure edge-pan helpers so timing can be tested without a browser.

export const EDGE = 56;
export const DWELL_MS = 380;
export const EDGE_SPEED = 520;

/** Pan factor in -1..1 on each axis: 0 outside the edge band, growing towards the border. */
export function edgeFactor(px: number, py: number, w: number, h: number, edge = EDGE): { x: number; y: number } {
  const f = (p: number, len: number) => (p < edge ? -(1 - Math.max(0, p) / edge) : p > len - edge ? 1 - (len - Math.min(len, p)) / edge : 0);
  return { x: f(px, w), y: f(py, h) };
}

export interface EdgeState { vx: number; vy: number; tx: number; ty: number }
export const idleEdge = (): EdgeState => ({ vx: 0, vy: 0, tx: 0, ty: 0 });

/**
 * One animation step. Speed eases towards the target while the pointer is in the band.
 * When the target is zero (pointer left the band, left the canvas, window blurred, overlay entered) motion ends at once:
 * a glide after the pointer has gone read as "never stops".
 */
export function stepEdge(s: EdgeState, dtSec: number, reduced: boolean): EdgeState {
  if (s.tx === 0 && s.ty === 0) return idleEdge();
  const k = reduced ? 1 : 1 - Math.exp(-dtSec * 9);
  return { ...s, vx: s.vx + (s.tx - s.vx) * k, vy: s.vy + (s.ty - s.vy) * k };
}
export const edgeMoving = (s: EdgeState): boolean => Math.abs(s.vx) > 0.5 || Math.abs(s.vy) > 0.5;
