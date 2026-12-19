import { describe, expect, it } from 'vitest';
import { LABEL_H, labelWidth, placeLabels } from './labelPlace';
import type { LabelItem } from './labelPlace';

const item = (id: string, x: number, y: number, priority = 5, text = id): LabelItem => ({ id, x, y, hw: 16, hh: 12, text, priority });
const box = (p: ReturnType<typeof placeLabels>[number], it: LabelItem) => ({ x0: it.x + p.dx - p.w / 2, y0: it.y + p.dy - p.h / 2, x1: it.x + p.dx + p.w / 2, y1: it.y + p.dy + p.h / 2 });

describe('label placement', () => {
  it('never lets two placed labels overlap', () => {
    const items = Array.from({ length: 24 }, (_, i) => item(`E${i}`, 40 + (i % 6) * 38, 40 + Math.floor(i / 6) * 34, 5, `E${i} · Täysi nimi ${i}`));
    const placed = placeLabels(items);
    const bx = placed.map((p) => box(p, items.find((x) => x.id === p.id)!));
    for (let i = 0; i < bx.length; i++) for (let j = i + 1; j < bx.length; j++) {
      const a = bx[i], b = bx[j];
      expect(a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0).toBe(false);
    }
    expect(placed.length).toBeLessThan(items.length); // crowded: some low-priority labels are suppressed
  });
  it('always draws the highest-priority (selected) label, even in a crowd', () => {
    const items = [item('A', 100, 100, 0, 'A · selected'), item('B', 104, 102, 5, 'B · other')];
    const placed = placeLabels(items);
    expect(placed.some((p) => p.id === 'A')).toBe(true);
  });
  it('uses a leader line only when the label moved away from the object', () => {
    const lone = placeLabels([item('A', 200, 200)]);
    expect(lone[0].leader).toBe(false);
    const w = labelWidth('X');
    expect(w).toBeGreaterThan(0); expect(LABEL_H).toBeGreaterThan(8);
  });
  it('is deterministic', () => {
    const items = Array.from({ length: 10 }, (_, i) => item(`E${i}`, 60 + i * 20, 60, 5, `E${i} · nimi`));
    expect(placeLabels(items)).toEqual(placeLabels([...items].reverse()));
  });
});
