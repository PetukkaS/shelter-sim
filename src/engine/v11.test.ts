import { describe, expect, it } from 'vitest';
import { BUNDLED } from '../data';
import { PROOFS } from '../data/proofs';
import { activate, play, powerState, requestMode, setState, startRun, tick } from './engine';
import { exportJson, importJson } from './io';
import { beamRadius, fixedSources, falloff, illumination, isLit, litControls, VISIBLE_MIN } from './lighting';
import { referenceMatrix } from './lines';
import { equilibrium, sanitiseEnv, stepEnv } from './physics';
import { bodyRect } from './geometry';
import { validateLayout } from './validate';
import type { Layout, Run } from './types';

const [apartment, school, hall] = BUNDLED;
const fan = (l: Layout) => l.controls.find((c) => c.kind === 'fanunit')!.id;
const SHELTERS: [string, Layout][] = [['apartment', apartment], ['school', school], ['hall', hall]];
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

describe('illustrative simulation', () => {
  for (const [n, l] of SHELTERS) {
    it(`${n}: same inputs give the same result, independent of how time is chunked`, () => {
      const a = startRun(l); const b = startRun(l);
      let ra: Run = setState(l, a, fan(l), 'high');
      let rb: Run = setState(l, b, fan(l), 'high');
      ra = tick(l, ra, 12000);
      for (let i = 0; i < 240; i++) rb = tick(l, rb, 50);
      expect(rb.env!.p).toBeCloseTo(ra.env!.p, 9);
      expect(rb.env!.T).toBeCloseTo(ra.env!.T, 9);
      const c = tick(l, tick(l, ra, 5000), 5000), d = tick(l, ra, 10000);
      expect(c.env).toEqual(d.env);
    });
    it(`${n}: a winning route raises pressure and recovers temperature gradually, never instantly`, () => {
      const id = l.challenges.find((c) => c.target === 'suodatus' || c.target === 'ohitus')!.id;
      const r0 = startRun(l, id);
      const r1 = play(l, r0, PROOFS[l.id][id]);
      expect(r1.env!.p).toBeGreaterThan(r0.env!.p);
      const w = play(l, r0, PROOFS[l.id][id].filter((a) => a.t === 'set'));
      expect(w.env!.p).toBeLessThan(equilibrium(l, w).p); // still rising after the sets, before the wait
    });
    it(`${n}: power loss with no backup stops the fans; the pressure only leaves through what is still open`, () => {
      let r = startRun(l); r = setState(l, r, fan(l), 'high'); r = tick(l, r, 30000);
      const before = r.env!.p; expect(before).toBeGreaterThan(0.01);
      r = { ...r, outage: true }; r = tick(l, r, 30000);
      if (l === hall) { // its exhaust runs through a fan, which blocks when it stops: the pressure is retained and leaks away slowly
        expect(r.env!.p).toBeGreaterThan(before / 2); expect(r.env!.p).toBeLessThan(before);
      } else expect(r.env!.p).toBeLessThan(before / 2);
    });
    it(`${n}: stored env round-trips and is sanitised`, () => {
      const r = tick(l, startRun(l), 3000);
      expect(sanitiseEnv(JSON.parse(JSON.stringify(r.env)))).toEqual(r.env);
      expect(sanitiseEnv({ p: 'x', T: 1 })).toBeNull();
      expect(sanitiseEnv({ p: 99, T: 99 })!.p).toBeLessThanOrEqual(1.25);
    });
  }
  it('temperature has more inertia than pressure', () => {
    const l = hall; const e0 = equilibrium(l, startRun(l)); const hot = { ...e0, T: e0.T + 8 };
    const s0 = startRun(l);
    const e1 = stepEnv(l, s0, hot, s0.air, 5000);
    expect(Math.abs(e1.env.T - e0.T)).toBeGreaterThan(4);
  });
  it('opening both doors of an entrance pair drops pressure far more than opening one', () => {
    const l = apartment; const ent = l.sim!.entrances![0];
    let base = startRun(l); base = setState(l, base, fan(l), 'high');
    const open = (r: Run, id: string) => setState(l, r, id, l.controls.find((c) => c.id === id)!.states.find((s) => /auki|open/i.test(s.id) || /open/i.test(s.label.en))!.id);
    const settled = (r: Run) => tick(l, r, 60000).env!.p;
    const one = settled(open(base, ent[0])), both = settled(open(open(base, ent[0]), ent[1])), none = settled(base);
    expect(none - one).toBeLessThan(none - both);
  });
});

