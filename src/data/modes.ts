/**
 * The four operating modes of the bundled shelters, after Sisäministeriön julkaisuja 2026:1, section 5.3.
 * `requires` = the source demands the position, `permits` = it allows several, `temporary` = it allows opening for use.
 * Where the source is silent the choice is a game assumption, listed in docs/equipment-sources.md.
 */
import { mode } from './build';
import type { Mode, Pred } from '../engine/types';

const is = (c: string, ...s: string[]): Pred => ({ t: 'is', c, s });
const each = (ids: string[], s: string): Record<string, string> => Object.fromEntries(ids.map((id) => [id, s]));
const eachOf = (ids: string[], s: string[]): Record<string, string[]> => Object.fromEntries(ids.map((id) => [id, s]));

export interface ShelterEquipment {
  /** Doors, hatches and other closable openings to the outside. */
  openings: string[];
  filters: string[];
  /** Exhaust fan, where the shelter has one besides the ventilation unit IK1. */
  exhaustFan?: string;
  /** The unit has a middle speed. */
  midSpeed?: boolean;
}

/** Equipment ids shared by all three: IK1 unit, VA1 outside-air valve, PE1 bypass damper, PE2 exhaust damper, VV1 water, VJ1 drain. */
export function shelterModes({ openings, filters, exhaustFan, midSpeed }: ShelterEquipment): Mode[] {
  const fans = ['IK1', ...(exhaustFan ? [exhaustFan] : [])];
  const running = is('IK1', 'low', ...(midSpeed ? ['mid'] : []), 'high', 'crank');
  return [
    // Everyday state: openings and exhaust may stay open. Only the bypass route is fixed; the intake valve follows the unit.
    { ...mode('valmius', 'Valmiustila', 'Readiness', { PE1: 'open', ...each(filters, 'idle') }, {
      permits: { ...eachOf(openings, ['closed', 'open']), PE2: ['open', 'half', 'closed'], VA1: ['open', 'closed'] },
      condition: { t: 'or', any: [{ t: 'and', all: [running, is('VA1', 'open')] }, { t: 'and', all: [...fans.map((f) => is(f, 'off', 'manual')), is('VA1', 'closed')] }] },
    }), term: 'valmiustila' },
    { ...mode('ohitus', 'Ohituskäyttö', 'Bypass operation', { ...each(openings, 'closed'), PE1: 'open', PE2: 'open', ...each(filters, 'idle'), VA1: 'open', VJ1: 'closed' }, {
      permits: { ...eachOf(fans, ['high', 'crank']), VV1: ['open', 'closed'] },
      temporary: { VJ1: ['open'] },
    }), term: 'ohituskaytto' },
    { ...mode('sulku', 'Sulkukäyttö', 'Sealed operation', { ...each(openings, 'closed'), PE1: 'closed', PE2: 'closed', VA1: 'closed', VV1: 'closed', VJ1: 'closed' }, {
      permits: eachOf(fans, ['off', 'manual']),
    }), term: 'sulkukaytto' },
    { ...mode('suodatus', 'Suodatuskäyttö', 'Filtered operation', { ...each(openings, 'closed'), PE1: 'closed', ...each(filters, 'inline'), VA1: 'open', VV1: 'closed', VJ1: 'closed' }, {
      permits: { IK1: ['high', 'crank'], ...(exhaustFan ? { [exhaustFan]: ['low', 'crank'] } : {}), PE2: ['half', 'open'] },
    }), term: 'suodatuskaytto' },
  ];
}
