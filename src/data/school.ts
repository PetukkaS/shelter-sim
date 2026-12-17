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
  ...ctrl('GA1', 'gauge', '', 'Virtausmittari', 'Flow gauge', 805, 205),
  initial: 'mid',
  observe: {
    rules: [
      { when: { IK1: 'high', PE1: 'open', VA1: 'open' }, show: 'high' },
      { when: { IK1: 'high', VA1: 'open' }, show: 'mid' },
      { when: { IK1: 'low', VA1: 'open' }, show: 'mid' },
    ],
    fallback: 'low',
  },
  note: L('Kuvitteellinen lukema: seuraa puhaltimen, pellin ja venttiilin asentoa.', 'Fictional reading: follows fan, damper and valve positions.'),
};
const panel: Control = {
  ...ctrl('PA1', 'panel', '', 'Voimapaneeli', 'Power panel', 840, 480),
  initial: 'a',
  observe: { rules: [{ when: { SK1: 'mains' }, show: 'a' }, { when: { SK1: 'backup', VG1: 'run' }, show: 'b' }], fallback: 'idle' },
  note: L('Valo A: verkko. Valo B: vara käy. Kuvitteellinen.', 'Lamp A: mains. Lamp B: backup running. Fictional.'),
};

const START: Record<string, string> = { ...READY, SK1: 'mains' };
const P_FILTER = { t: 'env', k: 'p', op: '>=', v: 0.3 } as const;

