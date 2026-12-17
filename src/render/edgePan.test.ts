import { describe, expect, it } from 'vitest';
import { EDGE, edgeFactor, edgeMoving, idleEdge, stepEdge } from './edgePan';

describe('edge pan', () => {
  it('has no pan in the middle and ramps towards the border', () => {
    expect(edgeFactor(400, 300, 800, 600)).toEqual({ x: 0, y: 0 });
    expect(edgeFactor(800, 300, 800, 600).x).toBe(1);
    expect(edgeFactor(0, 300, 800, 600).x).toBe(-1);
    expect(edgeFactor(800 - EDGE / 2, 300, 800, 600).x).toBeCloseTo(0.5);
  });
  it('accelerates while in the band', () => {
    let s = { ...idleEdge(), tx: 520 };
    for (let i = 0; i < 20; i++) s = stepEdge(s, 1 / 60, false);
    expect(s.vx).toBeGreaterThan(200);
    expect(edgeMoving(s)).toBe(true);
  });
  it('stops on the very next step once the target is cleared, at any speed, at any frame time', () => {
    for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.05]) {
      let s = { ...idleEdge(), tx: 520, ty: -300 };
      for (let i = 0; i < 100; i++) s = stepEdge(s, dt, false);
      expect(edgeMoving(s)).toBe(true);
      s = stepEdge({ ...s, tx: 0, ty: 0 }, dt, false);
      expect(edgeMoving(s)).toBe(false);
      expect(s).toEqual(idleEdge());
    }
  });
  it('reduced motion jumps straight to the target speed', () => {
    expect(stepEdge({ ...idleEdge(), tx: 300 }, 0.016, true).vx).toBe(300);
  });
});
