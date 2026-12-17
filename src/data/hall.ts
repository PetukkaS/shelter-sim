import { air, base, ch, ctrl, dec, junction, L, lineT, mode, mountOn, room, sewer, water } from './build';
import { withDrive } from '../engine/drive';
import type { Control, Layout } from '../engine/types';

/**
 * Fictional rock shelter: two entrances, supply ventilation with a bypass damper and two filters in series, an
 * extract fan, backup electricity and water services. Four line cabinets each open one line; the electrical
 * cabinet SK1 is shared by the ventilation line and the power line and keeps one state.
 */
const DOORS = { PO1: 'closed', KO1: 'closed', PO2: 'closed', KO2: 'closed', PL1: 'closed' };
const READY = { ...DOORS, IK1: 'low', IK2: 'low', PE1: 'open', PE2: 'open', SU1: 'idle', SU2: 'idle', VA1: 'open', VG1: 'off', VV1: 'open', VJ1: 'open' };
const BYPASS = { ...DOORS, IK1: 'high', IK2: 'high', PE1: 'open', PE2: 'open', SU1: 'idle', SU2: 'idle', VA1: 'open', VV1: 'open', VJ1: 'open' };
const SEALED = { ...DOORS, IK1: 'off', IK2: 'off', PE1: 'closed', PE2: 'closed', VA1: 'closed', VV1: 'closed', VJ1: 'closed' };
const FILTER = { ...DOORS, IK1: 'high', IK2: 'low', PE1: 'closed', PE2: 'half', SU1: 'inline', SU2: 'inline', VA1: 'open', VV1: 'closed', VJ1: 'closed' };
const REST = { SK1: 'mains', VG1: 'off', SU1: 'idle', SU2: 'idle' };

const rules = (a: Record<string, string>, show: string) => ({ when: a, show });
const gauge: Control = {
  ...ctrl('GA1', 'gauge', '', 'Tuloilmamittari', 'Supply gauge', 600, 300), initial: 'mid',
  observe: { rules: [rules({ IK1: 'high', PE1: 'open', VA1: 'open' }, 'high'), rules({ IK1: 'high' }, 'mid'), rules({ IK1: 'low' }, 'mid')], fallback: 'low' },
  note: L('Kuvitteellinen lukema: seuraa tulopuhaltimen, pellin ja venttiilin asentoa.', 'Fictional reading: follows supply fan, damper and valve positions.'),
};
const panel: Control = {
  ...ctrl('PA1', 'panel', '', 'Voimapaneeli', 'Power panel', 1040, 380), initial: 'a',
  observe: { rules: [rules({ SK1: 'mains' }, 'a'), rules({ SK1: 'backup', VG1: 'run' }, 'b')], fallback: 'idle' },
  note: L('Valo A: verkko. Valo B: vara käy. Kuvitteellinen.', 'Lamp A: mains. Lamp B: backup running. Fictional.'),
};
const START: Record<string, string> = { ...READY, SK1: 'mains' };