let l: Layout = base({
  id: 'koulu',
  name: L('Koulun yhteisösuoja', 'School community shelter'),
  blurb: L('Haarautuva ilmareitti, rinnakkainen suodatin ja kolme linjakaappia.', 'A branching air route, a parallel filter and three line cabinets.'),
  world: { w: 940, h: 580 },
  rooms: [
    room('eteinen', 'Eteinen', 'Vestibule', 60, 60, 160, 200, 'tile'),
    room('sali', 'Suojasali', 'Shelter hall', 220, 60, 340, 260, 'wood'),
    room('ilma', 'Ilmanvaihtotila', 'Ventilation room', 560, 60, 320, 260, 'concrete'),
    room('varasto', 'Varasto', 'Storage', 60, 260, 160, 260, 'concrete'),
    room('vesi', 'Vesi ja viemäri', 'Water and sewer', 220, 320, 340, 200, 'tile'),
    room('sahko', 'Sähkötila', 'Power room', 560, 320, 320, 200, 'concrete'),
  ],
  openings: [
    { id: 'a3', x: 560, y: 110, len: 56, dir: 'v' }, { id: 'a4', x: 300, y: 320, len: 60, dir: 'h' },
    { id: 'a5', x: 680, y: 320, len: 50, dir: 'h' }, { id: 'a6', x: 560, y: 380, len: 56, dir: 'v' },
    { id: 'a7', x: 100, y: 260, len: 60, dir: 'h' }, { id: 'a8', x: 220, y: 380, len: 56, dir: 'v' },
  ],
  decor: [
    dec('indikaattori', 'indicator', 390, 225, 0, 232, 34),
    dec('kom1', 'lockers', 90, 340, 90, 120, 26), dec('kom2', 'lockers', 150, 340, 90, 120, 26), dec('laatikot1', 'crates', 150, 460),
  ],
  controls: [
    ctrl('PO1', 'pdoor', '', 'Paineovi', 'Blast door', 0, 0),
    ctrl('KO1', 'gdoor', '', 'Kaasutiivis ovi', 'Gas-tight door', 0, 0),
    ctrl('PL1', 'pesc', '', 'Varapoistumisluukku', 'Escape hatch', 0, 0),
    ctrl('UO1', 'intake', '', 'Ulkoilman otto', 'Outside-air intake', 0, 0),
    ctrl('VA1', 'valve', '', 'Ulkoilmaventtiili', 'Outside-air valve', 835, 150),
    ctrl('IK1', 'fanunit', '', 'Ilmanvaihtokone', 'Ventilation unit', 770, 150),
    ctrl('PE1', 'damper', '', 'Ohituspelti', 'Bypass damper', 685, 115),
    ctrl('SU1', 'filter', '', 'Suodatinyksikkö', 'Filter unit', 681, 195),
    ctrl('TP1', 'diffuser', '', 'Tuloilmapääte 1', 'Supply terminal 1', 330, 130),
    ctrl('TP2', 'diffuser', '', 'Tuloilmapääte 2', 'Supply terminal 2', 460, 130),
    ctrl('EX1', 'exhin', '', 'Poistoilman otto', 'Extract inlet', 480, 270),
    ctrl('PE2', 'damper', '', 'Poistoilmapelti', 'Exhaust damper', 700, 270),
    ctrl('UL1', 'outlet', '', 'Poistoilman ulospuhallus', 'Exhaust outlet', 0, 0),
    ctrl('WM1', 'wmain', '', 'Vesiliitäntä', 'Water inlet', 0, 0),
    ctrl('VV1', 'wvalve', '', 'Vesiventtiili', 'Supply-water valve', 320, 440, { rot: 90 }),
    ctrl('WT1', 'watertank', '', 'Vesisäiliö', 'Water container', 320, 380),
    ctrl('TO1', 'wc', '', 'Vesi-WC', 'Water closet', 450, 385),
    ctrl('PS1', 'sink', '', 'Pesuallas', 'Sink', 385, 395),
    ctrl('VJ1', 'svalve', '', 'Viemäriventtiili', 'Sewer valve', 440, 450, { rot: 90 }),
    ctrl('SO1', 'sout', '', 'Viemäriliitäntä', 'Sewer outlet', 0, 0),
    ctrl('SK1', 'elcab', '', 'Sähkökaappi', 'Electrical cabinet', 620, 380),
    ctrl('VG1', 'generator', '', 'Varavoimakone', 'Auxiliary generator', 740, 400),
    ctrl('LK1', 'linjakaappi', '', 'Linjakaappi 1', 'Line cabinet 1', 190, 215),
    ctrl('LK2', 'linjakaappi', '', 'Linjakaappi 2', 'Line cabinet 2', 600, 240),
    ctrl('LK3', 'linjakaappi', '', 'Linjakaappi 3', 'Line cabinet 3', 830, 440),
    gauge,
    panel,
  ],
  lines: [
    line('A', 'Sisäänkäynti', 'Entrance', 'LK1', ['PO1', 'KO1', 'PL1']),
    line('B', 'Ilmanvaihto ja suodatus', 'Ventilation and filtering', 'LK2', ['VA1', 'IK1', 'PE1', 'SU1', 'PE2']),
    line('C', 'Sähkö, vesi ja viemäri', 'Power, water and sewer', 'LK3', ['SK1', 'VG1', 'VV1', 'VJ1', 'PS1']),
  ],
  lights: [
    { id: 'H1', x: 390, y: 170, r: 90 }, { id: 'H2', x: 140, y: 150, r: 60 }, { id: 'H3', x: 390, y: 430, r: 70 },
    { id: 'T1', x: 330, y: 180, r: 110, backup: true }, { id: 'T2', x: 720, y: 170, r: 90, backup: true }, { id: 'T3', x: 720, y: 420, r: 100, backup: true },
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

l = mountOn(l, 'PO1', 'eteinen', 'n', 72, true);
l = mountOn(l, 'KO1', 'eteinen', 'e', 78, true);
l = mountOn(l, 'PL1', 'sali', 'n', 250, true);
l = mountOn(l, 'UO1', 'ilma', 'e', 90, true);
l = mountOn(l, 'UL1', 'ilma', 'e', 210, true);
l = mountOn(l, 'WM1', 'vesi', 's', 100, true);
l = mountOn(l, 'SO1', 'vesi', 's', 280, true);
l = junction(l, 'j1', 'air', 715, 150);
l = junction(l, 'j2', 'air', 635, 150);
l = junction(l, 'j3', 'air', 590, 150);
l = air(l, ['UO1.out', 'VA1.b'], ['VA1.a', 'IK1.b'], ['IK1.a', 'j1'], ['j1', 'PE1.b'], ['j1', 'SU1.b'], ['PE1.a', 'j2'], ['SU1.a', 'j2'], ['j2', 'j3'], ['j3', 'TP1.in'], ['j3', 'TP2.in'], ['EX1.out', 'PE2.a'], ['PE2.b', 'UL1.in']);
l = junction(l, 'jw', 'water', 385, 340);
l = junction(l, 'js', 'sewer', 420, 432);
l = water(l, ['WM1.out', 'VV1.a'], ['VV1.b', 'jw'], ['jw', 'WT1.in'], ['jw', 'PS1.w'], ['jw', 'TO1.w']);
l = sewer(l, ['TO1.d', 'js'], ['PS1.d', 'js'], ['js', 'VJ1.a'], ['VJ1.b', 'SO1.in']);

export const school: Layout = { ...l, controls: l.controls.map((c) => { const d = c.id === 'IK1' ? withDrive(c, { electric: true, manual: true, speeds: 3 }) : c; return START[c.id] ? { ...d, initial: START[c.id] } : d; }) };