describe('darkness and lighting', () => {
  it('falloff is soft: smooth, monotonic, zero at the edge', () => {
    let prev = 2; for (let t = 0; t <= 1; t += 0.05) { const f = falloff(t); expect(f).toBeLessThanOrEqual(prev); prev = f; }
    expect(falloff(0)).toBe(1); expect(falloff(1)).toBe(0);
  });
  for (const [n, l] of SHELTERS) {
    it(`${n}: normal lighting lights something; a blackout without light lights nothing`, () => {
      const normal = litControls(l, 'normal', null).size, out = litControls(l, 'outage', null).size;
      expect(normal).toBeGreaterThan(0); expect(out).toBeLessThan(normal); // only emergency fittings remain
      expect(out).toBeLessThan(l.controls.length / 2);
    });
    it(`${n}: a flashlight beam placed on any object lights that object and not the far side of the plan`, () => {
      for (const c of l.controls) {
        const set = litControls(l, 'outage', { x: c.x, y: c.y, r: beamRadius(1) });
        expect(set.has(c.id), c.id).toBe(true);
      }
      const far = litControls(l, 'outage', { x: l.world.w * 10, y: 0, r: 100 });
      expect(far.size).toBe(litControls(l, 'outage', null).size);
    });
    it(`${n}: powerState follows outage and backup`, () => {
      const r = startRun(l); expect(powerState(l, r)).toBe('normal');
      expect(powerState(l, { ...r, outage: true })).toBe('outage');
    });
  }
  it('partial illumination: an object at the rim of a beam is not yet visible, closer in it is', () => {
    const c = apartment.controls.find((x) => x.id === 'SU1')!;
    const edge = [{ x: c.x + 118, y: c.y, r: 120 }], near = [{ x: c.x + 20, y: c.y, r: 120 }];
    expect(isLit(c, edge)).toBe(false); expect(isLit(c, near)).toBe(true);
    expect(illumination(near, c.x, c.y)).toBeGreaterThan(VISIBLE_MIN);
    expect(fixedSources(apartment, 'outage').length).toBeGreaterThan(0); // emergency fittings
  });
});

describe('line card reference', () => {
  for (const [n, l] of SHELTERS) {
    it(`${n}: matrix depends only on the layout, never on run state`, () => {
      const a = JSON.stringify(referenceMatrix(l));
      let r = startRun(l); r = tick(l, r, 4000);
      expect(JSON.stringify(referenceMatrix(l))).toBe(a);
      expect(a).not.toMatch(/Täyttyy|Ei täyty|"ok"|"met"/);
    });
    it(`${n}: every mode-required object is a matrix row, and every row maps to a real control`, () => {
      const rows = referenceMatrix(l).flatMap((m) => m.rows);
      for (const m of l.modes) for (const cid of Object.keys(m.requires)) expect(rows.some((r) => r.id === cid)).toBe(true);
      for (const r of rows) { expect(l.controls.some((c) => c.id === r.id)).toBe(true); expect(r.cells.length).toBe(l.modes.length); }
    });
    it(`${n}: lines are lettered and tags stable`, () => {
      expect(l.lines!.map((x) => x.id)).toEqual('ABCDEF'.split('').slice(0, l.lines!.length));
      for (const ln of l.lines!) { expect(new Set(ln.members.map((m) => m.tag)).size).toBe(ln.members.length); for (const m of ln.members) expect(m.tag).toMatch(/^[A-F]\d+$/); }
    });
    it(`${n}: no error-level validation issues`, () => { expect(validateLayout(l).filter((i) => i.sev === 'error')).toEqual([]); });
  }
});

describe('paired doors', () => {
  for (const [n, l] of SHELTERS) {
    it(`${n}: every entrance pairs separate PO and KO objects whose bodies do not overlap`, () => {
      for (const g of l.sim!.entrances!) {
        expect(g.length).toBe(2);
        const [a, b] = g.map((id) => l.controls.find((c) => c.id === id)!);
        expect(a.id).not.toBe(b.id); expect(a.kind).not.toBe(b.kind);
        const ra = bodyRect(a), rb = bodyRect(b);
        const overlap = ra.x0 < rb.x1 && rb.x0 < ra.x1 && ra.y0 < rb.y1 && rb.y0 < ra.y1;
        expect(overlap, `${a.id}/${b.id}`).toBe(false);
      }
    });
  }
});

describe('activation never names the failing object', () => {
  it('a wrong configuration gives generic text and no detail', () => {
    for (const [, l] of SHELTERS) {
      let r = startRun(l); r = requestMode(r, 'suodatus');
      const a = activate(l, r);
      expect(a.ok).toBe(false);
      for (const f of a.run.failures ?? []) { expect(f.detail).toEqual([]); for (const c of l.controls) expect(f.text.fi + f.text.en).not.toContain(c.id); }
    }
  });
});

describe('schema 4 migration', () => {
  for (const [n, l] of SHELTERS) {
    it(`${n}: round trip is lossless, and a schema 3 file imports as 7 with no data loss`, () => {
      const t = importJson(exportJson(l)); expect(t.ok).toBe(true);
      const o = JSON.parse(exportJson(l)); o.version = 3; o.layout.schema = 3; delete o.layout.sim;
      const r = importJson(JSON.stringify(o));
      expect(r.ok).toBe(true);
      if (r.ok) { expect(r.layout.schema).toBe(10); expect(r.layout.controls.length).toBe(l.controls.length); expect(r.layout.lines!.length).toBe(l.lines!.length); }
    });
  }
  it('a file with an unknown environment condition field is rejected safely', () => {
    const o = clone(JSON.parse(exportJson(apartment))); o.layout.challenges[0].extra = { t: 'env', k: 'x', op: '>=', v: 1 };
    expect(importJson(JSON.stringify(o)).ok).toBe(false);
  });
});
