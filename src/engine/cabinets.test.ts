import { describe, expect, it } from 'vitest';
import { addControl, addLine, addMember, assignLine, bestSuggestion, blankLayout, deleteControl, suggestLines, unassignedLines } from './editorOps';
import { validateLayout } from './validate';
import type { Layout } from './types';

function base(): Layout {
  let l = blankLayout();
  l.rooms = [{ id: 'R', name: { fi: 'R', en: 'R' }, x: 0, y: 0, w: 1000, h: 400, floor: 'concrete' }];
  const mk = (kind: 'linjakaappi' | 'damper' | 'fanunit', x: number) => { const r = addControl(l, kind, x, 200); l = r.layout; return r.id; };
  const c1 = mk('linjakaappi', 100), c2 = mk('linjakaappi', 800);
  const d1 = mk('damper', 150), d2 = mk('damper', 760);
  l = addLine(l, '')!.layout; l = addLine(l, '')!.layout;
  l = addMember(l, 'L1', d1) as Layout; l = addMember(l, 'L2', d2) as Layout;
  return Object.assign(l, { ids: { c1, c2, d1, d2 } });
}
describe('one cabinet, one line', () => {
  it('suggests the nearest unassigned line by distance to a member', () => {
    const l = base();
    const [c1, c2] = [l.controls[0].id, l.controls[1].id];
    expect(suggestLines(l, c1)[0].line.id).toBe('L1');
    expect(bestSuggestion(l, c2)?.id).toBe('L2');
  });
  it('lines without a cabinet are unassigned, and validation requires one line per cabinet', () => {
    let l = base();
    expect(unassignedLines(l)).toHaveLength(2);
    expect(validateLayout(l).filter((i) => i.sev === 'error' && /kaappi|cabinet|avaa/i.test(i.msg.en)).length).toBeGreaterThan(0);
    const [c1, c2] = [l.controls[0].id, l.controls[1].id];
    l = assignLine(l, c1, 'L1'); l = assignLine(l, c2, 'L2');
    expect(unassignedLines(l)).toHaveLength(0);
    expect(validateLayout(l).filter((i) => i.sev === 'error' && i.target === c1)).toHaveLength(0);
  });
  it('assigning a cabinet that already opens another line frees the other line instead of duplicating', () => {
    let l = base();
    const c1 = l.controls[0].id;
    l = assignLine(l, c1, 'L1'); l = assignLine(l, c1, 'L2');
    expect(l.lines!.find((x) => x.id === 'L1')!.cabinet).toBe('');
    expect(l.lines!.find((x) => x.id === 'L2')!.cabinet).toBe(c1);
    // a hand-made duplicate is an error
    const dup = { ...l, lines: l.lines!.map((x) => ({ ...x, cabinet: c1 })) };
    expect(validateLayout(dup).some((i) => i.sev === 'error' && i.target === c1)).toBe(true);
  });
  it('deleting a cabinet keeps its line, unassigned', () => {
    let l = base();
    const c1 = l.controls[0].id;
    l = assignLine(l, c1, 'L1');
    l = deleteControl(l, c1);
    expect(l.lines!.find((x) => x.id === 'L1')).toMatchObject({ cabinet: '' });
    expect(l.lines!.find((x) => x.id === 'L1')!.members).toHaveLength(1);
  });
  it('moving a cabinet never changes its assignment', () => {
    let l = base();
    const c1 = l.controls[0].id;
    l = assignLine(l, c1, 'L1');
    l = { ...l, controls: l.controls.map((c) => (c.id === c1 ? { ...c, x: 900 } : c)) };
    expect(l.lines!.find((x) => x.id === 'L1')!.cabinet).toBe(c1);
  });
});
