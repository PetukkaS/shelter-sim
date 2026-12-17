import { base, ch, ctrl, dec, L, mode, room } from './build';
import type { Control, Layout } from '../engine/types';

/**
 * Fictional example shelter. The equipment, its names and the three example modes are invented for play; they
 * do not describe a real facility or any real procedure.
 */
const A = { OV1: 'closed', LU1: 'closed', IK1: 'low', SU1: 'idle', PE1: 'open', VA1: 'open', SK1: 'mains', VG1: 'off', VS1: 'closed', KU1: 'closed', PV1: 'on', PV2: 'on', KA1: 'closed' };
const B = { OV1: 'closed', LU1: 'closed', IK1: 'high', SU1: 'inline', PE1: 'open', VA1: 'open', SK1: 'backup', VG1: 'run', VS1: 'open', KU1: 'closed', PV1: 'on', PV2: 'off', KA1: 'open' };
const C = { OV1: 'closed', LU1: 'open', IK1: 'off', SU1: 'idle', PE1: 'closed', VA1: 'closed', SK1: 'off', VG1: 'off', VS1: 'closed', KU1: 'open', PV1: 'off', PV2: 'off', KA1: 'closed' };

const gauge: Control = {
  ...ctrl('GA1', 'gauge', 'mittarit', 'Virtausmittari', 'Flow gauge', 572, 126),
  initial: 'low',
  observe: {
    rules: [
      { when: { IK1: 'high', PE1: 'open', VA1: 'open' }, show: 'high' },
      { when: { IK1: 'high' }, show: 'mid' },
      { when: { IK1: 'low' }, show: 'mid' },
    ],
    fallback: 'low',
  },
  note: L('Kuvitteellinen lukema: seuraa puhaltimen ja pellin asentoa.', 'Fictional reading: follows the fan and damper positions.'),
};
const panel: Control = {
  ...ctrl('PA1', 'panel', 'mittarit', 'Voimapaneeli', 'Power panel', 425, 344),
  initial: 'idle',
  observe: { rules: [{ when: { SK1: 'mains' }, show: 'a' }, { when: { SK1: 'backup', VG1: 'run' }, show: 'b' }], fallback: 'idle' },
  note: L('Valo A: verkko. Valo B: vara käy. Kuvitteellinen.', 'Lamp A: mains. Lamp B: backup running. Fictional.'),
};

