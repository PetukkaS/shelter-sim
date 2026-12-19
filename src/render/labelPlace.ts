/**
 * Label placement for equipment names (v1.4). Pure and screen-space: every label is a box in pixels and no two placed
 * boxes overlap. Higher-priority labels (selected, hovered, guided) are placed first and are never suppressed; the rest
 * try a few positions around their object and are dropped when none is free. A label that had to move away from its
 * object gets a leader line.
 */
export interface LabelItem {
  id: string;
  /** Screen position of the object centre in px. */
  x: number; y: number;
  /** Object half extents in px (the label sits outside this box). */
  hw: number; hh: number;
  text: string;
  /** 0 = always drawn, larger = dropped first. */
  priority: number;
}
export interface PlacedLabel { id: string; text: string; dx: number; dy: number; w: number; h: number; anchor: 'middle' | 'start' | 'end'; leader: boolean }

export const CHAR_W = 6.1;
export const LABEL_H = 13;
export const labelWidth = (t: string) => Math.ceil(t.length * CHAR_W) + 8;

interface Box { x0: number; y0: number; x1: number; y1: number }
const hit = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

export function placeLabels(items: LabelItem[], bounds?: { x0: number; y0: number; x1: number; y1: number }): PlacedLabel[] {
  const order = [...items].sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  const taken: Box[] = [];
  const bodies = new Map<string, Box>(items.map((i) => [i.id, { x0: i.x - i.hw, y0: i.y - i.hh, x1: i.x + i.hw, y1: i.y + i.hh }]));
  const out: PlacedLabel[] = [];
  for (const it of order) {
    const w = labelWidth(it.text), h = LABEL_H;
    const g = 3;
    // candidate offsets from the object centre: [dx of the label centre, dy of the label centre, leader]
    const cands: [number, number, boolean][] = [
      [0, it.hh + g + h / 2, false], [0, -(it.hh + g + h / 2), false],
      [it.hw + g + w / 2, 0, false], [-(it.hw + g + w / 2), 0, false],
      [0, it.hh + g + h * 1.6, true], [0, -(it.hh + g + h * 1.6), true],
      [it.hw + g + w / 2 + 8, h * 1.1, true], [-(it.hw + g + w / 2 + 8), h * 1.1, true],
    ];
    let chosen: PlacedLabel | null = null;
    for (const [cx, cy, leader] of cands) {
      const box: Box = { x0: it.x + cx - w / 2, y0: it.y + cy - h / 2, x1: it.x + cx + w / 2, y1: it.y + cy + h / 2 };
      if (bounds && (box.x0 < bounds.x0 || box.y0 < bounds.y0 || box.x1 > bounds.x1 || box.y1 > bounds.y1)) continue;
      if (taken.some((t) => hit(t, box))) continue;
      // other objects' bodies are obstacles for this label, its own is not
      let blocked = false;
      for (const [id, b] of bodies) if (id !== it.id && hit(b, box)) { blocked = true; break; }
      if (blocked && it.priority > 0) continue;
      taken.push(box);
      chosen = { id: it.id, text: it.text, dx: cx, dy: cy, w, h, anchor: 'middle', leader };
      break;
    }
    if (!chosen && it.priority === 0) {
      const [cx, cy] = cands[0];
      taken.push({ x0: it.x + cx - w / 2, y0: it.y + cy - h / 2, x1: it.x + cx + w / 2, y1: it.y + cy + h / 2 });
      chosen = { id: it.id, text: it.text, dx: cx, dy: cy, w, h, anchor: 'middle', leader: false };
    }
    if (chosen) out.push(chosen);
  }
  return out;
}
