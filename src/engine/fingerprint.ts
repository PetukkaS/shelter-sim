import type { Challenge, Layout } from './types';

/** Deterministic JSON with sorted keys, so equal definitions always give equal text. */
export function canon(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canon).join(',')}]`;
  if (x && typeof x === 'object') {
    const o = x as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(x) ?? 'null';
}

/** 53-bit string hash (cyrb53). Not cryptographic; only detects changed definitions. */
export function hash53(s: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * Gameplay definition only: object IDs, their state IDs and initial state, mode requirements.
 * Names, labels, positions, artwork kind, rooms and decoration are cosmetic and excluded.
 */
function rules(l: Layout) {
  const base = {
    // Transfer devices are air-zone links only (v1.6): they never change the rules, so old saves keep their progress.
    controls: l.controls.filter((c) => c.kind !== 'transfer' && c.kind !== 'transferdamper').map((c) => ({ id: c.id, initial: c.initial, states: c.states.map((s) => s.id), observe: c.observe })).sort((a, b) => a.id.localeCompare(b.id)),
    modes: l.modes.map((m) => ({ id: m.id, requires: m.requires })),
  };
  // The drawn network decides the simulated response, so it is part of the rules. Legacy layouts keep their old fingerprint.
  if (!l.net) return base;
  return {
    ...base,
    net: {
      edges: l.net.edges.map((e) => ({ id: e.id, m: e.medium, a: e.a, b: e.b })).sort((a, b) => a.id.localeCompare(b.id)),
      junctions: l.net.junctions.map((j) => ({ id: j.id, m: j.medium })).sort((a, b) => a.id.localeCompare(b.id)),
    },
    params: l.controls.filter((c) => c.params).map((c) => ({ id: c.id, p: c.params })),
    env: { entrances: l.sim?.entrances, seals: l.sim?.seals, electrical: l.sim?.electrical, generator: l.power?.generator },
  };
}
export const layoutFingerprint = (l: Layout): string => hash53(canon(rules(l)));

/**
 * The same layout under the rules of an earlier release, when the only change added requirements. A save made under
 * those rules stays trusted (active mode, completion and challenge progress); the active mode is re-checked on load.
 * v1.6.1: the bundled apartment's modes now also require the wall vent WV1 closed.
 */
export function priorRules(l: Layout): Layout | null {
  if (!l.bundled || l.id !== 'kerrostalo') return null;
  return { ...l, modes: l.modes.map((m) => { const { WV1: _w, ...requires } = m.requires; void _w; return { ...m, requires }; }) };
}

/** A challenge run is valid only against the same challenge text and the same rules it was played under. */
export function challengeFingerprint(l: Layout, ch: Challenge): string {
  const { title: _t, hint: _h, ...rest } = ch;
  void _t; void _h;
  const strip = (x: unknown): unknown => JSON.parse(JSON.stringify(x, (k, v) => (k === 'label' || k === 'name' ? undefined : v)));
  return hash53(canon({ rules: rules(l), ch: strip(rest) }));
}
