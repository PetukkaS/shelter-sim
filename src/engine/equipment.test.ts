import { describe, expect, it } from 'vitest';
import { CONTROL_KINDS } from './kinds';
import { EQUIPMENT, tipFor, wrapText } from './equipment';
import { addControl, blankLayout } from './editorOps';

describe('v1.3 M3 equipment dictionary', () => {
  it('every kind yields a bilingual tooltip with purpose and current state', () => {
    for (const k of Object.keys(CONTROL_KINDS) as (keyof typeof CONTROL_KINDS)[]) {
      const r = addControl(blankLayout(), k, 100, 100);
      const c = r.layout.controls.find((x) => x.id === r.id)!;
      const tip = tipFor(c, c.states[0].label);
      expect(tip.lines.length).toBeGreaterThanOrEqual(2);
      for (const l of tip.lines) { expect(l.fi.length).toBeGreaterThan(3); expect(l.en.length).toBeGreaterThan(3); }
    }
  });
  it('valve family terms are distinct and wall devices say they need no duct', () => {
    for (const k of ['relief', 'backflow', 'reliefclosure', 'wallvent'] as const) expect(EQUIPMENT[k]!.connection.en).toMatch(/no duct|without a duct/i);
    const names = ['relief', 'backflow', 'valve', 'damper', 'diverter'].map((k) => CONTROL_KINDS[k as 'relief'].name.fi);
    expect(new Set(names).size).toBe(names.length);
    expect(CONTROL_KINDS.valve.name.fi).toBe('Sulkupelti');
  });
  it('wraps text without losing words', () => {
    const s = 'a bb ccc dddd eeeee ffffff';
    expect(wrapText(s, 8).join(' ')).toBe(s);
  });
});
