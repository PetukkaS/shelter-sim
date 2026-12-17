import { base, ch, ctrl, dec, L, mode, room } from './build';
import type { Control, Layout } from '../engine/types';

/**
 * Fictional rock shelter: two entrance areas, ventilation with a filter bank, backup electricity and water services.
 * Five line cabinets. GA1 is shared by the two ventilation lines, PA1 by the electricity and water lines.
 */
const DOORS = { PO1: 'closed', KO1: 'closed', PO2: 'closed', KO2: 'closed', PL1: 'closed' };
const READY = { ...DOORS, IK1: 'low', IK2: 'low', PE1: 'open', PE2: 'open', PE3: 'closed', SU1: 'idle', SU2: 'idle', VA1: 'open', VG1: 'off', VV1: 'open', VV2: 'open', VJ1: 'open', VJ2: 'open' };
const BYPASS = { ...DOORS, IK1: 'high', IK2: 'high', PE1: 'open', PE2: 'open', PE3: 'open', SU1: 'idle', SU2: 'idle', VA1: 'open', VV1: 'open', VV2: 'open', VJ1: 'open', VJ2: 'open' };
const SEALED = { ...DOORS, IK1: 'off', IK2: 'off', PE1: 'closed', PE2: 'closed', PE3: 'closed', VA1: 'closed', VV1: 'closed', VV2: 'closed', VJ1: 'closed', VJ2: 'closed' };
const FILTER = { ...DOORS, IK1: 'high', IK2: 'low', PE1: 'open', PE2: 'half', PE3: 'closed', SU1: 'inline', SU2: 'inline', VA1: 'open', VV1: 'closed', VV2: 'open', VJ1: 'closed', VJ2: 'closed' };
const REST = { SK1: 'mains', VG1: 'off', SU1: 'idle', SU2: 'idle' };

const rules = (a: Record<string, string>, show: string) => ({ when: a, show });
const gauge1: Control = {
  ...ctrl('GA1', 'gauge', 'mittarit', 'Tuloilmamittari', 'Supply gauge', 1045, 110), initial: 'mid',
  observe: { rules: [rules({ IK1: 'high', PE1: 'open', VA1: 'open' }, 'high'), rules({ IK1: 'high' }, 'mid'), rules({ IK1: 'low' }, 'mid')], fallback: 'low' },
  note: L('Kuvitteellinen lukema: seuraa tulopuhaltimen, pellin ja venttiilin asentoa.', 'Fictional reading: follows supply fan, damper and valve positions.'),
};
const gauge2: Control = {
  ...ctrl('GA2', 'gauge', 'mittarit', 'Poistoilmamittari', 'Exhaust gauge', 1045, 205), initial: 'mid',
  observe: { rules: [rules({ IK2: 'high', PE2: 'open' }, 'high'), rules({ IK2: 'high' }, 'mid'), rules({ IK2: 'low' }, 'mid')], fallback: 'low' },
  note: L('Kuvitteellinen lukema: seuraa poistopuhaltimen ja pellin asentoa.', 'Fictional reading: follows exhaust fan and damper positions.'),
};
const panel: Control = {
  ...ctrl('PA1', 'panel', 'mittarit', 'Voimapaneeli', 'Power panel', 990, 350), initial: 'a',
  observe: { rules: [rules({ SK1: 'mains' }, 'a'), rules({ SK1: 'backup', VG1: 'run' }, 'b')], fallback: 'idle' },
  note: L('Valo A: verkko. Valo B: vara käy. Kuvitteellinen.', 'Lamp A: mains. Lamp B: backup running. Fictional.'),
};
const START: Record<string, string> = { ...READY, SK1: 'mains' };

