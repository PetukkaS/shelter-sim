import { air, base, ch, ctrl, dec, junction, L, line, mode, mountOn, room, sewer, water } from './build';
import { withDrive } from '../engine/drive';
import type { Control, Layout } from '../engine/types';

/**
 * Fictional school community shelter, the branching example: the supply duct splits into two terminals in the
 * shelter hall, the filter and its bypass run in parallel, and three line cabinets each open one line. Everything that matters to play is drawn.
 * Equipment, numbering and the four operating columns are invented for play and describe no real facility or procedure.
 */
const DOORS = { PO1: 'closed', KO1: 'closed', PL1: 'closed' };
const READY = { ...DOORS, IK1: 'low', PE1: 'open', PE2: 'open', SU1: 'idle', VA1: 'open', VG1: 'off', VV1: 'open', VJ1: 'open' };
const BYPASS = { ...DOORS, IK1: 'high', PE1: 'open', PE2: 'open', SU1: 'idle', VA1: 'open', VV1: 'open', VJ1: 'open' };
const SEALED = { ...DOORS, IK1: 'off', PE1: 'closed', PE2: 'closed', VA1: 'closed', VV1: 'closed', VJ1: 'closed' };
const FILTER = { ...DOORS, IK1: 'high', PE1: 'closed', PE2: 'half', SU1: 'inline', VA1: 'open', VV1: 'closed', VJ1: 'closed' };
const REST = { SK1: 'mains', VG1: 'off', SU1: 'idle' };

const gauge: Control = {
  ...ctrl('GA1', 'gauge', '', 'Virtausmittari', 'Flow gauge', 800, 205),
  initial: 'mid',
  observe: {
    rules: [
      { when: { IK1: 'high', PE1: 'open', VA1: 'open' }, show: 'high' },
      { when: { IK1: 'high', VA1: 'open' }, show: 'mid' },
      { when: { IK1: 'low', VA1: 'open' }, show: 'mid' },
    ],
    fallback: 'low',
  },
  note: L('Seuraa puhaltimen, pellin ja venttiilin asentoa.', 'Follows fan, damper and valve positions.'),
};
const panel: Control = {
  ...ctrl('PA1', 'panel', '', 'Voimapaneeli', 'Power panel', 355, 500),
  initial: 'a',
  observe: { rules: [{ when: { SK1: 'mains' }, show: 'a' }, { when: { SK1: 'backup', VG1: 'run' }, show: 'b' }], fallback: 'idle' },
  note: L('Valo A: verkko. Valo B: vara käy.', 'Lamp A: mains. Lamp B: backup running.'),
};

const START: Record<string, string> = { ...READY, SK1: 'mains' };
const P_FILTER = { t: 'env', k: 'p', op: '>=', v: 0.3 } as const;