let l: Layout = base({
  id: 'halli',
  name: L('Kallioon louhittu suoja', 'Rock-cut shelter'),
  blurb: L('Kaksi sisäänkäyntiä, neljä linjakaappia ja yhteinen sähkökaappi.', 'Two entrances, four line cabinets and a shared electrical cabinet.'),
  world: { w: 1140, h: 760 }, rock: true,
  rooms: [
    room('aula-a', 'Sisäänkäynti A', 'Entrance A', 60, 60, 200, 200, 'tile'),
    room('aula-b', 'Sisäänkäynti B', 'Entrance B', 60, 500, 200, 200, 'tile'),
    room('varasto', 'Varasto', 'Storage', 260, 60, 520, 100, 'concrete'),
    room('halli', 'Päähalli', 'Main hall', 260, 160, 520, 400, 'court'),
    room('huolto', 'Huoltotila', 'Service room', 260, 560, 520, 140, 'concrete'),
    room('ilma', 'Ilmanvaihtohuone', 'Ventilation room', 780, 60, 300, 260, 'concrete'),
    room('sahko', 'Sähkötila', 'Power room', 780, 320, 300, 160, 'concrete'),
    room('vesi', 'Vesi ja hygienia', 'Water and hygiene', 780, 480, 300, 220, 'tile'),
  ],
  openings: [
    { id: 'o5', x: 400, y: 160, len: 60, dir: 'h' }, { id: 'o6', x: 780, y: 200, len: 60, dir: 'v' },
    { id: 'o7', x: 780, y: 380, len: 60, dir: 'v' }, { id: 'o8', x: 780, y: 495, len: 56, dir: 'v' },
    { id: 'o9', x: 880, y: 320, len: 50, dir: 'h' }, { id: 'o10', x: 900, y: 480, len: 50, dir: 'h' },
    { id: 'o11', x: 400, y: 560, len: 60, dir: 'h' },
  ],
  decor: [
    dec('indikaattori', 'indicator', 520, 360, 0, 232, 34),
    dec('kentta', 'court', 520, 360, 0, 400, 220),
    dec('pilari1', 'pillar', 520, 210), dec('pilari2', 'pillar', 520, 510),
    dec('vl1', 'crates', 330, 110), dec('vl2', 'shelf', 480, 90, 0, 150, 18),
  ],
  controls: [
    ctrl('PO1', 'pdoor', '', 'Paineovi A', 'Blast door A', 0, 0),
    ctrl('KO1', 'gdoor', '', 'Kaasutiivis ovi A', 'Gas-tight door A', 0, 0),
    ctrl('PO2', 'pdoor', '', 'Paineovi B', 'Blast door B', 0, 0),
    ctrl('KO2', 'gdoor', '', 'Kaasutiivis ovi B', 'Gas-tight door B', 0, 0),
    ctrl('PL1', 'pesc', '', 'Varapoistumisluukku', 'Escape hatch', 0, 0),
    ctrl('UO1', 'intake', '', 'Ulkoilman otto', 'Outside-air intake', 0, 0),
    ctrl('VA1', 'valve', '', 'Ulkoilmaventtiili', 'Outside-air valve', 1035, 130),
    ctrl('IK1', 'fanunit', '', 'Tulopuhallin', 'Supply fan', 970, 130),
    ctrl('PE1', 'damper', '', 'Ohituspelti', 'Bypass damper', 885, 95),
    ctrl('SU1', 'filter', '', 'Suodatin 1', 'Filter 1', 905, 190),
    ctrl('SU2', 'filter', '', 'Suodatin 2', 'Filter 2', 845, 190),
    ctrl('TP1', 'diffuser', '', 'Tuloilmapääte 1', 'Supply terminal 1', 620, 250),
    ctrl('TP2', 'diffuser', '', 'Tuloilmapääte 2', 'Supply terminal 2', 420, 250),
    ctrl('EX1', 'exhin', '', 'Poistoilman otto', 'Extract inlet', 560, 500),
    ctrl('IK2', 'fanunit', '', 'Poistopuhallin', 'Exhaust fan', 870, 270),
    ctrl('PE2', 'damper', '', 'Poistoilmapelti', 'Exhaust damper', 960, 270),
    ctrl('UL1', 'outlet', '', 'Poistoilman ulospuhallus', 'Exhaust outlet', 0, 0),
    ctrl('SK1', 'elcab', '', 'Sähkökaappi', 'Electrical cabinet', 850, 380),
    ctrl('VG1', 'generator', '', 'Varavoimakone', 'Auxiliary generator', 960, 420),
    ctrl('WM1', 'wmain', '', 'Vesiliitäntä', 'Water inlet', 0, 0),
    ctrl('VV1', 'wvalve', '', 'Vesiventtiili', 'Supply-water valve', 880, 630, { rot: 90 }),
    ctrl('WT1', 'watertank', '', 'Vesisäiliö', 'Water container', 880, 560),
    ctrl('TO1', 'drytoilet', '', 'Kuivakäymälä', 'Dry toilet', 1000, 560),
    { ...ctrl('FD1', 'floordrain', '', 'Lattiakaivo', 'Floor drain', 940, 560), trap: 'unknown' },
    ctrl('VJ1', 'svalve', '', 'Viemäriventtiili', 'Sewer valve', 1000, 630, { rot: 90 }),
    ctrl('SO1', 'sout', '', 'Viemäriliitäntä', 'Sewer outlet', 0, 0),
    ctrl('LK1', 'linjakaappi', '', 'Linjakaappi 1', 'Line cabinet 1', 200, 110),
    ctrl('LK2', 'linjakaappi', '', 'Linjakaappi 2', 'Line cabinet 2', 200, 650),
    ctrl('LK3', 'linjakaappi', '', 'Linjakaappi 3', 'Line cabinet 3', 1030, 230),
    ctrl('LK4', 'linjakaappi', '', 'Linjakaappi 4', 'Line cabinet 4', 1030, 440),
    gauge,
    panel,
  ],
  lines: [
    lineT('A', 'Sisäänkäynti A', 'Entrance A', 'LK1', [['PO1', 'A1'], ['KO1', 'A2']]),
    lineT('B', 'Sisäänkäynti B ja luukku', 'Entrance B and hatch', 'LK2', [['PO2', 'B1'], ['KO2', 'B2'], ['PL1', 'B3']]),
    lineT('C', 'Ilmanvaihto', 'Ventilation', 'LK3', [['VA1', 'C1'], ['IK1', 'C2'], ['PE1', 'C3'], ['SU1', 'C4'], ['SU2', 'C5'], ['IK2', 'C6'], ['PE2', 'C7'], ['SK1', 'D1']]),
    lineT('D', 'Sähkö, vesi ja viemäri', 'Power, water and sewer', 'LK4', [['SK1', 'D1'], ['VG1', 'D2'], ['VV1', 'D3'], ['VJ1', 'D4'], ['FD1', 'D5']]),
  ],
  lights: [
    { id: 'H1', x: 150, y: 190, r: 70 }, { id: 'H2', x: 150, y: 620, r: 70 }, { id: 'H3', x: 520, y: 360, r: 120 },
    { id: 'H4', x: 900, y: 170, r: 80 }, { id: 'H5', x: 900, y: 400, r: 70 }, { id: 'H6', x: 900, y: 600, r: 80 },
    { id: 'T1', x: 400, y: 360, r: 140, backup: true }, { id: 'T2', x: 660, y: 360, r: 140, backup: true },
    { id: 'T3', x: 930, y: 420, r: 90, backup: true }, { id: 'T4', x: 900, y: 150, r: 90, backup: true },
  ],
  power: { generator: 'VG1' },
  sim: { entrances: [['PO1', 'KO1'], ['PO2', 'KO2']], seals: ['PL1'], electrical: 'SK1' },
  net: { edges: [], junctions: [] },
  modes: [
    { ...mode('valmius', 'Valmiustila', 'Readiness', READY), term: 'valmiustila' },
    { ...mode('ohitus', 'Ohituskäyttö', 'Bypass operation', BYPASS), term: 'ohituskaytto' },
    { ...mode('sulku', 'Sulkukäyttö', 'Sealed operation', SEALED), term: 'sulkukaytto' },
    { ...mode('suodatus', 'Suodatuskäyttö', 'Filtered operation', FILTER), term: 'suodatuskaytto' },
  ],
  challenges: [
    ch({ id: 'sulku', title: L('Valmiustilasta sulkukäyttöön', 'From readiness to sealed operation'), target: 'sulku', startMode: 'valmius', start: { ...READY, ...REST },
      hint: L('Pyydä sulkukäyttö ja tutki suoja.', 'Request sealed operation and inspect the shelter.') }),
    ch({ id: 'suodatus', title: L('Sulkukäytöstä suodatuskäyttöön', 'From sealed to filtered operation'), target: 'suodatus', startMode: 'sulku', start: { ...SEALED, ...REST },
      extra: { t: 'env', k: 'p', op: '>=', v: 0.15 }, hint: L('Paine-eron on noustava ennen aktivointia.', 'The differential pressure has to rise before activation.') }),
    ch({ id: 'ohitus', title: L('Sulkukäytöstä ohituskäyttöön', 'From sealed to bypass operation'), target: 'ohitus', startMode: 'sulku', start: { ...SEALED, ...REST },
      extra: { t: 'env', k: 'p', op: '>=', v: 0.05 }, hint: L('Molempien puhaltimien on käytävä.', 'Both fans have to run.') }),
    ch({ id: 'sahkokatko', title: L('Suodatuskäyttö sähkökatkossa', 'Filtered operation in a blackout'), target: 'suodatus', startMode: 'ohitus', start: { ...BYPASS, ...REST },
      extra: { t: 'env', k: 'p', op: '>=', v: 0.15 }, blackoutAt: 14, hint: L('Sähkö katkeaa. Tarkkaile mittareita.', 'Mains power will fail. Watch the instruments.') }),
    ch({ id: 'valmius', title: L('Suodatuskäytöstä valmiustilaan', 'From filtered operation to readiness'), target: 'valmius', startMode: 'suodatus', start: { ...FILTER, ...REST },
      hint: L('Palauta suoja valmiustilaan.', 'Return the shelter to readiness.') }),
  ],
});

