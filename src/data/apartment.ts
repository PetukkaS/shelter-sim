import { air, base, ch, ctrl, dec, junction, L, line, mode, mountOn, room, sewer, water } from './build';
import { withDrive } from '../engine/drive';
import type { Control, Layout } from '../engine/types';

/**
 * Fictional compact apartment-building basement shelter, the simple example: one entrance with a blast door (PO1) and,
 * behind a small vestibule, a gas-tight door (KO1), an optional escape hatch (PL1), storage partitions and one line
 * cabinet that opens one line. Everything that matters to play is drawn: the duct from the outside-air intake through
 * the valve and the ventilation unit splits into a bypass damper and a filter and joins again at the supply terminal.
 * Equipment, numbering and the four operating columns are invented for play and describe no real facility or procedure.
 */
// WV1 is the one external opening that no duct or valve accounts for, and it can be closed by hand: every mode requires
// it shut (a game assumption, see docs/equipment-sources.md).
const DOORS = { PO1: 'closed', KO1: 'closed', PL1: 'closed', WV1: 'closed' };
const READY = { ...DOORS, IK1: 'low', PE1: 'open', PE2: 'open', SU1: 'idle', VA1: 'open', VG1: 'off', VV1: 'open', VJ1: 'open' };
const BYPASS = { ...DOORS, IK1: 'high', PE1: 'open', PE2: 'open', SU1: 'idle', VA1: 'open', VV1: 'open', VJ1: 'open' };
const SEALED = { ...DOORS, IK1: 'off', PE1: 'closed', PE2: 'closed', VA1: 'closed', VV1: 'closed', VJ1: 'closed' };
const FILTER = { ...DOORS, IK1: 'high', PE1: 'closed', PE2: 'half', SU1: 'inline', VA1: 'open', VV1: 'closed', VJ1: 'closed' };
const REST = { SK1: 'mains', VG1: 'off', SU1: 'idle' };

const gauge: Control = {
  ...ctrl('GA1', 'gauge', '', 'Virtausmittari', 'Flow gauge', 520, 215),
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
  ...ctrl('PA1', 'panel', '', 'Voimapaneeli', 'Power panel', 470, 86),
  initial: 'a',
  observe: { rules: [{ when: { SK1: 'mains' }, show: 'a' }, { when: { SK1: 'backup', VG1: 'run' }, show: 'b' }], fallback: 'idle' },
  note: L('Valo A: verkko. Valo B: vara käy.', 'Lamp A: mains. Lamp B: backup running.'),
};

const START: Record<string, string> = { ...READY, SK1: 'mains' };
const P_FILTER = { t: 'env', k: 'p', op: '>=', v: 0.3 } as const;