let l: Layout = base({
  id: 'koulu',
  name: L('Kuusimäen koulu', 'Kuusimäki school'),
  blurb: L('Pukuhuoneiden siipi, yksi käytävä ja kolme linjakaappia.', 'A changing-room wing, one corridor and three line cabinets.'),
  world: { w: 1120, h: 680 },
  rooms: [
    room('eteinen', 'Eteinen', 'Vestibule', 60, 260, 160, 160, 'tile'),
    room('kaytava', 'Käytävä', 'Corridor', 220, 260, 840, 160, 'tile'),
    room('pukuA', 'Pukuhuone A', 'Changing room A', 220, 60, 300, 200, 'wood'),
    room('pukuB', 'Pukuhuone B', 'Changing room B', 520, 60, 300, 200, 'wood'),
    room('ilma', 'IV-tila', 'Ventilation room', 820, 60, 240, 200, 'concrete'),
    room('valine', 'Välinevarasto', 'Equipment store', 220, 420, 300, 200, 'concrete'),
    room('pesu', 'Pesutila', 'Washroom', 520, 420, 300, 200, 'tile'),
    room('wc', 'WC', 'Toilets', 820, 420, 240, 200, 'tile'),
  ],
  openings: [],
  decor: [
    dec('penkkiA', 'bench', 370, 90, 0, 250, 20),
    dec('penkkiB', 'bench', 670, 90, 0, 250, 20),
    dec('hyllyV', 'shelf', 370, 600, 0, 250, 16),
  ],
  controls: [
    ctrl('PO1', 'pdoor', '', 'Paineovi', 'Blast door', 0, 0),
    ctrl('KO1', 'gdoor', '', 'Kaasutiivis ovi', 'Gas-tight door', 0, 0),
    ctrl('PL1', 'pesc', '', 'Varapoistumisluukku', 'Escape hatch', 0, 0),
    ctrl('O1', 'door', '', 'Huoneovi 1', 'Room door 1', 0, 0),
    ctrl('O2', 'door', '', 'Huoneovi 2', 'Room door 2', 0, 0),
    ctrl('O3', 'door', '', 'Huoneovi 3', 'Room door 3', 0, 0),
    ctrl('O4', 'door', '', 'Huoneovi 4', 'Room door 4', 0, 0),
    ctrl('O5', 'door', '', 'Huoneovi 5', 'Room door 5', 0, 0),
    ctrl('O6', 'door', '', 'Huoneovi 6', 'Room door 6', 0, 0),
    ctrl('TD1', 'transferdamper', '', 'Siirtoilmapelti 1', 'Transfer damper 1', 0, 0, { initial: 'closed' }),
    ctrl('UO1', 'intake', '', 'Ulkoilman otto', 'Outside-air intake', 0, 0),
    ctrl('VA1', 'valve', '', 'Ulkoilmaventtiili', 'Outside-air valve', 1020, 95),
    ctrl('IK1', 'fanunit', '', 'Ilmanvaihtokone', 'Ventilation unit', 940, 95),
    ctrl('PE1', 'damper', '', 'Ohituspelti', 'Bypass damper', 860, 95),
    ctrl('SU1', 'filter', '', 'Suodatinyksikkö', 'Filter unit', 870, 165),
    ctrl('TP1', 'diffuser', '', 'Tuloilmapääte 1', 'Supply terminal 1', 660, 160),
    ctrl('TP2', 'diffuser', '', 'Tuloilmapääte 2', 'Supply terminal 2', 360, 160),
    ctrl('EX1', 'exhin', '', 'Poistoilman otto', 'Extract inlet', 980, 300),
    ctrl('PE2', 'damper', '', 'Poistoilmapelti', 'Exhaust damper', 1000, 225),
    ctrl('UL1', 'outlet', '', 'Poistoilman ulospuhallus', 'Exhaust outlet', 0, 0),
    ctrl('WM1', 'wmain', '', 'Vesiliitäntä', 'Water inlet', 0, 0),
    ctrl('VV1', 'wvalve', '', 'Vesiventtiili', 'Supply-water valve', 600, 585, { rot: 90 }),
    ctrl('WT1', 'watertank', '', 'Vesisäiliö', 'Water container', 700, 575),
    ctrl('PS1', 'sink', '', 'Pesuallas', 'Sink', 780, 500),
    ctrl('TO1', 'wc', '', 'Vesi-WC', 'Water closet', 900, 530),
    ctrl('VJ1', 'svalve', '', 'Viemäriventtiili', 'Sewer valve', 780, 590, { rot: 90 }),
    ctrl('SO1', 'sout', '', 'Viemäriliitäntä', 'Sewer outlet', 0, 0),
    ctrl('SK1', 'elcab', '', 'Sähkökaappi', 'Electrical cabinet', 270, 550),
    ctrl('VG1', 'generator', '', 'Varavoimakone', 'Auxiliary generator', 445, 545),
    ctrl('LK1', 'linjakaappi', '', 'Linjakaappi 1', 'Line cabinet 1', 290, 290),
    ctrl('LK2', 'linjakaappi', '', 'Linjakaappi 2', 'Line cabinet 2', 1020, 140),
    ctrl('LK3', 'linjakaappi', '', 'Linjakaappi 3', 'Line cabinet 3', 575, 475),
    gauge,
    panel,
  ],
  lines: [
    line('A', 'Sisäänkäynti', 'Entrance', 'LK1', ['PO1', 'KO1', 'PL1']),
    line('B', 'Ilmanvaihto ja sähkö', 'Ventilation and power', 'LK2', ['VA1', 'IK1', 'PE1', 'SU1', 'PE2', 'SK1', 'VG1']),
    line('C', 'Vesi ja viemäri', 'Water and sewer', 'LK3', ['VV1', 'VJ1', 'PS1', 'TO1']),
  ],
  lights: [
    { id: 'H1', x: 140, y: 340, r: 70 }, { id: 'H2', x: 560, y: 340, r: 130 }, { id: 'H3', x: 900, y: 340, r: 110 },
    { id: 'H4', x: 370, y: 160, r: 100 }, { id: 'H5', x: 670, y: 160, r: 100 }, { id: 'H6', x: 940, y: 150, r: 90 },
    { id: 'H7', x: 370, y: 520, r: 100 }, { id: 'H8', x: 670, y: 520, r: 100 }, { id: 'H9', x: 940, y: 520, r: 90 },
    { id: 'T1', x: 400, y: 340, r: 130, backup: true }, { id: 'T2', x: 940, y: 160, r: 90, backup: true }, { id: 'T3', x: 700, y: 340, r: 110, backup: true },
  ],
  power: { generator: 'VG1' },
  sim: { entrances: [['PO1', 'KO1']], seals: ['PL1'], electrical: 'SK1' },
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
    ch({ id: 'ohitus', title: L('Sulkukäytöstä ohituskäyttöön', 'From sealed to bypass operation'), target: 'ohitus', startMode: 'sulku', start: { ...SEALED, ...REST },
      extra: { t: 'env', k: 'p', op: '>=', v: 0.14 }, hint: L('Paine-eron on noustava ennen aktivointia.', 'The differential pressure has to rise before activation.') }),
    ch({ id: 'sahkokatko', title: L('Suodatuskäyttö sähkökatkossa', 'Filtered operation in a blackout'), target: 'suodatus', startMode: 'ohitus', start: { ...BYPASS, ...REST },
      extra: P_FILTER, blackoutAt: 12, hint: L('Sähkö katkeaa. Tarkkaile mittareita.', 'Mains power will fail. Watch the instruments.') }),
    ch({ id: 'valmius', title: L('Suodatuskäytöstä valmiustilaan', 'From filtered operation to readiness'), target: 'valmius', startMode: 'suodatus', start: { ...FILTER, ...REST },
      hint: L('Palauta suoja valmiustilaan.', 'Return the shelter to readiness.') }),
  ],
});


