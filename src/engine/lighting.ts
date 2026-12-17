/**
 * Visibility model for the blackout. Pure functions: the renderer draws light from these numbers and the interaction
 * layer asks the very same functions what the player can see, so nothing can be clicked, hovered, focused or read
 * out that is not lit.
 */
import { controlBox } from './geometry';
import { CONTROL_KINDS } from './kinds';
import type { PowerState } from './engine';
import type { Control, Layout } from './types';

export interface Source { x: number; y: number; r: number }

/** Smooth radial falloff: 1 at the centre, 0 at the radius, no visible edge. */
export const falloff = (t: number): number => (t >= 1 ? 0 : (1 - t * t) * (1 - t * t));
/** Gradient stops that reproduce `falloff` exactly (used by the renderer). */
export const FALLOFF_STOPS: [number, number][] = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => [t, falloff(t)]);

/** Fixed lights that burn in the current power state (emergency lights always, backup lights only on the generator). */
export function fixedSources(layout: Layout, power: PowerState): Source[] {
  if (power === 'normal') return [];
  return (layout.lights ?? []).filter((l) => !l.backup || power === 'partial').map((l) => ({ x: l.x, y: l.y, r: l.r }));
}

/** Combined illumination at a world point, 0..1. */
export function illumination(src: Source[], x: number, y: number): number {
  let dark = 1;
  for (const s of src) {
    const d = Math.hypot(x - s.x, y - s.y);
    if (d < s.r) dark *= 1 - falloff(d / s.r);
  }
  return 1 - dark;
}

/** Radius of the flashlight beam in world units for a camera zoom: it keeps a readable size on screen. */
export const beamRadius = (z: number): number => Math.min(Math.max(70, 110 / Math.max(0.2, z)), 260);

/** Points on an object that count when asking whether any part of it is lit. */
export function samplePoints(c: Control): [number, number][] {
  const b = controlBox(c);
  // Door swing areas are large and mostly empty: sample the body, capped so big extendable objects stay sensible.
  const k = CONTROL_KINDS[c.kind];
  const swap = c.rot === 90 || c.rot === 270;
  const along = Math.min(k.extendable ? c.len ?? k.w : k.w, 120), across = k.h;
  const hw = (swap ? across : along) / 2, hh = (swap ? along : across) / 2;
  void b;
  const pts: [number, number][] = [[c.x, c.y]];
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) pts.push([c.x + dx * hw * 0.8, c.y + dy * hh * 0.8]);
  return pts;
}

/** Minimum illumination at which an object counts as visible and inspectable. */
export const VISIBLE_MIN = 0.3;

export function isLit(c: Control, src: Source[]): boolean {
  return samplePoints(c).some(([x, y]) => illumination(src, x, y) >= VISIBLE_MIN);
}

/** Ids of every object the player can currently see. With normal power that is all of them. */
export function litControls(layout: Layout, power: PowerState, beam: Source | null): Set<string> {
  if (power === 'normal') return new Set(layout.controls.map((c) => c.id));
  const src = fixedSources(layout, power);
  if (beam) src.push(beam);
  return new Set(layout.controls.filter((c) => isLit(c, src)).map((c) => c.id));
}
