import { describe, expect, it } from 'vitest';
import { apartment } from '../data/apartment';
import { activate, outstandingOf, outstandingText, requestMode, startRun } from './engine';
import { airflows } from './atmosphere';
import { fmtNum } from './plan';

describe('v1.7 interface helpers', () => {
  it('whole numbers keep their zeros', () => {
    expect([0, 50, 100, 105].map((n) => fmtNum(n, 'fi', 0))).toEqual(['0', '50', '100', '105']);
    expect(fmtNum(2.5, 'fi', 2)).toBe('2,5');
    expect(fmtNum(40, 'en', 1)).toBe('40');
  });
  it('a short pressure is reported with the current and required value, never rounded onto the limit', () => {
    const r = requestMode(startRun(apartment, 'suodatus'), 'suodatus');
    const o = outstandingOf(apartment, { ...r, env: { p: 0.4999, T: 10 } })!;
    expect(outstandingText(o).map((x) => x.fi)).toContain('Paine-ero 49 / 50 Pa');
    expect(activate(apartment, r).run.failures?.map((f) => f.text.fi).join(' ')).toMatch(/Paine-ero 0 \/ 50 Pa/);
  });
  it('airflows name the equipment ports in the direction of the air', () => {
    const f = airflows(apartment, startRun(apartment)).find((x) => x.id === 'IK1')!;
    expect(f.ports).toEqual(['b', 'a']);
  });
});
