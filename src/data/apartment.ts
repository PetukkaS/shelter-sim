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
const DOORS = { PO1: 'closed', KO1: 'closed', PL1: 'closed' };
const READY = { ...DOORS, IK1: 'low', PE1: 'open', PE2: 'open', SU1: 'idle', VA1: 'open', VG1: 'off', VV1: 'open', VJ1: 'open' };
const BYPASS = { ...DOORS, IK1: 'high', PE1: 'open', PE2: 'open', SU1: 'idle', VA1: 'open', VV1: 'open', VJ1: 'open' };
const SEALED = { ...DOORS, IK1: 'off', PE1: 'closed', PE2: 'closed', VA1: 'closed', VV1: 'closed', VJ1: 'closed' };
const FILTER = { ...DOORS, IK1: 'high', PE1: 'closed', PE2: 'half', SU1: 'inline', VA1: 'open', VV1: 'closed', VJ1: 'closed' };
const REST = { SK1: 'mains', VG1: 'off', SU1: 'idle' };

const gauge: Control = {
  ...ctrl('GA1', 'gauge', '', 'Virtausmittari', 'Flow gauge', 290, 140),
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
  ...ctrl('PA1', 'panel', '', 'Voimapaneeli', 'Power panel', 545, 245),
  initial: 'a',
  observe: { rules: [{ when: { SK1: 'mains' }, show: 'a' }, { when: { SK1: 'backup', VG1: 'run' }, show: 'b' }], fallback: 'idle' },
  note: L('Valo A: verkko. Valo B: vara käy. Kuvitteellinen.', 'Lamp A: mains. Lamp B: backup running. Fictional.'),
};

const START: Record<string, string> = { ...READY, SK1: 'mains' };
const P_FILTER = { t: 'env', k: 'p', op: '>=', v: 0.3 } as const;

