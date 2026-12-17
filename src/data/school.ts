import { base, ch, ctrl, dec, L, line, mode, room } from './build';
import type { Control, Layout } from '../engine/types';

/** Fictional school shelter: four lettered lines in separate areas, a vestibule between the blast door and the gas-tight door, and paired water and sewer valves. */
const DOORS = { PO1: 'closed', KO1: 'closed', PL1: 'closed' };
const READY = { ...DOORS, IK1: 'low', PE1: 'open', PE2: 'open', SU1: 'idle', VA1: 'open', VG1: 'off', VV1: 'open', VV2: 'open', VJ1: 'open', VJ2: 'open' };
const BYPASS = { ...DOORS, IK1: 'high', PE1: 'open', PE2: 'open', SU1: 'idle', VA1: 'open', VV1: 'open', VV2: 'open', VJ1: 'open', VJ2: 'open' };
const SEALED = { ...DOORS, IK1: 'off', PE1: 'closed', PE2: 'closed', VA1: 'closed', VV1: 'closed', VV2: 'closed', VJ1: 'closed', VJ2: 'closed' };
const FILTER = { ...DOORS, IK1: 'high', PE1: 'open', PE2: 'half', SU1: 'inline', VA1: 'open', VV1: 'closed', VV2: 'open', VJ1: 'closed', VJ2: 'closed' };
const REST = { SK1: 'mains', VG1: 'off', SU1: 'idle' };

const gauge: Control = {
  ...ctrl('GA1', 'gauge', 'mittarit', 'Virtausmittari', 'Flow gauge', 805, 205), initial: 'mid',
  observe: { rules: [{ when: { IK1: 'high', PE1: 'open', VA1: 'open' }, show: 'high' }, { when: { IK1: 'high' }, show: 'mid' }, { when: { IK1: 'low' }, show: 'mid' }], fallback: 'low' },
  note: L('Kuvitteellinen lukema: seuraa puhaltimen, pellin ja venttiilin asentoa.', 'Fictional reading: follows fan, damper and valve positions.'),
};
const panel: Control = {
  ...ctrl('PA1', 'panel', 'mittarit', 'Voimapaneeli', 'Power panel', 780, 470), initial: 'a',
  observe: { rules: [{ when: { SK1: 'mains' }, show: 'a' }, { when: { SK1: 'backup', VG1: 'run' }, show: 'b' }], fallback: 'idle' },
  note: L('Valo A: verkko. Valo B: vara käy. Kuvitteellinen.', 'Lamp A: mains. Lamp B: backup running. Fictional.'),
};
const START: Record<string, string> = { ...READY, SK1: 'mains' };

