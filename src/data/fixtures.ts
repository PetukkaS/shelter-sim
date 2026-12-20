// Fixtures for automated tests and browser checks. The UI never reads this file.
import { apartment } from './apartment';
import { ctrl, mountOn } from './build';
import { withClosable } from '../engine/devices';
import { blankLayout } from '../engine/editorOps';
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

/** Acceptance fixture of v1.5: two 4 x 3 m rooms, 2.5 m high (0.02 m per world unit), one shared wall carrying a door. */
export function twoRoomFixture(): Layout {
  const room = (id: string, x: number, name: string) => ({ id, name: { fi: name, en: name }, x, y: 100, w: 200, h: 150, floor: 'concrete' as const });
  return { ...blankLayout(), id: 'kaksi-huonetta', name: { fi: 'Kaksi huonetta (testi)', en: 'Two rooms (test)' }, scale: 0.02, height: 2.5, rooms: [room('a', 100, 'A'), room('b', 300, 'B')] };
}
