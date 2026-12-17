import { base, ch, ctrl, dec, L, mode, room, shiftLayout } from '../build';
import type { Layout } from '../../engine/types';

const paiva = { HV1: 'on', HV2: 'on', HV3: 'on', HV4: 'on', LA1: 'set', LA2: 'set', LA3: 'set', LA4: 'set', OV1: 'open', OV2: 'open', OV3: 'closed', OV4: 'closed', PU1: 'on', PU2: 'on', PU3: 'off', KY1: 'day', KY2: 'day', VA1: 'work', VA2: 'work', VS1: 'retracted' };
const ilta = { HV1: 'on', HV2: 'off', HV3: 'on', HV4: 'off', LA1: 'set', LA2: 'set', LA3: 'stacked', LA4: 'stacked', OV1: 'open', OV2: 'closed', OV3: 'closed', OV4: 'closed', PU1: 'on', PU2: 'off', KY1: 'evening', KY2: 'evening', VA1: 'break', VS1: 'retracted' };
const yo = { HV1: 'off', HV2: 'off', HV3: 'off', HV4: 'off', LA1: 'stacked', LA2: 'stacked', LA3: 'stacked', LA4: 'stacked', OV1: 'closed', OV2: 'closed', OV3: 'closed', OV4: 'closed', PU1: 'off', PU2: 'off', PU3: 'on', KY1: 'night', KY2: 'night', VA1: 'rest', VA2: 'rest', VS1: 'extended', SL1: 'closed', SL2: 'closed', LU1: 'closed' };

