// Single source of truth for field limits. Editor inputs, Save As, import, persistence and export all use these.

export const LIMITS = {
  /** Display names (shelter, room, object, mode, challenge, state labels). */
  text: 80,
  /** Identifiers (objects, states, modes, rooms ...). */
  id: 24,
  rooms: 60, walls: 200, openings: 200, decor: 300, groups: 20, controls: 200, modes: 12, challenges: 40, states: 8, pred: 60,
  milestones: 8, lines: 12, lineMembers: 24, lights: 40, tag: 8,
  rules: 16,
  edges: 400, junctions: 200, bends: 40, cuts: 120,
  /** People in one room, and the design capacity of a shelter. */
  occupants: 5000, capacity: 100_000,
  fileBytes: 2_000_000,
  /** Largest world edge and room edge, in drawing units. */
  world: 6000,
} as const;

export const ID_RE = /^[A-Za-z0-9ÅÄÖåäö_-]{1,24}$/;

/** Trim and cut a user-entered name to the shared limit. */
export const clampText = (s: string): string => s.trim().slice(0, LIMITS.text);
export const textOk = (s: string): boolean => s.length > 0 && s.length <= LIMITS.text;
