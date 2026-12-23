import { air, base, ch, ctrl, dec, junction, L, lineT, mountOn, populate, room, sewer, water } from './build';
import { shelterModes } from './modes';
import { withDrive } from '../engine/drive';
import type { Control, Layout } from '../engine/types';

/**
 * Fictional rock shelter: two entrances, supply ventilation with a bypass damper and two filters in series, an
 * extract fan, backup electricity and water services. Four line cabinets each open one line; the electrical
 * cabinet SK1 is shared by the ventilation line and the power line and keeps one state.
 */
const DOORS = { PO1: 'closed', KO1: 'closed', PO2: 'closed', KO2: 'closed' };
// Start positions. What each mode requires or permits is in modes.ts.
const READY = { ...DOORS, IK1: 'low', IK2: 'low', PE1: 'open', PE2: 'open', SU1: 'idle', SU2: 'idle', VA1: 'open', VG1: 'off', VV1: 'open', VJ1: 'open' };
const BYPASS = { ...DOORS, IK1: 'high', IK2: 'high', PE1: 'open', PE2: 'open', SU1: 'idle', SU2: 'idle', VA1: 'open', VV1: 'open', VJ1: 'closed' };
const SEALED = { ...DOORS, IK1: 'off', IK2: 'off', PE1: 'closed', PE2: 'closed', VA1: 'closed', VV1: 'closed', VJ1: 'closed' };
const FILTER = { ...DOORS, IK1: 'high', IK2: 'low', PE1: 'closed', PE2: 'half', SU1: 'inline', SU2: 'inline', VA1: 'open', VV1: 'closed', VJ1: 'closed' };
const REST = { SK1: 'mains', VG1: 'off', SU1: 'idle', SU2: 'idle' };

const rules = (a: Record<string, string>, show: string) => ({ when: a, show });
const gauge: Control = {
  ...ctrl('GA1', 'gauge', '', 'Tuloilmamittari', 'Supply gauge', 1230, 480), initial: 'mid',
  observe: { rules: [rules({ IK1: 'high', PE1: 'open', VA1: 'open' }, 'high'), rules({ IK1: 'high' }, 'mid'), rules({ IK1: 'low' }, 'mid')], fallback: 'low' },
  note: L('Seuraa tulopuhaltimen, pellin ja venttiilin asentoa.', 'Follows supply fan, damper and valve positions.'),
};
const panel: Control = {
  ...ctrl('PA1', 'panel', '', 'Voimapaneeli', 'Power panel', 1420, 330), initial: 'a',
  observe: { rules: [rules({ SK1: 'mains' }, 'a'), rules({ SK1: 'backup', VG1: 'run' }, 'b')], fallback: 'idle' },
  note: L('Valo A: verkko. Valo B: vara käy.', 'Lamp A: mains. Lamp B: backup running.'),
};
const START: Record<string, string> = { ...READY, SK1: 'mains' };

