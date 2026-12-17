// Known winning input sequences. Used ONLY by automated tests; the UI never reads this.
// Each route sets exactly the objects that differ from the challenge's own start, then requests and activates.
import type { Action, Layout } from '../engine/types';
import { startRun } from '../engine/engine';
import { apartment } from './apartment';
import { school } from './school';
import { hall } from './hall';

const S = (c: string, s: string): Action => ({ t: 'set', c, s });

function route(l: Layout, id: string, extra: Record<string, string> = {}, waitMs = 0): Action[] {
  const c = l.challenges.find((x) => x.id === id)!;
  const m = l.modes.find((x) => x.id === c.target)!;
  const start = startRun(l, id).states;
  const need = { ...m.requires, ...extra };
  const sets = Object.entries(need).filter(([k, v]) => start[k] !== v).map(([k, v]) => S(k, v));
  return [...sets, ...(waitMs ? [{ t: 'wait', ms: waitMs } as Action] : []), { t: 'request', m: c.target }, { t: 'activate' }];
}
const BACKUP = { SK1: 'backup', VG1: 'run' };

export const PROOFS: Record<string, Record<string, Action[]>> = {
  kerrostalo: {
    sulku: route(apartment, 'sulku'), suodatus: route(apartment, 'suodatus'), valmius: route(apartment, 'valmius'),
    sahkokatko: route(apartment, 'sahkokatko', BACKUP, 10500),
  },
  koulu: {
    sulku: route(school, 'sulku'), ohitus: route(school, 'ohitus'), valmius: route(school, 'valmius'),
    sahkokatko: route(school, 'sahkokatko', BACKUP, 12500),
  },
  halli: {
    sulku: route(hall, 'sulku'), suodatus: route(hall, 'suodatus'), ohitus: route(hall, 'ohitus'), valmius: route(hall, 'valmius'),
    sahkokatko: route(hall, 'sahkokatko', BACKUP, 14500),
  },
};