let l: Layout = base({
  id: 'kerrostalo',
  name: L('Kerrostalon kellarisuoja', 'Apartment basement shelter'),
  blurb: L('Yksi sisäänkäynti, yksi linja ja yksinkertainen piirretty ilmareitti.', 'One entrance, one line and a simple drawn air route.'),
  world: { w: 750, h: 530 },
  rooms: [
    room('komerot', 'Varastokomerot', 'Storage cages', 60, 60, 190, 200, 'concrete'),
    room('sisaan', 'Eteinen', 'Vestibule', 60, 260, 190, 210, 'tile'),
    room('suoja', 'Suojatila', 'Shelter room', 250, 60, 260, 250, 'wood'),
    room('huolto', 'Huoltotila', 'Service area', 250, 310, 350, 160, 'concrete'),
    room('sahko', 'Sähkö', 'Power', 510, 60, 90, 250, 'concrete'),
    room('vesi', 'Vesi', 'Water', 600, 60, 90, 250, 'tile'),
  ],
  openings: [
    { id: 'a1', x: 100, y: 260, len: 60, dir: 'h' },
    { id: 'a3', x: 250, y: 350, len: 60, dir: 'v' },
    { id: 'a4', x: 255, y: 310, len: 60, dir: 'h' },
    { id: 'a5', x: 510, y: 110, len: 56, dir: 'v' },
    { id: 'a6', x: 530, y: 310, len: 50, dir: 'h' },
    { id: 'a8', x: 600, y: 110, len: 56, dir: 'v' },
  ],
  decor: [
    dec('indikaattori', 'indicator', 395, 215, 0, 232, 34),
    dec('kom1', 'lockers', 90, 130, 90, 120, 26),
    dec('kom2', 'lockers', 150, 130, 90, 120, 26),
    dec('kom3', 'lockers', 210, 130, 90, 120, 26),
    dec('laatikot1', 'crates', 120, 230),
    dec('hylly1', 'shelf', 190, 80, 0, 90, 16),
  ],
  controls: [
    ctrl('PO1', 'pdoor', '', 'Paineovi', 'Blast door', 0, 0),
    ctrl('KO1', 'gdoor', '', 'Kaasutiivis ovi', 'Gas-tight door', 0, 0),
    ctrl('PL1', 'pesc', '', 'Varapoistumisluukku', 'Escape hatch', 0, 0),
    ctrl('UO1', 'intake', '', 'Ulkoilman otto', 'Outside-air intake', 0, 0),
    ctrl('VA1', 'valve', '', 'Ulkoilmaventtiili', 'Outside-air valve', 520, 420),
    ctrl('IK1', 'fanunit', '', 'Ilmanvaihtokone', 'Ventilation unit', 430, 420),
    ctrl('PE1', 'damper', '', 'Ohituspelti', 'Bypass damper', 320, 380),
    ctrl('SU1', 'filter', '', 'Suodatinyksikkö', 'Filter unit', 316, 440),
    ctrl('TP1', 'diffuser', '', 'Tuloilmapääte', 'Supply terminal', 308, 270),
    ctrl('EX1', 'exhin', '', 'Poistoilman otto', 'Extract inlet', 380, 110),
    ctrl('PE2', 'damper', '', 'Poistoilmapelti', 'Exhaust damper', 450, 110),
    ctrl('UL1', 'outlet', '', 'Poistoilman ulospuhallus', 'Exhaust outlet', 0, 0),
    ctrl('WM1', 'wmain', '', 'Vesiliitäntä', 'Water inlet', 0, 0),
    ctrl('VV1', 'wvalve', '', 'Vesiventtiili', 'Supply-water valve', 645, 165, { rot: 90 }),
    ctrl('WT1', 'watertank', '', 'Vesisäiliö', 'Water container', 645, 240),
    ctrl('TO1', 'drytoilet', '', 'Kuivakäymälä', 'Dry toilet', 200, 330),
    { ...ctrl('FD1', 'floordrain', '', 'Lattiakaivo', 'Floor drain', 110, 335), trap: 'intact' },
    ctrl('WV1', 'wallvent', '', 'Seinäpelti (ei kanavaa)', 'Wall vent damper (no duct)', 0, 0, { initial: 'closed' }),
    ctrl('VJ1', 'svalve', '', 'Viemäriventtiili', 'Sewer valve', 110, 400, { rot: 90 }),
    ctrl('SO1', 'sout', '', 'Viemäriliitäntä', 'Sewer outlet', 0, 0),
    ctrl('SK1', 'elcab', '', 'Sähkökaappi', 'Electrical cabinet', 545, 100),
    ctrl('VG1', 'generator', '', 'Varavoimakone', 'Auxiliary generator', 545, 170),
    ctrl('LK1', 'linjakaappi', '', 'Linjakaappi', 'Line cabinet', 205, 300),
    gauge,
    panel,
  ],
  lines: [
    line('A', 'Suojan laitteet', 'Shelter equipment', 'LK1', ['PO1', 'KO1', 'PL1', 'VA1', 'IK1', 'PE1', 'SU1', 'PE2', 'SK1', 'VG1', 'VV1', 'VJ1', 'FD1', 'WV1']),
  ],
  lights: [
    { id: 'H1', x: 380, y: 160, r: 70 },
    { id: 'H2', x: 140, y: 400, r: 60 },
    { id: 'T1', x: 330, y: 130, r: 110, backup: true },
    { id: 'T2', x: 430, y: 400, r: 100, backup: true },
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
l = mountOn(l, 'PO1', 'sisaan', 's', 72, true);
l = mountOn(l, 'KO1', 'sisaan', 'e', 25, true);
l = mountOn(l, 'PL1', 'suoja', 'n', 170, true);
l = mountOn(l, 'UO1', 'huolto', 's', 320, true);
l = mountOn(l, 'UL1', 'suoja', 'n', 232, true);
l = mountOn(l, 'WM1', 'vesi', 'e', 40, true);
l = mountOn(l, 'SO1', 'sisaan', 's', 150, true);
// A standalone wall vent: no duct is drawn to it. It works because it sits in the wall.
l = mountOn(l, 'WV1', 'suoja', 'n', 60, true);
// The drawn network decides what each object does. Outside air -> valve -> unit -> (bypass | filter) -> terminal; extract -> damper -> outlet.
l = junction(l, 'j1', 'air', 362, 420);
l = junction(l, 'j2', 'air', 270, 405);
l = air(l, ['UO1.out', 'VA1.b'], ['VA1.a', 'IK1.b'], ['IK1.a', 'j1'], ['j1', 'PE1.b'], ['j1', 'SU1.b'], ['PE1.a', 'j2'], ['SU1.a', 'j2'], ['j2', 'TP1.in'], ['EX1.out', 'PE2.a'], ['PE2.b', 'UL1.in']);
l = water(l, ['WM1.out', 'VV1.a'], ['VV1.b', 'WT1.in']);
l = sewer(l, ['FD1.d', 'VJ1.a'], ['VJ1.b', 'SO1.in']);

/** Free play starts in readiness: every object begins in the Valmiustila position. */
export const apartment: Layout = { ...l, controls: l.controls.map((c) => { const d = c.id === 'IK1' ? withDrive(c, { electric: true, manual: true, speeds: 2 }) : c; return START[c.id] ? { ...d, initial: START[c.id] } : d; }) };
