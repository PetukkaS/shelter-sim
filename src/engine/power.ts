import type { Layout, Run } from './types';

/** Is electrical power available to the shelter equipment? Mains, or the generator through the cabinet's backup selector. */
export function powerAvailable(l: Layout, run: Pick<Run, 'states' | 'outage'>): boolean {
  const gen = l.power?.generator;
  const genRun = !!gen && run.states[gen] === 'run';
  const mains = !run.outage;
  const cab = l.sim?.electrical;
  if (!cab) return mains || genRun;
  switch (run.states[cab]) {
    case 'mains': return mains;
    case 'backup': return genRun;
    default: return false;
  }
}
