import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { BUNDLED } from '../data';
import { PROOFS } from '../data/proofs';
import { play, startRun } from './engine';
import { satisfiable } from './validate';

// Every bundled challenge, by layout id and challenge id: its start is the real initial state, the winning route runs
// through ordinary actions and simulated time only, and a route missing its last change is rejected.
describe('bundled challenges', () => {
  const rows: string[] = [];
  for (const l of BUNDLED) for (const c of l.challenges) {
    it(`${l.id}/${c.id}: winning replay, near miss and solver verdict`, () => {
      const route = PROOFS[l.id]?.[c.id];
      expect(route, 'a recorded route exists').toBeTruthy();
      const won = play(l, startRun(l, c.id), route!);
      expect(won.status).toBe('won');
      const sets = route!.map((a, i) => (a.t === 'set' ? i : -1)).filter((i) => i >= 0);
      let near = 'n/a';
      if (sets.length) {
        const missing = route!.filter((_, i) => i !== sets[sets.length - 1]);
        const r = play(l, startRun(l, c.id), missing);
        expect(r.status).not.toBe('won');
        near = 'rejected';
      }
      const verdict = satisfiable(l, { t: 'mode', m: c.target });
      expect(verdict).not.toBe('no');
      rows.push(`${l.id}/${c.id} replay=won near-miss=${near} solver=${verdict}`);
    });
  }
  it('exports the routes for the browser checks when asked', () => {
    const to = process.env.DUMP_PROOFS;
    if (!to) return;
    mkdirSync(to.replace(/[^/]*$/, '') || '.', { recursive: true });
    writeFileSync(to, JSON.stringify(PROOFS));
  });
  it('reports totals', () => {
    const total = BUNDLED.reduce((n, l) => n + l.challenges.length, 0);
    expect(total).toBeGreaterThan(10);
    console.log(rows.join('\n') + `\nchallenges: ${total}`);
  });
});
