/**
 * Extension point for future simulation. Nothing here computes anything: it only fixes the shape that a later
 * model would plug into, so the rule engine can stay independent. Any numeric input must cite its source and
 * status, and nothing in the app may present a result as validated.
 */
import type { Layout, Run } from './types';

export interface SimInput {
  id: string;
  label: { fi: string; en: string };
  units?: string;
  value?: number;
  /** Where the value comes from. Required before a value may be used. */
  source?: { doc: string; section?: string; page?: number };
  status: 'unset' | 'assumed' | 'cited' | 'verified';
}

export interface SimOutput { id: string; label: { fi: string; en: string }; units?: string; value: number | null; status: 'illustrative' | 'verified' }

export interface SimModel {
  id: string;
  /** Always false in this release: the interface exists, no model does. */
  validated: false;
  inputs: SimInput[];
  evaluate(layout: Layout, run: Run, inputs: SimInput[]): SimOutput[];
}

export const NO_MODEL: SimModel = { id: 'none', validated: false, inputs: [], evaluate: () => [] };
