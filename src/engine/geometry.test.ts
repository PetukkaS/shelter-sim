import { describe, expect, it } from 'vitest';
import { BUNDLED } from '../data';
import { pieces, anchorPos } from './walls';
import { OUT, wallSides } from './wallconn';
import { CONTROL_KINDS } from './kinds';
import type { Layout } from './types';

// The door table of the layout brief is the only list of apertures. Checked from the wall pieces that get drawn,
// not from opening metadata.
const WHITELIST: Record<string, Record<string, [string, string]>> = {
  kerrostalo: { PO1: [OUT, 'eteinen'], KO1: ['eteinen', 'varasto'], PL1: ['varasto', OUT] },
  koulu: { PO1: [OUT, 'eteinen'], KO1: ['eteinen', 'kaytava'], O1: ['pukuA', 'kaytava'], O2: ['pukuB', 'kaytava'], O3: ['ilma', 'kaytava'], O4: ['valine', 'kaytava'], O5: ['pesu', 'kaytava'], O6: ['wc', 'kaytava'], PL1: ['kaytava', OUT] },
  halli: { PO1: [OUT, 'aula-a'], KO1: ['aula-a', 'kaytava'], PO2: [OUT, 'aula-b'], KO2: ['aula-b', 'kaytava'], O1: ['kaytava', 'halli'], O2: ['kaytava', 'halli'], O3: ['ilma', 'halli'], O4: ['sahko', 'halli'], O5: ['sosiaali', 'halli'] },
};
const apertureDoors = (l: Layout) => l.controls.filter((c) => (CONTROL_KINDS[c.kind].aperture ?? 0) > 0);

describe('bundled wall apertures', () => {
  for (const l of BUNDLED) {
    it(`${l.id}: the drawn wall gaps are exactly the whitelisted doors`, () => {
      const wl = WHITELIST[l.id];
      expect(apertureDoors(l).map((c) => c.id).sort()).toEqual(Object.keys(wl).sort());
      expect(l.openings.map((o) => o.id).sort()).toEqual(Object.keys(wl).map((k) => 'op-' + k).sort());
      const solid = pieces(l, false), cut = pieces(l, true);
      // Total wall length removed equals the sum of the door spans: no orphan gap, no double cut.
      const len = (ps: typeof solid) => ps.reduce((n, p) => n + (p.b - p.a), 0);
      const expected = apertureDoors(l).reduce((n, c) => n + CONTROL_KINDS[c.kind].aperture!, 0);
      expect(Math.round(len(solid) - len(cut))).toBe(expected);
      // Every door span is open in the cut pieces and centred on its anchor, away from corners.
      for (const c of apertureDoors(l)) {
        const pos = anchorPos(l, c.anchor!)!; const ap = CONTROL_KINDS[c.kind].aperture!;
        const along = pos.dir === 'h' ? pos.x : pos.y;
        const onLine = cut.filter((p) => p.dir === pos.dir && p.c === (pos.dir === 'h' ? pos.y : pos.x));
        expect(onLine.some((p) => p.a < along + ap / 2 - 1 && p.b > along - ap / 2 + 1), `${c.id} span is open`).toBe(false);
        const sides = wallSides(l, c);
        expect([sides.front, sides.back].sort()).toEqual([...wl[c.id]].sort());
      }
    });
    it(`${l.id}: every room is reachable through doors, and the entrance closes off the interior`, () => {
      const edges: [string, string][] = [];
      for (const c of apertureDoors(l)) { if (c.kind === 'pesc') continue; const s = wallSides(l, c); if (s.front && s.back) edges.push([s.front, s.back]); }
      const reach = (skip?: string) => {
        const seen = new Set<string>([OUT]); const q: string[] = [OUT];
        const es = edges.filter((_, i) => apertureDoors(l).filter((c) => c.kind !== 'pesc')[i].id !== skip);
        while (q.length) { const a = q.pop()!; for (const [x, y] of es) { const o = x === a ? y : y === a ? x : null; if (o && !seen.has(o)) { seen.add(o); q.push(o); } } }
        return seen;
      };
      const all = reach();
      for (const r of l.rooms) expect(all.has(r.id), `${r.id} reachable`).toBe(true);
      if (l.id !== 'halli') {
        const sealed = reach('KO1');
        expect(sealed.has('eteinen')).toBe(true);
        for (const r of l.rooms) if (r.id !== 'eteinen') expect(sealed.has(r.id), `${r.id} cut off with KO1 shut`).toBe(false);
      } else {
        expect(reach('KO1').has('kaytava')).toBe(true); expect(reach('KO2').has('kaytava')).toBe(true);
      }
    });
  }
});