let l: Layout = base({
  id: 'halli',
  name: L('Kalliohalli', 'Rock hall'),
  blurb: L('Kaksi eteistä, yksi aulakäytävä ja neljä linjakaappia.', 'Two lobbies, one concourse and four line cabinets.'),
  world: { w: 1540, h: 840 }, rock: true, height: 4,
  rooms: [
    room('aula-a', 'Aula A', 'Lobby A', 60, 60, 200, 200, 'tile'),
    room('aula-b', 'Aula B', 'Lobby B', 60, 580, 200, 200, 'tile'),
    room('kaytava', 'Aulakäytävä', 'Concourse', 260, 60, 200, 720, 'tile'),
    room('halli', 'Liikuntahalli', 'Sports hall', 460, 60, 720, 720, 'court'),
    room('ilma', 'IV-tila', 'Ventilation room', 1180, 60, 300, 240, 'concrete'),
    room('sahko', 'Sähkötila', 'Power room', 1180, 300, 300, 240, 'concrete'),
    room('sosiaali', 'Sosiaalitilat', 'Facilities', 1180, 540, 300, 240, 'tile'),
  ],
  openings: [],
  decor: [
    dec('kentta', 'court', 820, 420, 0, 490, 510),
    dec('pilari1', 'pillar', 520, 120), dec('pilari2', 'pillar', 1120, 720),
  ],
  controls: [
    ctrl('PO1', 'pdoor', '', 'Paineovi A', 'Blast door A', 0, 0),
    ctrl('KO1', 'gdoor', '', 'Kaasutiivis ovi A', 'Gas-tight door A', 0, 0),
    ctrl('PO2', 'pdoor', '', 'Paineovi B', 'Blast door B', 0, 0),
    ctrl('KO2', 'gdoor', '', 'Kaasutiivis ovi B', 'Gas-tight door B', 0, 0),
    ctrl('O1', 'door', '', 'Ovi 1', 'Door 1', 0, 0),
    ctrl('O2', 'door', '', 'Ovi 2', 'Door 2', 0, 0),
    ctrl('O3', 'door', '', 'Ovi 3', 'Door 3', 0, 0),
    ctrl('O4', 'door', '', 'Ovi 4', 'Door 4', 0, 0),
    ctrl('O5', 'door', '', 'Ovi 5', 'Door 5', 0, 0),
    ctrl('UO1', 'intake', '', 'Ulkoilman otto', 'Outside-air intake', 0, 0),
    ctrl('VA1', 'valve', '', 'Ulkoilmaventtiili', 'Outside-air valve', 1440, 100),
    ctrl('IK1', 'fanunit', '', 'Tulopuhallin', 'Supply fan', 1355, 100),
    ctrl('PE1', 'damper', '', 'Ohituspelti', 'Bypass damper', 1245, 100),
    ctrl('SU1', 'filter', '', 'Suodatin 1', 'Filter 1', 1360, 190),
    ctrl('SU2', 'filter', '', 'Suodatin 2', 'Filter 2', 1270, 235),
    ctrl('TP1', 'diffuser', '', 'Tuloilmapääte 1', 'Supply terminal 1', 1120, 130),
    ctrl('TP2', 'diffuser', '', 'Tuloilmapääte 2', 'Supply terminal 2', 900, 130),
    ctrl('EX1', 'exhin', '', 'Poistoilman otto', 'Extract inlet', 1100, 265),
    ctrl('IK2', 'fanunit', '', 'Poistopuhallin', 'Exhaust fan', 1270, 275),
    ctrl('PE2', 'damper', '', 'Poistoilmapelti', 'Exhaust damper', 1390, 275),
    ctrl('UL1', 'outlet', '', 'Poistoilman ulospuhallus', 'Exhaust outlet', 0, 0),
    ctrl('SK1', 'elcab', '', 'Sähkökaappi', 'Electrical cabinet', 1260, 360),
    ctrl('VG1', 'generator', '', 'Varavoimakone', 'Auxiliary generator', 1400, 400),
    ctrl('WM1', 'wmain', '', 'Vesiliitäntä', 'Water inlet', 0, 0),
    ctrl('VV1', 'wvalve', '', 'Vesiventtiili', 'Supply-water valve', 1420, 620, { rot: 90 }),
    ctrl('WT1', 'watertank', '', 'Vesisäiliö', 'Water container', 1330, 620),
    ctrl('TO1', 'drytoilet', '', 'Kuivakäymälä', 'Dry toilet', 1250, 620),
    { ...ctrl('FD1', 'floordrain', '', 'Lattiakaivo', 'Floor drain', 1300, 710), trap: 'unknown' },
    ctrl('VJ1', 'svalve', '', 'Viemäriventtiili', 'Sewer valve', 1400, 710, { rot: 90 }),
    ctrl('SO1', 'sout', '', 'Viemäriliitäntä', 'Sewer outlet', 0, 0),
    ctrl('LK1', 'linjakaappi', '', 'Linjakaappi 1', 'Line cabinet 1', 360, 420),
    ctrl('LK2', 'linjakaappi', '', 'Linjakaappi 2', 'Line cabinet 2', 1430, 180),
    ctrl('LK3', 'linjakaappi', '', 'Linjakaappi 3', 'Line cabinet 3', 1330, 480),
    ctrl('LK4', 'linjakaappi', '', 'Linjakaappi 4', 'Line cabinet 4', 1250, 740),
    ctrl('TS1', 'transfer', '', 'Siirtoilmasäleikkö 1', 'Transfer grille 1', 0, 0),
    ctrl('TD2', 'transferdamper', '', 'Siirtoilmapelti 2', 'Transfer damper 2', 0, 0, { initial: 'closed' }),
    gauge,
    panel,
  ],
  lines: [
    lineT('A', 'Sisäänkäynnit', 'Entrances', 'LK1', [['PO1', 'A1'], ['KO1', 'A2'], ['PO2', 'A3'], ['KO2', 'A4']]),
    lineT('B', 'Ilmanvaihto', 'Ventilation', 'LK2', [['VA1', 'B1'], ['IK1', 'B2'], ['PE1', 'B3'], ['SU1', 'B4'], ['SU2', 'B5'], ['IK2', 'B6'], ['PE2', 'B7'], ['SK1', 'C1']]),
    lineT('C', 'Sähkö', 'Power', 'LK3', [['SK1', 'C1'], ['VG1', 'C2']]),
    lineT('D', 'Vesi ja viemäri', 'Water and sewer', 'LK4', [['VV1', 'D1'], ['VJ1', 'D2'], ['FD1', 'D3']]),
  ],
  lights: [
    { id: 'H1', x: 160, y: 160, r: 70 }, { id: 'H2', x: 160, y: 680, r: 70 }, { id: 'H3', x: 360, y: 420, r: 150 },
    { id: 'H4', x: 820, y: 420, r: 220 }, { id: 'H5', x: 1330, y: 180, r: 100 }, { id: 'H6', x: 1330, y: 420, r: 100 }, { id: 'H7', x: 1330, y: 660, r: 100 },
    { id: 'T1', x: 360, y: 420, r: 150, backup: true }, { id: 'T2', x: 1330, y: 420, r: 100, backup: true }, { id: 'T3', x: 820, y: 420, r: 130, backup: true },
  ],
  power: { generator: 'VG1' },
  sim: { entrances: [['PO1', 'KO1'], ['PO2', 'KO2']], seals: [], electrical: 'SK1' },
  net: { edges: [], junctions: [] },
  modes: shelterModes({ openings: ['PO1', 'KO1', 'PO2', 'KO2'], filters: ['SU1', 'SU2'], exhaustFan: 'IK2' }),
  challenges: [
    ch({ id: 'sulku', title: L('Valmiustilasta sulkukäyttöön', 'From readiness to sealed operation'), target: 'sulku', startMode: 'valmius', start: { ...REST, ...READY },
      hint: L('Pyydä sulkukäyttö ja tutki suoja.', 'Request sealed operation and inspect the shelter.') }),
    ch({ id: 'suodatus', title: L('Sulkukäytöstä suodatuskäyttöön', 'From sealed to filtered operation'), target: 'suodatus', startMode: 'sulku', start: { ...REST, ...SEALED },
      extra: { t: 'env', k: 'p', op: '>=', v: 0.5 }, hint: L('Paine-eron on noustava ennen aktivointia.', 'The differential pressure has to rise before activation.') }),
    ch({ id: 'ohitus', title: L('Sulkukäytöstä ohituskäyttöön', 'From sealed to bypass operation'), target: 'ohitus', startMode: 'sulku', start: { ...REST, ...SEALED },
      extra: { t: 'env', k: 'p', op: '>=', v: 0.05 }, hint: L('Molempien puhaltimien on käytävä.', 'Both fans have to run.') }),
    ch({ id: 'sahkokatko', title: L('Suodatuskäyttö sähkökatkossa', 'Filtered operation in a blackout'), target: 'suodatus', startMode: 'ohitus', start: { ...REST, ...BYPASS },
      extra: { t: 'env', k: 'p', op: '>=', v: 0.5 }, blackoutAt: 14, hint: L('Sähkö katkeaa. Tarkkaile mittareita.', 'Mains power will fail. Watch the instruments.') }),
    ch({ id: 'valmius', title: L('Suodatuskäytöstä valmiustilaan', 'From filtered operation to readiness'), target: 'valmius', startMode: 'suodatus', start: { ...REST, ...FILTER },
      hint: L('Palauta suoja valmiustilaan.', 'Return the shelter to readiness.') }),
  ],
});


