import { stateLabel } from './engine';
import { isInertKind } from './kinds';
import type { Control, L10n, Lang, Layout, Line, Mode } from './types';

/** "Linja A" / "Line A". Old layouts with ids like L1 read "Linja L1". */
export const lineTitle = (line: Pick<Line, 'id'>, lang: Lang): string => `${lang === 'fi' ? 'Linja' : 'Line'} ${line.id}`;

/**
 * The reference data of the line card: one entry per line, one row per member, one cell per operating mode.
 * It is derived from the layout alone. It takes no run, so it cannot contain a live state, a match or a count.
 */
export interface MatrixCell { mode: string; required: L10n | null }
export interface MatrixRow { id: string; tag: string; control: Control; cells: MatrixCell[] }
export interface MatrixLine { line: Line; title: L10n; rows: MatrixRow[] }

export function referenceMatrix(layout: Layout): MatrixLine[] {
  const modes: Mode[] = layout.modes;
  return (layout.lines ?? []).map((line) => ({
    line,
    title: { fi: lineTitle(line, 'fi'), en: lineTitle(line, 'en') },
    rows: line.members.flatMap((m) => {
      const control = layout.controls.find((c) => c.id === m.c);
      if (!control || isInertKind(control.kind)) return [];
      const cells = modes.map((md) => {
        const req = md.requires[control.id];
        return { mode: md.id, required: req === undefined ? null : stateLabel(control, req) };
      });
      return [{ id: control.id, tag: m.tag, control, cells }];
    }),
  }));
}

/** Tag printed for an object, from the first line that lists it. */
export function tagOf(layout: Layout, cid: string): string | null {
  for (const ln of layout.lines ?? []) { const m = ln.members.find((x) => x.c === cid); if (m) return m.tag; }
  return null;
}
