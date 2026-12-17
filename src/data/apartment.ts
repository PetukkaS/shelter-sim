import { base, ch, ctrl, dec, L, mode, room } from './build';
import type { Control, Layout } from '../engine/types';

/**
 * Fictional compact apartment-building basement shelter. Equipment, numbering and the four operating columns
 * are invented for play. They do not describe a real facility or any real procedure.
 */
const DOORS = { PO1: 'closed', KO1: 'closed', PL1: 'closed' };
const READY = { ...DOORS, IK1: 'low', PE1: 'open', PE2: 'open', SU1: 'idle', VA1: 'open', VG1: 'off', VV1: 'open', VJ1: 'open' };
const BYPASS = { ...DOORS, IK1: 'high', PE1: 'open', PE2: 'open', SU1: 'idle', VA1: 'open', VV1: 'open', VJ1: 'open' };
const SEALED = { ...DOORS, IK1: 'off', PE1: 'closed', PE2: 'closed', VA1: 'closed', VV1: 'closed', VJ1: 'closed' };
const FILTER = { ...DOORS, IK1: 'high', PE1: 'open', PE2: 'half', SU1: 'inline', VA1: 'open', VV1: 'closed', VJ1: 'closed' };

/** Starting positions for every object not named by a mode column. */
const REST = { SK1: 'mains', VG1: 'off', SU1: 'idle' };

const gauge: Control = {
  ...ctrl('GA1', 'gauge', 'mittarit', 'Virtausmittari', 'Flow gauge', 440, 125),
  initial: 'low',
  observe: {
    rules: [
      { when: { IK1: 'high', PE1: 'open', VA1: 'open' }, show: 'high' },
      { when: { IK1: 'high' }, show: 'mid' },
      { when: { IK1: 'low' }, show: 'mid' },
    ],
    fallback: 'low',
  },
  note: L('Kuvitteellinen lukema: seuraa puhaltimen, pellin ja venttiilin asentoa.', 'Fictional reading: follows fan, damper and valve positions.'),
};
const panel: Control = {
  ...ctrl('PA1', 'panel', 'mittarit', 'Voimapaneeli', 'Power panel', 335, 125),
  initial: 'idle',
  observe: { rules: [{ when: { SK1: 'mains' }, show: 'a' }, { when: { SK1: 'backup', VG1: 'run' }, show: 'b' }], fallback: 'idle' },
  note: L('Valo A: verkko. Valo B: vara käy. Kuvitteellinen.', 'Lamp A: mains. Lamp B: backup running. Fictional.'),
};