const raw: Layout = base({
  id: 'halli',
  name: L('Kallioon louhittu suoja', 'Rock-cut shelter'),
  blurb: L('Kaksi sisäänkäyntiä, viisi linjakaappia ja jaetut mittarit.', 'Two entrances, five line cabinets and shared instruments.'),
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
    { id: 'o1', x: 60, y: 110, len: 64, dir: 'v' }, { id: 'o2', x: 60, y: 600, len: 64, dir: 'v' },
    { id: 'o3', x: 260, y: 185, len: 60, dir: 'v' }, { id: 'o4', x: 260, y: 505, len: 50, dir: 'v' },
    { id: 'o5', x: 400, y: 160, len: 60, dir: 'h' }, { id: 'o6', x: 780, y: 200, len: 60, dir: 'v' },
    { id: 'o7', x: 780, y: 380, len: 60, dir: 'v' }, { id: 'o8', x: 780, y: 495, len: 56, dir: 'v' },
    { id: 'o9', x: 880, y: 320, len: 50, dir: 'h' }, { id: 'o10', x: 900, y: 480, len: 50, dir: 'h' },
    { id: 'o11', x: 400, y: 560, len: 60, dir: 'h' }, { id: 'o12', x: 140, y: 260, len: 0, dir: 'h' },
  ].filter((o) => o.len > 0).map((o) => o as { id: string; x: number; y: number; len: number; dir: 'h' | 'v' }),
  decor: [
    dec('indikaattori', 'indicator', 520, 360, 0, 232, 34),
    dec('kentta', 'court', 520, 360, 0, 400, 220),
    dec('penkki1', 'bench', 360, 200, 0, 120, 18), dec('penkki2', 'bench', 660, 200, 0, 120, 18), dec('penkki3', 'bench', 360, 520, 0, 120, 18), dec('penkki4', 'bench', 660, 520, 0, 120, 18),
    dec('pilari1', 'pillar', 520, 210), dec('pilari2', 'pillar', 520, 510),
    dec('vl1', 'crates', 330, 110), dec('vl2', 'shelf', 480, 90, 0, 150, 18), dec('vl3', 'stackedBoards', 700, 120), dec('hu1', 'cabinet', 340, 630, 0, 90, 22), dec('hu2', 'sink', 640, 630),
    dec('portaat1', 'stairs', 190, 160, 0, 50, 80), dec('penkki5', 'bench', 150, 640, 0, 100, 18), dec('laatikot1', 'crates', 120, 540),
    dec('kanava1', 'duct', 900, 165, 0, 220, 14), dec('kanava2', 'duct', 900, 250, 0, 160, 14), dec('putki1', 'pipe', 900, 570, 0, 200, 8), dec('putki2', 'pipe', 900, 650, 0, 200, 8),
    dec('kaapeli1', 'cabletray', 930, 400, 0, 200, 8), dec('kanisteri1', 'fuelcan', 1050, 440),
  ],
  groups: [
    { id: 'ovet', name: L('Ovet ja luukut', 'Doors and hatches') }, { id: 'ilma', name: L('Ilmanvaihto', 'Ventilation') },
    { id: 'sahko', name: L('Sähkö', 'Power') }, { id: 'vesi', name: L('Vesi ja viemäri', 'Water and sewer') },
    { id: 'mittarit', name: L('Mittarit', 'Instruments') }, { id: 'kaapit', name: L('Linjakaapit', 'Line cabinets') },
  ],
  controls: [
    ctrl('PO1', 'pdoor', 'ovet', 'Paineovi A', 'Pressure door A', 60, 142, { rot: 90 }),
    ctrl('KO1', 'gdoor', 'ovet', 'Kaasutiivis ovi A', 'Gas-tight door A', 260, 215, { rot: 90 }),
    ctrl('PO2', 'pdoor', 'ovet', 'Paineovi B', 'Pressure door B', 60, 632, { rot: 90 }),
    ctrl('KO2', 'gdoor', 'ovet', 'Kaasutiivis ovi B', 'Gas-tight door B', 260, 530, { rot: 90 }),
    ctrl('PL1', 'pesc', 'ovet', 'Varapoistumisluukku', 'Escape hatch', 735, 215),
    ctrl('IK1', 'fanunit', 'ilma', 'Tulopuhallin', 'Supply fan', 830, 110),
    ctrl('PE1', 'damper', 'ilma', 'Tuloilmapelti', 'Supply damper', 910, 115),
    ctrl('PE3', 'damper', 'ilma', 'Ohituspelti', 'Bypass damper', 985, 115),
    ctrl('SU1', 'filter', 'ilma', 'Suodatin 1', 'Filter 1', 830, 200),
    ctrl('SU2', 'filter', 'ilma', 'Suodatin 2', 'Filter 2', 890, 200),
    ctrl('PE2', 'damper', 'ilma', 'Poistoilmapelti', 'Exhaust damper', 960, 205),
    ctrl('IK2', 'fanunit', 'ilma', 'Poistopuhallin', 'Exhaust fan', 840, 270),
    ctrl('VA1', 'valve', 'ilma', 'Ulkoilmaventtiili', 'Outside-air valve', 930, 270),
    ctrl('SK1', 'elcab', 'sahko', 'Sähkökaappi', 'Electrical cabinet', 850, 360),
    ctrl('VG1', 'generator', 'sahko', 'Varavoimakone', 'Auxiliary generator', 960, 425),
    ctrl('VV1', 'wvalve', 'vesi', 'Vesiventtiili 1', 'Supply-water valve 1', 830, 540),
    ctrl('VV2', 'wvalve', 'vesi', 'Vesiventtiili 2', 'Supply-water valve 2', 910, 540),
    ctrl('VJ1', 'svalve', 'vesi', 'Viemäriventtiili 1', 'Sewer valve 1', 830, 610),
    ctrl('VJ2', 'svalve', 'vesi', 'Viemäriventtiili 2', 'Sewer valve 2', 910, 610),
    ctrl('LK1', 'linjakaappi', 'kaapit', 'Linjakaappi 1', 'Line cabinet 1', 1030, 280),
    ctrl('LK2', 'linjakaappi', 'kaapit', 'Linjakaappi 2', 'Line cabinet 2', 1030, 150),
    ctrl('LK3', 'linjakaappi', 'kaapit', 'Linjakaappi 3', 'Line cabinet 3', 850, 445),
    ctrl('LK4', 'linjakaappi', 'kaapit', 'Linjakaappi 4', 'Line cabinet 4', 1030, 620),
    ctrl('LK5', 'linjakaappi', 'kaapit', 'Linjakaappi 5', 'Line cabinet 5', 170, 100),
    gauge1, gauge2, panel,
  ],
  lines: [
    { id: 'L1', name: L('Tuloilma', 'Supply air'), cabinet: 'LK1', members: [{ c: 'IK1', tag: '1' }, { c: 'PE1', tag: '2' }, { c: 'PE3', tag: '3' }, { c: 'VA1', tag: '4' }, { c: 'GA1', tag: '5' }] },
    { id: 'L2', name: L('Suodatus ja poisto', 'Filtering and exhaust'), cabinet: 'LK2', members: [{ c: 'SU1', tag: '11' }, { c: 'SU2', tag: '12' }, { c: 'PE2', tag: '13' }, { c: 'IK2', tag: '14' }, { c: 'GA2', tag: '15' }, { c: 'GA1', tag: '5' }] },
    { id: 'L3', name: L('Varasähkö', 'Backup electricity'), cabinet: 'LK3', members: [{ c: 'SK1', tag: '21' }, { c: 'VG1', tag: '22' }, { c: 'PA1', tag: '23' }] },
    { id: 'L4', name: L('Vesi ja viemäri', 'Water and sewer'), cabinet: 'LK4', members: [{ c: 'VV1', tag: '31' }, { c: 'VV2', tag: '32' }, { c: 'VJ1', tag: '33' }, { c: 'VJ2', tag: '34' }, { c: 'PA1', tag: '23' }] },
    { id: 'L5', name: L('Sisäänkäynnit', 'Entrances'), cabinet: 'LK5', members: [{ c: 'PO1', tag: '41' }, { c: 'KO1', tag: '42' }, { c: 'PO2', tag: '43' }, { c: 'KO2', tag: '44' }, { c: 'PL1', tag: '45' }] },
  ],
  lights: [
    { id: 'H1', x: 150, y: 190, r: 70 }, { id: 'H2', x: 150, y: 620, r: 70 }, { id: 'H3', x: 520, y: 360, r: 120 },
    { id: 'H4', x: 900, y: 170, r: 80 }, { id: 'H5', x: 900, y: 400, r: 70 }, { id: 'H6', x: 900, y: 600, r: 80 },
    { id: 'T1', x: 400, y: 360, r: 140, backup: true }, { id: 'T2', x: 660, y: 360, r: 140, backup: true },
    { id: 'T3', x: 930, y: 420, r: 90, backup: true }, { id: 'T4', x: 900, y: 150, r: 90, backup: true },
  ],
  power: { generator: 'VG1' },
  modes: [
    { ...mode('valmius', 'Valmiustila', 'Readiness', READY), term: 'valmiustila' },
    { ...mode('ohitus', 'Ohituskäyttö', 'Bypass operation', BYPASS), term: 'ohituskaytto' },
    { ...mode('sulku', 'Sulkukäyttö', 'Sealed operation', SEALED), term: 'sulkukaytto' },
    { ...mode('suodatus', 'Suodatuskäyttö', 'Filtered operation', FILTER), term: 'suodatuskaytto' },
  ],
  challenges: [
    ch({ id: 'sulku', title: L('Valmiustilasta sulkukäyttöön', 'From readiness to sealed operation'), target: 'sulku', startMode: 'valmius', start: { ...READY, ...REST },
      hint: L('Sulje ilmatiet, vesi ja viemäri. Kortit L1, L2 ja L4.', 'Close air paths, water and sewer. Cards L1, L2 and L4.') }),
    ch({ id: 'suodatus', title: L('Sulkukäytöstä suodatuskäyttöön', 'From sealed to filtered operation'), target: 'suodatus', startMode: 'sulku', start: { ...SEALED, ...REST },
      extra: { t: 'is', c: 'GA1', s: 'high' }, hint: L('Mittari GA1 näyttää korkeaa. Katso L1 ja L2.', 'Gauge GA1 must read high. See L1 and L2.') }),
    ch({ id: 'ohitus', title: L('Sulkukäytöstä ohituskäyttöön', 'From sealed to bypass operation'), target: 'ohitus', startMode: 'sulku', start: { ...SEALED, ...REST },
      extra: { t: 'and', all: [{ t: 'is', c: 'GA1', s: 'high' }, { t: 'is', c: 'GA2', s: 'high' }] }, hint: L('Molempien ilmamittareiden on näytettävä korkeaa.', 'Both air gauges must read high.') }),
    ch({ id: 'sahkokatko', title: L('Suodatuskäyttö sähkökatkossa', 'Filtered operation in a blackout'), target: 'suodatus', startMode: 'ohitus', start: { ...BYPASS, ...REST },
      extra: { t: 'is', c: 'PA1', s: 'b' }, blackoutAt: 14, hint: L('Sähkö katkeaa. Vara linjalla L3, suodatus linjoilla L1 ja L2.', 'Mains will fail. Backup on L3, filtering on L1 and L2.') }),
    ch({ id: 'valmius', title: L('Suodatuskäytöstä valmiustilaan', 'From filtered operation to readiness'), target: 'valmius', startMode: 'suodatus', start: { ...FILTER, ...REST },
      hint: L('Avaa vesi ja viemäri ja palauta suodattimet sivuun.', 'Reopen water and sewer and take the filters off line.') }),
  ],
});
export const hall: Layout = { ...raw, controls: raw.controls.map((c) => (START[c.id] ? { ...c, initial: START[c.id] } : c)) };
