/**
 * Terminology only. These entries name the four operating states described in section 5.3 of the Ministry of the
 * Interior publication SM 2026:1 (kept outside this repository). They carry no engineering data: a mode that
 * carries a `term` is a label chosen by the layout author, never a statement about real equipment.
 * English names are proposed translations and have not been checked against an official source.
 */
import type { TermId } from './types';

export interface Term {
  id: TermId;
  fi: string;
  /** Proposed translation, not an official term. */
  en: string;
  classification: 'readiness' | 'operating';
  /** Where the term is described in the source publication. */
  source: { doc: 'SM 2026:1'; section: string; page: number };
  /** `unverified` = the English form is not confirmed. */
  status: 'proposed-translation';
}

export const TERMS: Record<TermId, Term> = {
  valmiustila: { id: 'valmiustila', fi: 'Valmiustila', en: 'Readiness state', classification: 'readiness', source: { doc: 'SM 2026:1', section: '5.3.1', page: 48 }, status: 'proposed-translation' },
  ohituskaytto: { id: 'ohituskaytto', fi: 'Ohituskäyttö', en: 'Bypass operation', classification: 'operating', source: { doc: 'SM 2026:1', section: '5.3.2', page: 49 }, status: 'proposed-translation' },
  sulkukaytto: { id: 'sulkukaytto', fi: 'Sulkukäyttö', en: 'Closed operation', classification: 'operating', source: { doc: 'SM 2026:1', section: '5.3.3', page: 51 }, status: 'proposed-translation' },
  suodatuskaytto: { id: 'suodatuskaytto', fi: 'Suodatuskäyttö', en: 'Filtered operation', classification: 'operating', source: { doc: 'SM 2026:1', section: '5.3.4', page: 53 }, status: 'proposed-translation' },
};
export const TERM_IDS = Object.keys(TERMS) as TermId[];
export const termName = (id: TermId, lang: 'fi' | 'en') => TERMS[id][lang];
