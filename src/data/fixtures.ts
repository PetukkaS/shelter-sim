// Fixtures for automated tests and browser checks. The UI never reads this file.
import { apartment } from './apartment';
import { ctrl, mountOn } from './build';
import { withClosable } from '../engine/devices';
import type { Control, Layout } from '../engine/types';

const relief = (id: string, fi: string, en: string, flow: Control['flow'] = 'out'): Control => ({ ...ctrl(id, 'relief', '', fi, en, 0, 0), conn: 'wall', flow, params: { threshold: 0.4, delay: 2, residual: 0, recovery: 'auto', recoveryTime: 6 } });

/** The apartment with two standalone exterior relief devices: RV1 closable (Automaattinen / Suljettu), RV2 the fixed automatic variant. */
export function reliefFixture(): Layout {
  let l: Layout = JSON.parse(JSON.stringify(apartment));
  l = { ...l, id: 'paineventtiilit', bundled: false, name: { fi: 'Paineventtiilit (testi)', en: 'Relief devices (test)' }, controls: [...l.controls, withClosable(relief('RV1', 'Ylipainepelti 1', 'Relief device 1'), true), relief('RV2', 'Ylipainepelti 2', 'Relief device 2')] };
  l = mountOn(l, 'RV1', 'varasto', 's', 120, true);
  l = mountOn(l, 'RV2', 'varasto', 's', 240, true);
  return l;
}