const hallRaw: Layout = base({
  id: 'halli',
  name: L('Kallioon louhittu urheiluhalli', 'Underground sports hall'),
  blurb: L('Kahdeksan vyöhykettä, yli kaksikymmentä kohdetta ja kenttämerkinnät.', 'Eight zones, over twenty controls and court markings.'),
  world: { w: 1520, h: 960 }, rock: true, overview: true,
  rooms: [
    room('paahalli', 'Päähalli', 'Main hall', 400, 220, 720, 400, 'court'),
    room('puk-a', 'Pukuhuone A', 'Changing room A', 150, 220, 250, 170, 'tile'),
    room('puk-b', 'Pukuhuone B', 'Changing room B', 150, 390, 250, 170, 'tile'),
    room('pumppu', 'Pumppuhuone', 'Pump room', 150, 560, 250, 180, 'concrete'),
    room('eteinen', 'Eteinen', 'Lobby', 400, 620, 360, 120, 'concrete'),
    room('katsomo', 'Katsomo', 'Stand', 760, 620, 360, 120, 'concrete'),
    room('varusteet', 'Varustevarasto', 'Equipment store', 1120, 220, 250, 200, 'concrete'),
    room('huolto', 'Huoltotila', 'Service room', 1120, 420, 250, 200, 'concrete'),
    room('tekniikka', 'Tekniikkatila', 'Technical room', 1120, 620, 250, 120, 'concrete'),
  ],
  openings: [
    { id: 'o1', x: 400, y: 270, len: 60, dir: 'v' }, { id: 'o2', x: 400, y: 440, len: 60, dir: 'v' },
    { id: 'o3', x: 1120, y: 270, len: 60, dir: 'v' }, { id: 'o4', x: 1120, y: 480, len: 60, dir: 'v' },
    { id: 'o5', x: 520, y: 620, len: 80, dir: 'h' }, { id: 'o6', x: 880, y: 620, len: 120, dir: 'h' },
    { id: 'o7', x: 230, y: 560, len: 60, dir: 'h' }, { id: 'o8', x: 400, y: 650, len: 60, dir: 'v' },
    { id: 'o9', x: 760, y: 650, len: 60, dir: 'v' }, { id: 'o10', x: 1180, y: 620, len: 60, dir: 'h' },
  ],
  decor: [
    dec('indikaattori', 'indicator', 1000, 244),
    dec('kentta', 'court', 760, 420, 0, 600, 300),
    dec('maali1', 'goal', 478, 420, 0), dec('maali2', 'goal', 1042, 420, 180),
    dec('lk1', 'lockers', 275, 236, 0, 220, 24), dec('pk1', 'bench', 275, 310, 0, 180, 18),
    dec('lk2', 'lockers', 275, 543, 0, 220, 24), dec('pk2', 'bench', 275, 470, 0, 180, 18),
    dec('pp1', 'crates', 200, 620), dec('pp2', 'crates', 255, 700), dec('pa1', 'sink', 350, 600), dec('pa2', 'cabinet', 330, 722, 0, 90, 22),
    dec('et1', 'bench', 520, 705, 0, 120, 18), dec('et2', 'stairs', 700, 680, 90, 50, 80),
    dec('ka1', 'bench', 860, 725, 0, 140, 18), dec('ka2', 'bench', 1030, 725, 0, 140, 18), dec('ka3', 'pillar', 800, 665),
    dec('vl1', 'stackedBoards', 1180, 330), dec('vl2', 'shelf', 1260, 232, 0, 150, 18), dec('vl3', 'crates', 1335, 275),
    dec('hu1', 'shelf', 1250, 436, 0, 180, 18), dec('hu2', 'cabinet', 1320, 590, 0, 80, 24), dec('hu3', 'sink', 1175, 590),
    dec('pilari1', 'pillar', 432, 596), dec('te1', 'cabinet', 1250, 722, 0, 150, 22), dec('te2', 'crates', 1335, 670), dec('pilari2', 'pillar', 1088, 250),
  ],
  groups: [
    { id: 'valot', name: L('Valot', 'Lights') }, { id: 'laidat', name: L('Laidat', 'Boards') },
    { id: 'ovet', name: L('Ovet', 'Doors') }, { id: 'ilma', name: L('Ilmanvaihto', 'Ventilation') },
    { id: 'merk', name: L('Merkinnät', 'Signage') }, { id: 'varast', name: L('Varastot', 'Storage') },
  ],
  controls: [
    ctrl('HV1', 'lamp', 'valot', 'Hallin valo 1', 'Hall light 1', 520, 320),
    ctrl('HV2', 'lamp', 'valot', 'Hallin valo 2', 'Hall light 2', 1000, 320),
    ctrl('HV3', 'lamp', 'valot', 'Hallin valo 3', 'Hall light 3', 520, 520),
    ctrl('HV4', 'lamp', 'valot', 'Hallin valo 4', 'Hall light 4', 1000, 520),
    ctrl('LA1', 'boards', 'laidat', 'Laidat luode', 'Boards NW', 610, 270, { len: 300 }),
    ctrl('LA2', 'boards', 'laidat', 'Laidat koillinen', 'Boards NE', 910, 270, { len: 300 }),
    ctrl('LA3', 'boards', 'laidat', 'Laidat lounas', 'Boards SW', 610, 570, { len: 300 }),
    ctrl('LA4', 'boards', 'laidat', 'Laidat kaakko', 'Boards SE', 910, 570, { len: 300 }),
    ctrl('OV1', 'door', 'ovet', 'Pukuhuone A ovi', 'Changing A door', 400, 300, { rot: 90 }),
    ctrl('OV2', 'door', 'ovet', 'Pukuhuone B ovi', 'Changing B door', 400, 470, { rot: 90 }),
    ctrl('OV3', 'door', 'ovet', 'Varustevaraston ovi', 'Equipment door', 1120, 300, { rot: 270 }),
    ctrl('OV4', 'door', 'ovet', 'Huoltotilan ovi', 'Service door', 1120, 510, { rot: 270 }),
    ctrl('PU1', 'vent', 'ilma', 'Puhallin halli', 'Hall fan W', 438, 252),
    ctrl('PU2', 'vent', 'ilma', 'Puhallin halli 2', 'Hall fan E', 1085, 590),
    ctrl('PU3', 'vent', 'ilma', 'Pumppuhuoneen puhallin', 'Pump room fan', 262, 650),
    ctrl('KY1', 'sign', 'merk', 'Hallin kyltti', 'Hall sign', 760, 244),
    ctrl('KY2', 'sign', 'merk', 'Eteisen kyltti', 'Lobby sign', 450, 648),
    ctrl('VA1', 'selector', 'merk', 'Hallin valitsin', 'Hall selector', 1090, 380),
    ctrl('VA2', 'selector', 'merk', 'Huollon valitsin', 'Service selector', 1190, 520),
    ctrl('SL1', 'bin', 'varast', 'Säilytyslaatikko 1', 'Storage bin 1', 1200, 300),
    ctrl('SL2', 'bin', 'varast', 'Säilytyslaatikko 2', 'Storage bin 2', 1290, 300),
    ctrl('KA1', 'cupboard', 'varast', 'Varustekaappi', 'Equipment cupboard', 1320, 400),
    ctrl('LU1', 'hatch', 'varast', 'Lattialuukku', 'Floor hatch', 1250, 570),
    ctrl('TU1', 'chairs', 'varast', 'Katsomon tuolit', 'Stand chairs', 960, 690),
    ctrl('VS1', 'divider', 'varast', 'Verhoseinä', 'Curtain divider', 760, 598, { len: 360 }),
  ],
  modes: [mode('paiva', 'Päivä', 'Day', paiva), mode('ilta', 'Ilta', 'Evening', ilta), mode('yo', 'Yö', 'Night', yo)],
  challenges: [
    ch({
      id: 'yo', title: L('Hallin yö', 'Hall night'), target: 'yo', startMode: 'paiva', start: { ...paiva, SL1: 'open', LU1: 'open' },
      milestones: [{ id: 'tauko', label: L('Huollon valitsin Tauossa', 'Service selector at Break'), when: { t: 'visited', c: 'VA2', s: 'break' } }],
      meter: { id: 'calm', label: L('Rauhallisuus', 'Calm'), up: 20, down: 20, max: 100, threshold: 80 },
    }),
    ch({
      id: 'ilta', title: L('Iltavuoro', 'Evening shift'), target: 'ilta', startMode: 'yo', start: { ...yo },
      extra: { t: 'and', all: [{ t: 'count', cs: ['LA1', 'LA2', 'LA3', 'LA4'], s: 'set', op: '==', n: 2 }, { t: 'is', c: 'KA1', s: 'open' }] },
    }),
    ch({
      id: 'paiva', title: L('Aamun avaus', 'Morning opening'), target: 'paiva', startMode: null, start: { ...ilta, PU3: 'on', LU1: 'open', OV3: 'open' },
      extra: { t: 'and', all: [{ t: 'same', a: 'OV3', b: 'OV4' }, { t: 'is', c: 'LU1', s: 'closed' }] },
      milestones: [{ id: 'laatikko', label: L('Laatikko 2 tarkastettu', 'Bin 2 inspected'), when: { t: 'visited', c: 'SL2', s: 'open' } }],
    }),
  ],
});

export const hall: Layout = shiftLayout(hallRaw, -60, -120, 1400, 740);