l = mountOn(l, 'PO1', 'aula-a', 'w', 100, true);
l = mountOn(l, 'KO1', 'aula-a', 'e', 100, true);
l = mountOn(l, 'PO2', 'aula-b', 'w', 100, true);
l = mountOn(l, 'KO2', 'aula-b', 'e', 100, true);
l = mountOn(l, 'O1', 'kaytava', 'e', 200, true);
l = mountOn(l, 'O2', 'kaytava', 'e', 520, true);
l = mountOn(l, 'O3', 'ilma', 'w', 120, false);
l = mountOn(l, 'O4', 'sahko', 'w', 120, false);
l = mountOn(l, 'O5', 'sosiaali', 'w', 120, false);
l = mountOn(l, 'UO1', 'ilma', 'e', 40, true);
l = mountOn(l, 'UL1', 'ilma', 'e', 215, true);
l = mountOn(l, 'WM1', 'sosiaali', 'e', 60, true);
l = mountOn(l, 'SO1', 'sosiaali', 'e', 200, true);
l = mountOn(l, 'TS1', 'ilma', 's', 150, false);
l = mountOn(l, 'TD2', 'sahko', 's', 150, false);
l = junction(l, 'j1', 'air', 1300, 100);
l = junction(l, 'j2', 'air', 1205, 150);
l = junction(l, 'j3', 'air', 1020, 130);
l = air(l, ['UO1.out', 'VA1.b'], ['VA1.a', 'IK1.b'], ['IK1.a', 'j1'], ['j1', 'PE1.b'], ['j1', 'SU1.b'], ['SU1.a', 'SU2.b'], ['PE1.a', 'j2'], ['SU2.a', 'j2'], ['j2', 'j3'], ['j3', 'TP1.in'], ['j3', 'TP2.in'], ['EX1.out', 'IK2.b'], ['IK2.a', 'PE2.b'], ['PE2.a', 'UL1.in']);
l = water(l, ['WM1.out', 'VV1.a'], ['VV1.b', 'WT1.in']);
l = sewer(l, ['FD1.d', 'VJ1.a'], ['VJ1.b', 'SO1.in']);

// Illustrative occupancy across several volumes. The technical and service rooms stay empty.
l = populate(l, 250, { halli: 130, kaytava: 24, 'aula-a': 6 });

export const hall: Layout = { ...l, controls: l.controls.map((c) => { const d = c.id === 'IK1' || c.id === 'IK2' ? withDrive(c, { electric: true, manual: true, speeds: 2 }) : c; return START[c.id] ? { ...d, initial: START[c.id] } : d; }) };