l = mountOn(l, 'PO1', 'eteinen', 'w', 80, true);
l = mountOn(l, 'KO1', 'eteinen', 'e', 80, true);
l = mountOn(l, 'PL1', 'kaytava', 'e', 80, true);
l = mountOn(l, 'O1', 'pukuA', 's', 150, true);
l = mountOn(l, 'O2', 'pukuB', 's', 150, true);
l = mountOn(l, 'O3', 'ilma', 's', 120, false);
l = mountOn(l, 'O4', 'valine', 'n', 150, true);
l = mountOn(l, 'O5', 'pesu', 'n', 150, true);
l = mountOn(l, 'O6', 'wc', 'n', 120, true);
l = mountOn(l, 'TD1', 'pukuA', 'e', 130, true);
l = mountOn(l, 'UO1', 'ilma', 'e', 35, true);
l = mountOn(l, 'UL1', 'ilma', 'e', 150, true);
l = mountOn(l, 'WM1', 'pesu', 's', 80, true);
l = mountOn(l, 'SO1', 'pesu', 's', 240, true);
l = junction(l, 'j1', 'air', 886, 95);
l = junction(l, 'j2', 'air', 800, 125);
l = junction(l, 'j3', 'air', 560, 160);
l = junction(l, 'jw', 'water', 700, 520);
l = junction(l, 'js', 'sewer', 780, 545);
l = air(l, ['UO1.out', 'VA1.b'], ['VA1.a', 'IK1.b'], ['IK1.a', 'j1'], ['j1', 'PE1.b'], ['j1', 'SU1.b'], ['PE1.a', 'j2'], ['SU1.a', 'j2'], ['j2', 'j3'], ['j3', 'TP1.in'], ['j3', 'TP2.in'], ['EX1.out', 'PE2.a'], ['PE2.b', 'UL1.in']);
l = water(l, ['WM1.out', 'VV1.a'], ['VV1.b', 'jw'], ['jw', 'WT1.in'], ['jw', 'PS1.w'], ['jw', 'TO1.w']);
l = sewer(l, ['PS1.d', 'js'], ['TO1.d', 'js'], ['js', 'VJ1.a'], ['VJ1.b', 'SO1.in']);

export const school: Layout = { ...l, controls: l.controls.map((c) => { const d = c.id === 'IK1' ? withDrive(c, { electric: true, manual: true, speeds: 3 }) : c; return START[c.id] ? { ...d, initial: START[c.id] } : d; }) };