let l: Layout = base({
  id: 'kerrostalo',
  name: L('As Oy Koivurinne', 'Koivurinne apartment shelter'),
  blurb: L('Yksi irtaimistovarasto, selvä käytävä ja yksi linja.', 'One storage hall, a clear aisle and one line.'),
  world: { w: 880, h: 540 },
  rooms: [
    room('eteinen', 'Eteinen', 'Vestibule', 60, 180, 160, 160, 'tile'),
    room('varasto', 'Irtaimistovarasto', 'Storage hall', 220, 60, 600, 400, 'concrete'),
  ],
  openings: [],
  decor: [
    dec('hakki1', 'lockers', 390, 143, 0, 260, 66),
    dec('hakki2', 'lockers', 390, 390, 180, 260, 70),
  ],
  controls: [
    ctrl('PO1', 'pdoor', '', 'Paineovi', 'Blast door', 0, 0),
    ctrl('KO1', 'gdoor', '', 'Kaasutiivis ovi', 'Gas-tight door', 0, 0),
    ctrl('PL1', 'pesc', '', 'Varapoistumisluukku', 'Escape hatch', 0, 0),
    ctrl('UO1', 'intake', '', 'Ulkoilman otto', 'Outside-air intake', 0, 0),
    ctrl('VA1', 'valve', '', 'Ulkoilmaventtiili', 'Outside-air valve', 772, 100),
    ctrl('IK1', 'fanunit', '', 'Ilmanvaihtokone', 'Ventilation unit', 690, 100),
    ctrl('PE1', 'damper', '', 'Ohituspelti', 'Bypass damper', 598, 100),
    ctrl('SU1', 'filter', '', 'Suodatinyksikkö', 'Filter unit', 606, 162),
    ctrl('TP1', 'diffuser', '', 'Tuloilmapääte', 'Supply terminal', 556, 205, { rot: 90 }),
    ctrl('EX1', 'exhin', '', 'Poistoilman otto', 'Extract inlet', 660, 160),
    ctrl('PE2', 'damper', '', 'Poistoilmapelti', 'Exhaust damper', 740, 150),
    ctrl('UL1', 'outlet', '', 'Poistoilman ulospuhallus', 'Exhaust outlet', 0, 0),
    ctrl('WM1', 'wmain', '', 'Vesiliitäntä', 'Water inlet', 0, 0),
    ctrl('VV1', 'wvalve', '', 'Vesiventtiili', 'Supply-water valve', 640, 350, { rot: 90 }),
    ctrl('WT1', 'watertank', '', 'Vesisäiliö', 'Water container', 700, 350),
    ctrl('TO1', 'drytoilet', '', 'Kuivakäymälä', 'Dry toilet', 775, 355),
    { ...ctrl('FD1', 'floordrain', '', 'Lattiakaivo', 'Floor drain', 610, 430), trap: 'intact' },
    ctrl('WV1', 'wallvent', '', 'Seinäpelti (ei kanavaa)', 'Wall vent damper (no duct)', 0, 0, { initial: 'closed' }),
    ctrl('VJ1', 'svalve', '', 'Viemäriventtiili', 'Sewer valve', 560, 430, { rot: 90 }),
    ctrl('SO1', 'sout', '', 'Viemäriliitäntä', 'Sewer outlet', 0, 0),
    ctrl('SK1', 'elcab', '', 'Sähkökaappi', 'Electrical cabinet', 790, 300),
    ctrl('VG1', 'generator', '', 'Varavoimakone', 'Auxiliary generator', 735, 420),
    ctrl('LK1', 'linjakaappi', '', 'Linjakaappi', 'Line cabinet', 680, 215),
    gauge,
    panel,
  ],
  lines: [
    line('A', 'Suojan laitteet', 'Shelter equipment', 'LK1', ['PO1', 'KO1', 'PL1', 'VA1', 'IK1', 'PE1', 'SU1', 'PE2', 'SK1', 'VG1', 'VV1', 'VJ1', 'FD1', 'WV1']),
  ],
  lights: [
    { id: 'H1', x: 140, y: 260, r: 70 },
    { id: 'H2', x: 520, y: 260, r: 120 },
    { id: 'H3', x: 700, y: 120, r: 80 },
    { id: 'H4', x: 700, y: 380, r: 80 },
    { id: 'T1', x: 440, y: 260, r: 110, backup: true },
    { id: 'T2', x: 700, y: 130, r: 90, backup: true },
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
    ch({
      id: 'sulku', title: L('Valmiustilasta sulkukäyttöön', 'From readiness to sealed operation'), target: 'sulku', startMode: 'valmius', start: { ...READY, ...REST },
      hint: L('Pyydä sulkukäyttö ja tutki suoja.', 'Request sealed operation and inspect the shelter.'),
    }),
    ch({
      id: 'suodatus', title: L('Sulkukäytöstä suodatuskäyttöön', 'From sealed to filtered operation'), target: 'suodatus', startMode: 'sulku', start: { ...SEALED, ...REST },
      extra: P_FILTER, hint: L('Paine-eron on noustava ennen aktivointia.', 'The differential pressure has to rise before activation.'),
    }),
    ch({
      id: 'sahkokatko', title: L('Suodatuskäyttö sähkökatkossa', 'Filtered operation in a blackout'), target: 'suodatus', startMode: 'ohitus', start: { ...BYPASS, ...REST },
      extra: P_FILTER, blackoutAt: 10, hint: L('Sähkö katkeaa. Tarkkaile mittareita.', 'Mains power will fail. Watch the instruments.'),
    }),
    ch({
      id: 'valmius', title: L('Suodatuskäytöstä takaisin valmiustilaan', 'Back to readiness from filtered operation'), target: 'valmius', startMode: 'suodatus', start: { ...FILTER, ...REST },
      hint: L('Palauta suoja valmiustilaan.', 'Return the shelter to readiness.'),
    }),
  ],
});

// Wall-mounted objects sit on their wall; the doors own their openings.
l = mountOn(l, 'PO1', 'eteinen', 'w', 80, true);
l = mountOn(l, 'KO1', 'eteinen', 'e', 80, true);
l = mountOn(l, 'PL1', 'varasto', 'e', 200, false);
l = mountOn(l, 'UO1', 'varasto', 'e', 40, false);
l = mountOn(l, 'UL1', 'varasto', 'n', 540, true);
l = mountOn(l, 'WM1', 'varasto', 's', 350, true);
l = mountOn(l, 'SO1', 'varasto', 's', 450, true);
l = mountOn(l, 'WV1', 'varasto', 'n', 330, true);
l = junction(l, 'j1', 'air', 640, 100);
l = junction(l, 'j2', 'air', 556, 128);
l = air(l, ['UO1.out', 'VA1.b'], ['VA1.a', 'IK1.b'], ['IK1.a', 'j1'], ['j1', 'PE1.b'], ['j1', 'SU1.b'], ['PE1.a', 'j2'], ['SU1.a', 'j2'], ['j2', 'TP1.in'], ['EX1.out', 'PE2.a'], ['PE2.b', 'UL1.in']);
l = water(l, ['WM1.out', 'VV1.a'], ['VV1.b', 'WT1.in']);
l = sewer(l, ['FD1.d', 'VJ1.a'], ['VJ1.b', 'SO1.in']);

/** Free play starts in readiness: every object begins in the Valmiustila position. */
export const apartment: Layout = { ...l, controls: l.controls.map((c) => { const d = c.id === 'IK1' ? withDrive(c, { electric: true, manual: true, speeds: 2 }) : c; return START[c.id] ? { ...d, initial: START[c.id] } : d; }) };
