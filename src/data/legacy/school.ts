import { base, ch, ctrl, dec, L, mode, room } from '../build';
import type { Layout } from '../../engine/types';

const paiva = { LA: 'on', LB: 'on', LR: 'on', LU: 'on', TA: 'set', TB: 'set', TR: 'set', OA: 'open', OB: 'open', OR: 'open', IA: 'on', IR: 'on', KS: 'day', VS: 'work', JA: 'retracted' };
const ilta = { LA: 'off', LB: 'off', LR: 'on', LU: 'on', TA: 'stacked', TB: 'stacked', TR: 'set', OA: 'closed', OB: 'closed', OR: 'open', IA: 'on', IR: 'off', KS: 'evening', VS: 'break', JA: 'retracted' };
const yo = { LA: 'off', LB: 'off', LR: 'off', LU: 'off', TA: 'stacked', TB: 'stacked', TR: 'stacked', OA: 'closed', OB: 'closed', OR: 'closed', IA: 'off', IR: 'off', KS: 'night', VS: 'rest', JA: 'extended', KV: 'closed' };

export const school: Layout = base({
  id: 'koulu',
  name: L('Koulun yhteisösuoja', 'School community shelter'),
  blurb: L('Kuusi tilaa, viisitoista kohdetta ja yhteinen tavoite.', 'Six spaces, fifteen controls and a shared objective.'),
  world: { w: 1160, h: 640 },
  rooms: [
    room('kaytava', 'Käytävä', 'Corridor', 60, 280, 1040, 80, 'concrete'),
    room('luokka-a', 'Luokka A', 'Classroom A', 60, 100, 260, 180, 'wood'),
    room('luokka-b', 'Luokka B', 'Classroom B', 320, 100, 260, 180, 'wood'),
    room('ruokasali', 'Ruokasali', 'Dining hall', 580, 100, 360, 180, 'tile'),
    room('aula', 'Aula', 'Hall', 200, 360, 420, 220, 'concrete'),
    room('varasto', 'Varasto', 'Storage', 620, 360, 180, 140, 'concrete'),
  ],
  openings: [
    { id: 'o1', x: 150, y: 280, len: 60, dir: 'h' }, { id: 'o2', x: 410, y: 280, len: 60, dir: 'h' },
    { id: 'o3', x: 700, y: 280, len: 60, dir: 'h' }, { id: 'o4', x: 360, y: 360, len: 70, dir: 'h' },
    { id: 'o5', x: 680, y: 360, len: 60, dir: 'h' }, { id: 'o6', x: 320, y: 170, len: 50, dir: 'v' },
  ],
  decor: [
    dec('indikaattori', 'indicator', 900, 320),
    dec('p1', 'table', 120, 150, 0, 80, 40), dec('p2', 'table', 250, 150, 0, 80, 40),
    dec('p3', 'table', 390, 150, 0, 80, 40), dec('p4', 'table', 520, 150, 0, 80, 40),
    dec('p5', 'table', 650, 140, 0, 110, 34), dec('p6', 'table', 830, 140, 0, 110, 34),
    dec('h1', 'shelf', 245, 112, 0, 120, 18), dec('h2', 'shelf', 505, 112, 0, 120, 18),
    dec('l1', 'lockers', 150, 343, 0, 140, 24), dec('l2', 'lockers', 600, 343, 0, 140, 24),
    dec('r1', 'rug', 300, 520, 0, 140, 60), dec('pil1', 'pillar', 240, 548), dec('pil2', 'pillar', 584, 548),
    dec('b1', 'bench', 470, 555, 0, 90, 18),
    dec('k1', 'crates', 665, 405), dec('k2', 'crates', 760, 420), dec('k3', 'crates', 765, 470),
    dec('a1', 'sink', 905, 252), dec('s1', 'stairs', 1040, 320, 90, 50, 80), dec('tp1', 'stackedChairs', 540, 250),
  ],
  groups: [
    { id: 'valot', name: L('Valot', 'Lights') }, { id: 'kalus', name: L('Kalusteet', 'Furnishings') },
    { id: 'ovet', name: L('Ovet', 'Doors') }, { id: 'ilma', name: L('Ilmanvaihto', 'Ventilation') },
    { id: 'merk', name: L('Merkinnät', 'Signage') },
  ],
  controls: [
    ctrl('LA', 'lamp', 'valot', 'Luokan A valo', 'Classroom A light', 190, 195),
    ctrl('LB', 'lamp', 'valot', 'Luokan B valo', 'Classroom B light', 450, 195),
    ctrl('LR', 'lamp', 'valot', 'Ruokasalin valo', 'Dining light', 760, 200),
    ctrl('LU', 'lamp', 'valot', 'Aulan valo', 'Hall light', 300, 470),
    ctrl('TA', 'chairs', 'kalus', 'Luokan A tuolit', 'Classroom A chairs', 190, 238),
    ctrl('TB', 'chairs', 'kalus', 'Luokan B tuolit', 'Classroom B chairs', 450, 238),
    ctrl('TR', 'chairs', 'kalus', 'Ruokasalin tuolit', 'Dining chairs', 735, 238),
    ctrl('JA', 'divider', 'kalus', 'Aulan jakoseinä', 'Hall divider', 410, 470, { rot: 90, len: 200 }),
    ctrl('KV', 'cupboard', 'kalus', 'Varaston kaappi', 'Storage cupboard', 710, 482),
    ctrl('OA', 'door', 'ovet', 'Luokan A ovi', 'Classroom A door', 180, 280),
    ctrl('OB', 'door', 'ovet', 'Luokan B ovi', 'Classroom B door', 440, 280),
    ctrl('OR', 'door', 'ovet', 'Ruokasalin ovi', 'Dining door', 730, 280),
    ctrl('IA', 'vent', 'ilma', 'Aulan puhallin', 'Hall fan', 560, 545),
    ctrl('IR', 'vent', 'ilma', 'Ruokasalin puhallin', 'Dining fan', 910, 130),
    ctrl('KS', 'sign', 'merk', 'Aulan kyltti', 'Hall sign', 262, 388),
    ctrl('VS', 'selector', 'merk', 'Aulan valitsin', 'Hall selector', 545, 405),
  ],
  modes: [mode('paiva', 'Päivä', 'Day', paiva), mode('ilta', 'Ilta', 'Evening', ilta), mode('yo', 'Yö', 'Night', yo)],
  challenges: [
    ch({
      id: 'yo', title: L('Yhteinen yö', 'Shared night'), target: 'yo', startMode: 'paiva', start: { ...paiva, KV: 'open' },
      milestones: [{ id: 'tauko', label: L('Tauko-asento', 'Break position'), when: { t: 'visited', c: 'VS', s: 'break' } }],
      meter: { id: 'calm', label: L('Rauhallisuus', 'Calm'), up: 20, down: 20, max: 100, threshold: 80 },
    }),
    ch({
      id: 'ilta', title: L('Hiljainen ilta', 'Quiet evening'), target: 'ilta', startMode: 'yo', start: { ...yo },
      extra: { t: 'count', cs: ['LA', 'LB', 'LR', 'LU'], s: 'on', op: '==', n: 2 },
      meter: { id: 'calm', label: L('Rauhallisuus', 'Calm'), up: 25, down: 25, max: 100, threshold: 60 },
    }),
    ch({
      id: 'paiva', title: L('Aamun avaus', 'Morning opening'), target: 'paiva', startMode: null,
      start: { ...ilta, KV: 'open', OR: 'closed' },
      extra: { t: 'and', all: [{ t: 'same', a: 'OA', b: 'OB' }, { t: 'is', c: 'KV', s: 'closed' }] },
    }),
  ],
});
