import { acceptedBy, describePred, predControls, stateLabel } from './engine';
import { isInertKind } from './kinds';
import type { Control, L10n, Lang, Layout, Line, Mode } from './types';

/** "Linja A" / "Line A". Old layouts with ids like L1 read "Linja L1". */
export const lineTitle = (line: Pick<Line, 'id'>, lang: Lang): string => `${lang === 'fi' ? 'Linja' : 'Line'} ${line.id}`;

/**
 * The reference data of the line card: one entry per line, one row per member, one cell per operating mode.
 * It is derived from the layout alone. It takes no run, so it cannot contain a live state, a match or a count.
 */
export interface MatrixCell {
  mode: string;
  /** Accepted positions as text, "Kiinni / Auki" when several do. Null = the mode does not constrain the object. */
  required: L10n | null;
  /** More than one position does: the mode permits, it does not demand. */
  optional: boolean;
  /** The accepted positions alone, and the further ones tolerated while the mode is active. */
  base: L10n | null; temporary: L10n | null;
  /** The accepted position depends on another object, see `modeNotes`. */
  linked: boolean;
}
const join = (xs: L10n[]): L10n => ({ fi: xs.map((x) => x.fi).join(' / '), en: xs.map((x) => x.en).join(' / ') });
/** Printed below the card: the coupled positions of each mode that has them. */
export const modeNotes = (layout: Layout): { mode: Mode; text: L10n }[] => layout.modes.filter((m) => m.condition).map((mode) => ({ mode, text: describePred(layout, mode.condition!) }));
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
        const ok = acceptedBy(md, control.id), extra = md.temporary?.[control.id];
        const base = ok ? join(ok.map((s) => stateLabel(control, s))) : null;
        const more = base && extra ? join(extra.map((s) => stateLabel(control, s))) : null;
        return {
          mode: md.id, optional: !!ok && ok.length > 1, linked: !!md.condition && predControls(md.condition).includes(control.id),
          base, temporary: more,
          required: base && more ? { fi: `${base.fi} (tarvittaessa ${more.fi})`, en: `${base.en} (${more.en} when needed)` } : base,
        };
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
