// Fixtures for automated tests and browser checks. The UI never reads this file.
import { apartment } from './apartment';
import { ctrl, mountOn, wire } from './build';
import { withClosable } from '../engine/devices';
import { addControl, blankLayout } from '../engine/editorOps';
import type { Control, ControlKind, Layout } from '../engine/types';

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

/* v1.8: small shelters with exact volumes, for the CO2 and speed tests. */
type Put = [id: string, kind: ControlKind, x: number, y: number, initial?: string, extra?: Partial<Control>];
export const place = (l0: Layout, ...items: Put[]): Layout => items.reduce((l, [id, kind, x, y, initial, extra]) => {
  const r = addControl(l, kind, x, y);
  return { ...r.layout, controls: r.layout.controls.map((c) => (c.id === r.id ? { ...c, id, ...(initial ? { initial } : {}), ...extra } : c)) };
}, l0);
export const ducts = (l: Layout, ...rs: [string, string][]): Layout => rs.reduce((x, [a, b]) => wire(x, 'air', a, b), l);
/** Two perfectly tight 30 m3 rooms, optionally with a transfer damper (0.36 m2) between them and people inside. */
export function airRooms(o: { damper?: string; a?: number; b?: number; bHeight?: number; co2?: Layout['co2'] } = {}): Layout {
  const base = twoRoomFixture();
  const l: Layout = { ...base, leakage: 0, ...(o.co2 ? { co2: o.co2 } : {}), rooms: base.rooms.map((r) => ({ ...r, ...(r.id === 'a' && o.a ? { occupants: o.a } : {}), ...(r.id === 'b' && o.b ? { occupants: o.b } : {}), ...(r.id === 'b' && o.bHeight ? { height: o.bHeight } : {}) })) };
  return o.damper ? mountOn(place(l, ['TD', 'transferdamper', 0, 0, o.damper]), 'TD', 'a', 'e', 75, true) : l;
}
/** Outdoor air through a filter and a blower into room a, and a duct from room `from` back outside. */
export function ventilated(l0: Layout, from: 'a' | 'b' = 'a', filter = 'inline'): Layout {
  const l = place(l0, ['IN', 'intake', 60, 40], ['SU', 'filter', 110, 40, filter], ['BL', 'fanunit', 170, 40, 'high'], ['DF', 'diffuser', 200, 160], ['EX', 'exhin', from === 'a' ? 160 : 400, 200], ['UL', 'outlet', 560, 200]);
  return ducts(l, ['IN.out', 'SU.a'], ['SU.b', 'BL.a'], ['BL.b', 'DF.in'], ['EX.out', 'UL.in']);
}
/** `n` rooms (at most 60) of 24 m2 in rows of ten, open room doors, people, and supply and exhaust air for every tenth room. The benchmark. */
export function gridShelter(n: number, people = 5): Layout {
  const at = (i: number) => ({ x: 100 + (i % 10) * 300, y: 100 + Math.floor(i / 10) * 200 });
  let l: Layout = { ...blankLayout(), id: `ruudukko-${n}`, scale: 0.02, height: 2.5, world: { w: 3300, h: 1500 }, rooms: Array.from({ length: n }, (_, i) => ({ id: `r${i}`, name: { fi: `Huone ${i}`, en: `Room ${i}` }, ...at(i), w: 300, h: 200, floor: 'concrete' as const, ...(people ? { occupants: people } : {}) })) };
  for (let i = 0; i < n; i++) {
    if (i % 10 < 9 && i + 1 < n) l = mountOn(place(l, [`E${i}`, 'door', 0, 0, i % 3 ? 'open' : 'closed']), `E${i}`, `r${i}`, 'e', 100, true);
    if (i + 10 < n && i % 2 === 0) l = mountOn(place(l, [`S${i}`, 'transferdamper', 0, 0, 'open']), `S${i}`, `r${i}`, 's', 150, true);
    if (i % 10 === 0) {
      const { y } = at(i);
      l = place(l, [`IN${i}`, 'intake', 40, y + 40], [`BL${i}`, 'fanunit', 80, y + 40, 'high'], [`DF${i}`, 'diffuser', 200, y + 40], [`EX${i}`, 'exhin', 200, y + 160], [`UL${i}`, 'outlet', 40, y + 160]);
      l = ducts(l, [`IN${i}.out`, `BL${i}.a`], [`BL${i}.b`, `DF${i}.in`], [`EX${i}.out`, `UL${i}.in`]);
    }
  }
  return l;
}
