// Known winning input sequences. Used ONLY by automated tests; the UI never reads this.
// Each route sets exactly the objects that differ from the challenge's own start, waits for the environment to
// settle, then requests and activates. The order of the sets is free: tests also play them reversed.
import type { Action, Layout } from '../engine/types';
import { positionsFor, startRun } from '../engine/engine';
import { apartment } from './apartment';
import { school } from './school';
import { hall } from './hall';

const S = (c: string, s: string): Action => ({ t: 'set', c, s });

function route(l: Layout, id: string, extra: Record<string, string> = {}, waitMs = 0): Action[] {
  const c = l.challenges.find((x) => x.id === id)!;
  const m = l.modes.find((x) => x.id === c.target)!;
  const start = startRun(l, id).states;
  const need = { ...positionsFor(l, m, start), ...extra };
  const sets = Object.entries(need).filter(([k, v]) => start[k] !== v).map(([k, v]) => S(k, v));
  return [...sets, ...(waitMs ? [{ t: 'wait', ms: waitMs } as Action] : []), { t: 'request', m: c.target }, { t: 'activate' }];
}
// The exhaust damper may stay open in filtered operation, but only half open it holds 50 Pa.
const BACKUP = { SK1: 'backup', VG1: 'run', PE2: 'half' };
const SETTLE = 30000;

export const PROOFS: Record<string, Record<string, Action[]>> = {
  kerrostalo: {
    sulku: route(apartment, 'sulku'), suodatus: route(apartment, 'suodatus', {}, SETTLE), valmius: route(apartment, 'valmius'),
    sahkokatko: route(apartment, 'sahkokatko', BACKUP, 30000),
  },
  koulu: {
    sulku: route(school, 'sulku'), ohitus: route(school, 'ohitus', {}, SETTLE), valmius: route(school, 'valmius'),
    sahkokatko: route(school, 'sahkokatko', BACKUP, 30000),
  },
  halli: {
    sulku: route(hall, 'sulku'), suodatus: route(hall, 'suodatus', {}, SETTLE), ohitus: route(hall, 'ohitus', {}, SETTLE), valmius: route(hall, 'valmius'),
    sahkokatko: route(hall, 'sahkokatko', BACKUP, 30000),
  },
};
