import type { Layout } from '../engine/types';

export interface Rect { x: number; y: number; w: number; h: number }

/** Where the drawing actually is: rooms and walls plus a margin, clamped to the world. Empty margins are not framed. */
export function contentBounds(l: Layout, pad = 58): Rect {
  const xs: number[] = [], ys: number[] = [];
  for (const r of l.rooms) { xs.push(r.x, r.x + r.w); ys.push(r.y, r.y + r.h); }
  for (const w of l.walls) { xs.push(w.x1, w.x2); ys.push(w.y1, w.y2); }
  if (!xs.length) return { x: 0, y: 0, w: l.world.w, h: l.world.h };
  if (l.rock) pad += 34; // rock outline hangs outside the rooms
  const x0 = Math.max(0, Math.min(...xs) - pad), y0 = Math.max(0, Math.min(...ys) - pad);
  const x1 = Math.min(l.world.w, Math.max(...xs) + pad), y1 = Math.min(l.world.h, Math.max(...ys) + pad);
  return { x: x0, y: y0, w: Math.max(100, x1 - x0), h: Math.max(100, y1 - y0) };
}