l = mountOn(l, 'PO1', 'aula-a', 'w', 82, true);
l = mountOn(l, 'KO1', 'aula-a', 'e', 125, true);
l = mountOn(l, 'PO2', 'aula-b', 'w', 132, true);
l = mountOn(l, 'KO2', 'aula-b', 'e', 30, true);
l = mountOn(l, 'PL1', 'varasto', 'n', 380, true);
l = mountOn(l, 'UO1', 'ilma', 'e', 70, true);
l = mountOn(l, 'UL1', 'ilma', 'e', 230, true);
l = mountOn(l, 'WM1', 'vesi', 's', 100, true);
l = mountOn(l, 'SO1', 'vesi', 's', 220, true);
l = junction(l, 'j1', 'air', 935, 130);
l = junction(l, 'j2', 'air', 800, 130);
l = junction(l, 'j3', 'air', 700, 130);
l = air(l, ['UO1.out', 'VA1.b'], ['VA1.a', 'IK1.b'], ['IK1.a', 'j1'], ['j1', 'PE1.b'], ['j1', 'SU1.b'], ['SU1.a', 'SU2.b'], ['PE1.a', 'j2'], ['SU2.a', 'j2'], ['j2', 'j3'], ['j3', 'TP1.in'], ['j3', 'TP2.in'], ['EX1.out', 'IK2.b'], ['IK2.a', 'PE2.b'], ['PE2.a', 'UL1.in']);
l = water(l, ['WM1.out', 'VV1.a'], ['VV1.b', 'WT1.in']);
l = sewer(l, ['FD1.d', 'VJ1.a'], ['VJ1.b', 'SO1.in']);

export const hall: Layout = { ...l, controls: l.controls.map((c) => { const d = c.id === 'IK1' || c.id === 'IK2' ? withDrive(c, { electric: true, manual: true, speeds: 2 }) : c; return START[c.id] ? { ...d, initial: START[c.id] } : d; }) };