const raw: Layout = base({
  id: 'koulu',
  name: L('Koulun yhteisösuoja', 'School community shelter'),
  blurb: L('Neljä linjaa eri tiloissa, eteinen ja kaksoisventtiilit.', 'Four lines in separate areas, a vestibule and paired valves.'),
  world: { w: 900, h: 580 },
  rooms: [
    room('eteinen', 'Eteinen', 'Vestibule', 60, 60, 160, 200, 'tile'),
    room('sali', 'Suojasali', 'Shelter hall', 220, 60, 380, 260, 'wood'),
    room('ilma', 'Ilmanvaihtotila', 'Ventilation room', 600, 60, 240, 260, 'concrete'),
    room('varasto', 'Varasto', 'Storage', 60, 260, 160, 260, 'concrete'),
    room('vesi', 'Vesi ja viemäri', 'Water and sewer', 220, 320, 380, 200, 'tile'),
    room('sahko', 'Sähkötila', 'Power room', 600, 320, 240, 200, 'concrete'),
  ],
  openings: [
    { id: 'a1', x: 220, y: 110, len: 56, dir: 'v' }, { id: 'a2', x: 100, y: 60, len: 64, dir: 'h' },
    { id: 'a3', x: 600, y: 110, len: 56, dir: 'v' }, { id: 'a4', x: 300, y: 320, len: 60, dir: 'h' },
    { id: 'a5', x: 680, y: 320, len: 50, dir: 'h' }, { id: 'a6', x: 600, y: 380, len: 56, dir: 'v' },
    { id: 'a7', x: 100, y: 260, len: 60, dir: 'h' }, { id: 'a8', x: 220, y: 380, len: 56, dir: 'v' },
  ],
  decor: [
    dec('indikaattori', 'indicator', 410, 225, 0, 232, 34),
    dec('penkki1', 'bench', 300, 120, 0, 100, 18), dec('penkki2', 'bench', 440, 120, 0, 100, 18),
    dec('vuode1', 'bunk', 270, 190), dec('vuode2', 'bunk', 270, 150), dec('vuode3', 'bunk', 540, 190),
    dec('pilari1', 'pillar', 410, 290), dec('portaat1', 'stairs', 150, 190, 0, 50, 80),
    dec('kom1', 'lockers', 90, 340, 90, 120, 26), dec('kom2', 'lockers', 150, 340, 90, 120, 26), dec('laatikot1', 'crates', 150, 460), dec('hylly1', 'shelf', 110, 490, 0, 70, 16),
    dec('kanava1', 'duct', 720, 160, 0, 200, 14), dec('allas1', 'sink', 280, 450),
    dec('putki1', 'pipe', 360, 350, 0, 220, 8), dec('putki2', 'pipe', 360, 430, 0, 220, 8),
    dec('kaapeli1', 'cabletray', 720, 360, 0, 200, 8), dec('kanisteri1', 'fuelcan', 810, 395),
  ],
  groups: [
    { id: 'ovet', name: L('Ovet ja luukut', 'Doors and hatches') }, { id: 'ilma', name: L('Ilmanvaihto', 'Ventilation') },
    { id: 'sahko', name: L('Sähkö', 'Power') }, { id: 'vesi', name: L('Vesi ja viemäri', 'Water and sewer') },
    { id: 'mittarit', name: L('Mittarit', 'Instruments') }, { id: 'kaapit', name: L('Linjakaapit', 'Line cabinets') },
  ],
  controls: [
    ctrl('PO1', 'pdoor', 'ovet', 'Paineovi', 'Blast door', 132, 60, { rot: 180 }),
    ctrl('KO1', 'gdoor', 'ovet', 'Kaasutiivis ovi', 'Gas-tight door', 220, 138, { rot: 90 }),
    ctrl('PL1', 'pesc', 'ovet', 'Varapoistumisluukku', 'Escape hatch', 560, 100),
    ctrl('IK1', 'fanunit', 'ilma', 'Ilmanvaihtokone', 'Ventilation unit', 650, 110),
    ctrl('PE1', 'damper', 'ilma', 'Tuloilmapelti', 'Supply damper', 735, 115),
    ctrl('PE2', 'damper', 'ilma', 'Poistoilmapelti', 'Exhaust damper', 800, 115),
    ctrl('SU1', 'filter', 'ilma', 'Suodatinyksikkö', 'Filter unit', 650, 210),
    ctrl('VA1', 'valve', 'ilma', 'Ulkoilmaventtiili', 'Outside-air valve', 725, 215),
    ctrl('SK1', 'elcab', 'sahko', 'Sähkökaappi', 'Electrical cabinet', 665, 375),
    ctrl('VG1', 'generator', 'sahko', 'Varavoimakone', 'Auxiliary generator', 765, 395),
    ctrl('VV1', 'wvalve', 'vesi', 'Vesiventtiili 1', 'Supply-water valve 1', 290, 400),
    ctrl('VV2', 'wvalve', 'vesi', 'Vesiventtiili 2', 'Supply-water valve 2', 360, 400),
    ctrl('VJ1', 'svalve', 'vesi', 'Viemäriventtiili 1', 'Sewer valve 1', 435, 400),
    ctrl('VJ2', 'svalve', 'vesi', 'Viemäriventtiili 2', 'Sewer valve 2', 510, 400),
    ctrl('LK1', 'linjakaappi', 'kaapit', 'Linjakaappi', 'Line cabinet', 725, 285),
    gauge, panel,
  ],
  lines: [
    line('A', 'Sisäänkäynti', 'Entrance', 'LK1', ['PO1', 'KO1', 'PL1'], [['PO1', 'KO1']]),
    line('B', 'Ilmanvaihto ja suodatus', 'Ventilation and filtering', 'LK1', ['IK1', 'SU1', 'PE1', 'VA1', 'PE2'], [['VA1', 'IK1'], ['IK1', 'SU1'], ['SU1', 'PE1'], ['PE1', 'PE2']]),
    line('C', 'Varavoima', 'Backup power', 'LK1', ['SK1', 'VG1'], [['SK1', 'VG1']]),
    line('D', 'Vesi ja viemäri', 'Water and sewer', 'LK1', ['VV1', 'VV2', 'VJ1', 'VJ2'], [['VV1', 'VV2'], ['VJ1', 'VJ2']]),
  ],
  lights: [
    { id: 'H1', x: 410, y: 170, r: 90 }, { id: 'H2', x: 140, y: 150, r: 60 }, { id: 'H3', x: 400, y: 440, r: 70 },
    { id: 'T1', x: 330, y: 180, r: 110, backup: true }, { id: 'T2', x: 720, y: 170, r: 90, backup: true }, { id: 'T3', x: 400, y: 400, r: 100, backup: true },
  ],
  power: { generator: 'VG1' },
  sim: { fans: ['IK1'], supply: ['PE1', 'VA1', 'SU1'], exhaust: ['PE2'], entrances: [['PO1', 'KO1']], seals: ['PL1', 'VV1', 'VV2', 'VJ1', 'VJ2'], electrical: 'SK1' },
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
      extra: { t: 'env', k: 'p', op: '>=', v: 0.28 }, blackoutAt: 12, hint: L('Sähkö katkeaa. Tarkkaile mittareita.', 'Mains power will fail. Watch the instruments.') }),
    ch({ id: 'valmius', title: L('Suodatuskäytöstä valmiustilaan', 'From filtered operation to readiness'), target: 'valmius', startMode: 'suodatus', start: { ...FILTER, ...REST },
      hint: L('Palauta suoja valmiustilaan.', 'Return the shelter to readiness.') }),
  ],
});
export const school: Layout = { ...raw, controls: raw.controls.map((c) => (START[c.id] ? { ...c, initial: START[c.id] } : c)) };
