import { base, ch, ctrl, dec, L, mode, room } from './build';
import type { Layout } from '../engine/types';

const paiva = { PV1: 'on', PV2: 'on', JS1: 'retracted', KY1: 'day', VA1: 'work', IV1: 'on' };
const ilta = { PV1: 'on', PV2: 'off', JS1: 'retracted', KY1: 'evening', VA1: 'break' };
const yo = { PV1: 'off', PV2: 'off', JS1: 'extended', KY1: 'night', VA1: 'rest' };

export const apartment: Layout = base({
  id: 'kerrostalo',
  name: L('Kerrostalon pieni suoja', 'Small apartment-building shelter'),
  blurb: L('Kaksi pöytävaloa, jakoseinä ja valitsin. Opi peli pelaamalla.', 'Two desk lamps, a divider and a selector. Learn by playing.'),
  world: { w: 840, h: 540 },
  rooms: [
    room('yhteistila', 'Yhteistila', 'Common room', 60, 60, 440, 250, 'wood'),
    room('eteinen', 'Eteinen', 'Entrance', 60, 310, 200, 170, 'tile'),
    room('lepotila', 'Lepotila', 'Rest room', 500, 110, 250, 200, 'concrete'),
  ],
  openings: [
    { id: 'a1', x: 500, y: 170, len: 60, dir: 'v' },
    { id: 'a2', x: 120, y: 310, len: 60, dir: 'h' },
  ],
  decor: [
    dec('indikaattori', 'indicator', 360, 80),
    dec('hylly1', 'shelf', 150, 78, 0, 110, 18),
    dec('pöytä1', 'table', 150, 150, 0, 92, 44),
    dec('pöytä2', 'table', 390, 150, 0, 92, 44),
    dec('matto1', 'rug', 400, 245, 0, 130, 64),
    dec('tuolipino1', 'stackedChairs', 105, 265),
    dec('tuolipino2', 'stackedChairs', 140, 265),
    dec('penkki1', 'bench', 150, 450, 0, 90, 18),
    dec('kaappi1', 'cabinet', 105, 335, 0, 60, 24),
    dec('allas1', 'sink', 225, 455),
    dec('vuode1', 'bunk', 565, 145),
    dec('vuode2', 'bunk', 565, 192),
    dec('pöytä3', 'table', 680, 240, 0, 56, 40),
    dec('pilari1', 'pillar', 478, 300),
  ],
  groups: [{ id: 'valot', name: L('Valaistus', 'Lighting') }, { id: 'tila', name: L('Tila', 'Space') }],
  controls: [
    ctrl('PV1', 'desklamp', 'valot', 'Pöytävalo 1', 'Desk lamp 1', 150, 148),
    ctrl('PV2', 'desklamp', 'valot', 'Pöytävalo 2', 'Desk lamp 2', 390, 148),
    ctrl('LV1', 'reading', 'valot', 'Lukuvalo', 'Reading light', 705, 150),
    ctrl('JS1', 'divider', 'tila', 'Jakoseinä', 'Folding divider', 300, 179, { rot: 90, len: 230 }),
    ctrl('KY1', 'sign', 'tila', 'Kyltti', 'Sign', 462, 104),
    ctrl('VA1', 'selector', 'tila', 'Toimintavalitsin', 'Activity selector', 200, 400),
    ctrl('IV1', 'vent', 'tila', 'Ilmanvaihto', 'Ventilation', 440, 282),
    ctrl('KA1', 'cupboard', 'tila', 'Varuskaappi', 'Supply cupboard', 640, 292),
  ],
  modes: [
    mode('paiva', 'Päivä', 'Day', paiva),
    mode('ilta', 'Ilta', 'Evening', ilta),
    mode('yo', 'Yö', 'Night', yo),
  ],
  challenges: [
    ch({
      id: 'yo', title: L('Vaihda tilaan Yö', 'Switch to Night'), target: 'yo', startMode: 'paiva',
      start: { ...paiva, LV1: 'on' },
      milestones: [{ id: 'tauko', label: L('Tauko-asento', 'Break position'), when: { t: 'visited', c: 'VA1', s: 'break' } }],
      meter: { id: 'calm', label: L('Rauhallisuus', 'Calm'), up: 20, down: 20, max: 100, threshold: 80 },
      hint: L('Lukuvalolla ei ole väliä. Valitsimen on käytävä Tauossa ainakin kerran.', 'The reading light does not matter. The selector must visit Break at least once.'),
    }),
    ch({
      id: 'ilta', title: L('Vaihda tilaan Ilta', 'Switch to Evening'), target: 'ilta', startMode: 'yo',
      start: { ...yo, LV1: 'off', KA1: 'open' },
      extra: { t: 'and', all: [{ t: 'count', cs: ['PV1', 'PV2', 'LV1'], s: 'on', op: '>=', n: 2 }, { t: 'is', c: 'KA1', s: 'closed' }] },
    }),
    ch({
      id: 'paiva', title: L('Vaihda tilaan Päivä', 'Switch to Day'), target: 'paiva', startMode: 'yo',
      start: { ...yo, LV1: 'on', IV1: 'off' },
      extra: { t: 'count', cs: ['PV1', 'PV2', 'LV1'], s: 'on', op: '==', n: 2 },
    }),
  ],
});