export const apartment: Layout = base({
  id: 'kerrostalo',
  name: L('Kerrostalon pieni suoja', 'Small apartment-building shelter'),
  blurb: L('Esimerkkilaitteita ja mittareita, jotka vastaavat asentoihin.', 'Example equipment with gauges that respond to positions.'),
  world: { w: 660, h: 530 },
  rooms: [
    room('oleskelu', 'Oleskelutila', 'Living area', 60, 60, 300, 240, 'wood'),
    room('kone', 'Konehuone', 'Plant room', 360, 60, 240, 240, 'concrete'),
    room('sulku', 'Sulkutila', 'Entry lock', 60, 300, 300, 170, 'tile'),
    room('sahko', 'Sähkötila', 'Electrical room', 360, 300, 130, 170, 'concrete'),
    room('vesi', 'Vesi ja hygienia', 'Water and hygiene', 490, 300, 110, 170, 'tile'),
  ],
  openings: [
    { id: 'a1', x: 360, y: 110, len: 56, dir: 'v' },
    { id: 'a2', x: 90, y: 300, len: 60, dir: 'h' },
    { id: 'a3', x: 360, y: 380, len: 56, dir: 'v' },
    { id: 'a4', x: 490, y: 350, len: 50, dir: 'v' },
    { id: 'a5', x: 100, y: 470, len: 64, dir: 'h' },
    { id: 'a6', x: 400, y: 300, len: 44, dir: 'h' },
  ],
  decor: [
    dec('indikaattori', 'indicator', 275, 86, 0, 130, 34),
    dec('hylly1', 'shelf', 110, 78, 0, 70, 16),
    dec('poyta1', 'table', 130, 150, 0, 92, 44),
    dec('poyta2', 'table', 300, 160, 0, 92, 44),
    dec('matto1', 'rug', 215, 235, 0, 120, 50),
    dec('vuode1', 'bunk', 300, 262),
    dec('penkki1', 'bench', 200, 440, 0, 90, 18),
    dec('kaappi1', 'cabinet', 100, 335, 0, 60, 24),
    dec('allas1', 'sink', 235, 335),
    dec('kanava1', 'duct', 470, 122, 0, 62, 16),
    dec('putki1', 'pipe', 492, 225, 0, 90, 8),
    dec('putki2', 'pipe', 545, 395, 90, 40, 8),
    dec('kaapelit1', 'cabletray', 425, 414, 0, 90, 8),
    dec('kanisteri1', 'fuelcan', 472, 446),
    dec('pilari1', 'pillar', 360, 300),
  ],
  groups: [
    { id: 'ovet', name: L('Ovet ja luukut', 'Doors and hatches') },
    { id: 'ilma', name: L('Ilmanvaihto', 'Ventilation') },
    { id: 'sahko', name: L('Sähkö', 'Power') },
    { id: 'vesi', name: L('Vesi ja hygienia', 'Water and hygiene') },
    { id: 'valot', name: L('Valaistus ja varasto', 'Lighting and storage') },
    { id: 'mittarit', name: L('Mittarit', 'Instruments') },
  ],
  controls: [
    ctrl('OV1', 'pdoor', 'ovet', 'Suojaovi', 'Protective door', 132, 470),
    ctrl('LU1', 'phatch', 'ovet', 'Suojaluukku', 'Protective hatch', 300, 345),
    ctrl('IK1', 'fanunit', 'ilma', 'Ilmanvaihtokone', 'Ventilation unit', 412, 122),
    ctrl('PE1', 'damper', 'ilma', 'Säätöpelti', 'Damper', 528, 122),
    ctrl('SU1', 'filter', 'ilma', 'Suodatinyksikkö', 'Filter unit', 545, 232),
    ctrl('VA1', 'valve', 'ilma', 'Sulkuventtiili', 'Shut-off valve', 425, 225),
    ctrl('SK1', 'elcab', 'sahko', 'Sähkökaappi', 'Electrical cabinet', 425, 385),
    ctrl('VG1', 'generator', 'sahko', 'Varavoimakone', 'Auxiliary generator', 425, 440),
    ctrl('VS1', 'watertank', 'vesi', 'Vesisäiliö', 'Water container', 545, 355),
    ctrl('KU1', 'toilet', 'vesi', 'Kuivakäymälä', 'Dry toilet', 545, 440),
    ctrl('PV1', 'desklamp', 'valot', 'Pöytävalo 1', 'Desk lamp 1', 130, 148),
    ctrl('PV2', 'desklamp', 'valot', 'Pöytävalo 2', 'Desk lamp 2', 300, 158),
    ctrl('KA1', 'cupboard', 'valot', 'Varuskaappi', 'Supply cupboard', 150, 275),
    gauge,
    panel,
  ],
  modes: [
    mode('a', 'Tila A', 'Mode A', A),
    mode('b', 'Tila B', 'Mode B', B),
    mode('c', 'Tila C', 'Mode C', C),
  ],
  challenges: [
    ch({
      id: 'a', title: L('Vaihda tilaan A', 'Switch to Mode A'), target: 'a', startMode: 'c', start: { ...C },
      hint: L('Katso linjakortin sarake A. Mittarit näyttävät laitteiden vaikutuksen.', 'See column A of the line card. Gauges show what the equipment does.'),
    }),
    ch({
      id: 'b', title: L('Vaihda tilaan B', 'Switch to Mode B'), target: 'b', startMode: 'a', start: { ...A },
      extra: { t: 'and', all: [{ t: 'is', c: 'GA1', s: 'high' }, { t: 'is', c: 'PA1', s: 'b' }] },
      hint: L('Mittarin on näytettävä korkeaa ja Valo B palaa. Järjestys on vapaa.', 'Gauge must read high and Lamp B must be lit. Any order.'),
    }),
    ch({
      id: 'c', title: L('Vaihda tilaan C', 'Switch to Mode C'), target: 'c', startMode: 'b', start: { ...B },
      extra: { t: 'is', c: 'GA1', s: 'low' },
    }),
  ],
});