const START: Record<string, string> = { ...READY, SK1: 'mains' };
const raw: Layout = base({
  id: 'kerrostalo',
  name: L('Kerrostalon kellarisuoja', 'Apartment basement shelter'),
  blurb: L('Yksi sisäänkäynti, huoltotila ja kaksi linjakaappia.', 'One entrance, a service area and two line cabinets.'),
  world: { w: 660, h: 530 },
  rooms: [
    room('komerot', 'Varastokomerot', 'Storage cages', 60, 60, 190, 200, 'concrete'),
    room('sisaan', 'Sisäänkäynti', 'Entrance', 60, 260, 190, 210, 'tile'),
    room('suoja', 'Suojatila', 'Shelter room', 250, 60, 260, 250, 'wood'),
    room('huolto', 'Huoltotila', 'Service area', 250, 310, 350, 160, 'concrete'),
    room('sahko', 'Sähkö ja vesi', 'Power and water', 510, 60, 90, 250, 'concrete'),
  ],
  openings: [
    { id: 'a1', x: 100, y: 260, len: 60, dir: 'h' },
    { id: 'a2', x: 250, y: 262, len: 48, dir: 'v' },
    { id: 'a3', x: 250, y: 350, len: 60, dir: 'v' },
    { id: 'a4', x: 300, y: 310, len: 56, dir: 'h' },
    { id: 'a5', x: 510, y: 110, len: 56, dir: 'v' },
    { id: 'a6', x: 530, y: 310, len: 50, dir: 'h' },
    { id: 'a7', x: 100, y: 470, len: 64, dir: 'h' },
  ],
  decor: [
    dec('indikaattori', 'indicator', 380, 222, 0, 232, 34),
    dec('kom1', 'lockers', 90, 130, 90, 120, 26),
    dec('kom2', 'lockers', 150, 130, 90, 120, 26),
    dec('kom3', 'lockers', 210, 130, 90, 120, 26),
    dec('laatikot1', 'crates', 120, 230),
    dec('hylly1', 'shelf', 190, 80, 0, 90, 16),
    dec('portaat1', 'stairs', 210, 400),
    dec('penkki1', 'bench', 340, 270, 0, 100, 18),
    dec('penkki2', 'bench', 460, 270, 0, 80, 18),
    dec('vuode1', 'bunk', 290, 190),
    dec('vuode2', 'bunk', 290, 150),
    dec('kanava1', 'duct', 410, 330, 0, 240, 14),
    dec('putki1', 'pipe', 525, 160, 90, 130, 8),
    dec('putki2', 'pipe', 542, 215, 90, 70, 8),
    dec('kaapeli1', 'cabletray', 575, 190, 90, 120, 8),
    dec('kanisteri1', 'fuelcan', 585, 160),
    dec('pilari1', 'pillar', 250, 310),
  ],
  groups: [
    { id: 'ovet', name: L('Ovet ja luukut', 'Doors and hatches') },
    { id: 'ilma', name: L('Ilmanvaihto', 'Ventilation') },
    { id: 'sahko', name: L('Sähkö', 'Power') },
    { id: 'vesi', name: L('Vesi ja viemäri', 'Water and sewer') },
    { id: 'mittarit', name: L('Mittarit', 'Instruments') },
    { id: 'kaapit', name: L('Linjakaapit', 'Line cabinets') },
  ],
  controls: [
    ctrl('PO1', 'pdoor', 'ovet', 'Paineovi', 'Pressure door', 132, 470),
    ctrl('KO1', 'gdoor', 'ovet', 'Kaasutiivis ovi', 'Gas-tight door', 250, 287, { rot: 90 }),
    ctrl('PL1', 'pesc', 'ovet', 'Varapoistumisluukku', 'Escape hatch', 480, 95),
    ctrl('IK1', 'fanunit', 'ilma', 'Ilmanvaihtokone', 'Ventilation unit', 315, 375),
    ctrl('PE1', 'damper', 'ilma', 'Tuloilmapelti', 'Supply damper', 395, 380),
    ctrl('SU1', 'filter', 'ilma', 'Suodatinyksikkö', 'Filter unit', 465, 385),
    ctrl('PE2', 'damper', 'ilma', 'Poistoilmapelti', 'Exhaust damper', 545, 380),
    ctrl('VA1', 'valve', 'ilma', 'Ulkoilmaventtiili', 'Outside-air valve', 300, 440),
    ctrl('SK1', 'elcab', 'sahko', 'Sähkökaappi', 'Electrical cabinet', 555, 100),
    ctrl('VG1', 'generator', 'sahko', 'Varavoimakone', 'Auxiliary generator', 555, 150),
    ctrl('VV1', 'wvalve', 'vesi', 'Vesiventtiili', 'Supply-water valve', 555, 205),
    ctrl('VJ1', 'svalve', 'vesi', 'Viemäriventtiili', 'Sewer valve', 555, 245),
    ctrl('LK1', 'linjakaappi', 'kaapit', 'Linjakaappi 1', 'Line cabinet 1', 430, 440),
    ctrl('LK2', 'linjakaappi', 'kaapit', 'Linjakaappi 2', 'Line cabinet 2', 555, 288),
    gauge,
    panel,
  ],
  lines: [
    {
      id: 'L1', name: L('Ilmanvaihto ja sulut', 'Ventilation and closures'), cabinet: 'LK1',
      members: [
        { c: 'IK1', tag: '1' }, { c: 'PE1', tag: '2' }, { c: 'SU1', tag: '3' }, { c: 'PE2', tag: '4' }, { c: 'VA1', tag: '5' },
        { c: 'GA1', tag: '6' }, { c: 'PO1', tag: '7' }, { c: 'KO1', tag: '8' }, { c: 'PL1', tag: '9' },
      ],
    },
    {
      id: 'L2', name: L('Sähkö ja vesi', 'Power and water'), cabinet: 'LK2',
      members: [{ c: 'SK1', tag: '11' }, { c: 'VG1', tag: '12' }, { c: 'PA1', tag: '13' }, { c: 'VV1', tag: '14' }, { c: 'VJ1', tag: '15' }],
    },
  ],
  lights: [
    { id: 'H1', x: 380, y: 160, r: 70 },
    { id: 'H2', x: 140, y: 400, r: 60 },
    { id: 'T1', x: 330, y: 130, r: 110, backup: true },
    { id: 'T2', x: 430, y: 400, r: 100, backup: true },
  ],
  power: { generator: 'VG1' },
  modes: [
    { ...mode('valmius', 'Valmiustila', 'Readiness', READY), term: 'valmiustila' },
    { ...mode('ohitus', 'Ohituskäyttö', 'Bypass operation', BYPASS), term: 'ohituskaytto' },
    { ...mode('sulku', 'Sulkukäyttö', 'Sealed operation', SEALED), term: 'sulkukaytto' },
    { ...mode('suodatus', 'Suodatuskäyttö', 'Filtered operation', FILTER), term: 'suodatuskaytto' },
  ],
  challenges: [
    ch({
      id: 'sulku', title: L('Valmiustilasta sulkukäyttöön', 'From readiness to sealed operation'), target: 'sulku', startMode: 'valmius', start: { ...READY, ...REST },
      hint: L('Vertaa sarakkeita. Sulje ilmatiet ja vesi sekä viemäri.', 'Compare the columns. Close the air paths, water and sewer.'),
    }),
    ch({
      id: 'suodatus', title: L('Sulkukäytöstä suodatuskäyttöön', 'From sealed to filtered operation'), target: 'suodatus', startMode: 'sulku', start: { ...SEALED, ...REST },
      extra: { t: 'is', c: 'GA1', s: 'high' },
      hint: L('Mittarin on näytettävä korkeaa. Katso linjakortti L1.', 'The gauge must read high. See line card L1.'),
    }),
    ch({
      id: 'sahkokatko', title: L('Suodatuskäyttö sähkökatkossa', 'Filtered operation in a blackout'), target: 'suodatus', startMode: 'ohitus', start: { ...BYPASS, ...REST },
      extra: { t: 'is', c: 'PA1', s: 'b' }, blackoutAt: 10,
      hint: L('Sähkö katkeaa. Vara linjalla L2, suodatus linjalla L1.', 'Mains will fail. Backup on line L2, filtering on line L1.'),
    }),
    ch({
      id: 'valmius', title: L('Suodatuskäytöstä takaisin valmiustilaan', 'Back to readiness from filtered operation'), target: 'valmius', startMode: 'suodatus', start: { ...FILTER, ...REST },
      hint: L('Tuo vesi ja viemäri takaisin käyttöön.', 'Reopen water and sewer.'),
    }),
  ],
});

/** Free play starts in readiness: every object begins in the Valmiustila position. */
export const apartment: Layout = { ...raw, controls: raw.controls.map((c) => (START[c.id] ? { ...c, initial: START[c.id] } : c)) };
