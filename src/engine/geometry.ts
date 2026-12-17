import { CONTROL_KINDS } from './kinds';
import type { Control } from './types';

/** World-space bounding box of a control (rotation applied) plus local box for the hit area. */
export function controlBox(c: Control) {
  const k = CONTROL_KINDS[c.kind];
  const along = k.extendable ? c.len ?? k.w : k.w;
  const sw = !!k.swing;
  const lw = sw ? Math.max(66, along + 2) : along;
  const lh = sw ? Math.max(66, along + 2) : k.h;
  const lcy = sw ? -(lh / 2 - 3) : 0; // door leaf swings toward -y
  const swap = c.rot === 90 || c.rot === 270;
  return { w: swap ? lh : lw, h: swap ? lw : lh, lw, lh, lcy };
}

/** Centre of the visible footprint in world space (the swing area of a door is not part of it). */
export function bodyCentre(c: Control): { x: number; y: number } { return { x: c.x, y: c.y }; }

/** Axis-aligned world rectangle of the object body itself (door leaf swing excluded), used for overlap checks. */
export function bodyRect(c: Control) {
  const k = CONTROL_KINDS[c.kind];
  const along = k.extendable ? c.len ?? k.w : k.w;
  const swap = c.rot === 90 || c.rot === 270;
  const w = swap ? k.h : along, h = swap ? along : k.h;
  return { x0: c.x - w / 2, y0: c.y - h / 2, x1: c.x + w / 2, y1: c.y + h / 2 };
}
