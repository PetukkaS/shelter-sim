import type { ControlKind, DecorKind, L10n, StateDef } from './types';

const st = (id: string, fi: string, en: string): StateDef => ({ id, label: { fi, en } });
const onoff = [st('off', 'Pois', 'Off'), st('on', 'Päällä', 'On')];

export interface KindSpec { name: L10n; w: number; h: number; states: StateDef[]; extendable?: boolean }

export const CONTROL_KINDS: Record<ControlKind, KindSpec> = {
  lamp: { name: { fi: 'Kattovalo', en: 'Ceiling lamp' }, w: 40, h: 40, states: onoff },
  desklamp: { name: { fi: 'Pöytävalo', en: 'Desk lamp' }, w: 36, h: 36, states: onoff },
  reading: { name: { fi: 'Lukuvalo', en: 'Reading light' }, w: 34, h: 34, states: onoff },
  switch: { name: { fi: 'Kytkin', en: 'Switch' }, w: 20, h: 30, states: onoff },
  divider: { name: { fi: 'Jakoseinä', en: 'Folding divider' }, w: 120, h: 26, extendable: true, states: [st('retracted', 'Koottu', 'Retracted'), st('extended', 'Levitetty', 'Extended')] },
  sign: { name: { fi: 'Kyltti', en: 'Sign' }, w: 64, h: 34, states: [st('day', 'Päivä', 'Day'), st('evening', 'Ilta', 'Evening'), st('night', 'Yö', 'Night')] },
  selector: { name: { fi: 'Valitsin', en: 'Selector' }, w: 50, h: 50, states: [st('work', 'Työ', 'Work'), st('break', 'Tauko', 'Break'), st('rest', 'Lepo', 'Rest')] },
  cupboard: { name: { fi: 'Kaappi', en: 'Cupboard' }, w: 54, h: 28, states: [st('closed', 'Kiinni', 'Closed'), st('open', 'Auki', 'Open')] },
  bin: { name: { fi: 'Säilytyslaatikko', en: 'Storage bin' }, w: 44, h: 32, states: [st('closed', 'Kiinni', 'Closed'), st('open', 'Auki', 'Open')] },
  chairs: { name: { fi: 'Tuolit', en: 'Chairs' }, w: 76, h: 34, states: [st('stacked', 'Pinossa', 'Stacked'), st('set', 'Esillä', 'Set out')] },
  hatch: { name: { fi: 'Luukku', en: 'Hatch' }, w: 46, h: 46, states: [st('closed', 'Kiinni', 'Closed'), st('open', 'Auki', 'Open')] },
  door: { name: { fi: 'Ovi', en: 'Door' }, w: 60, h: 60, states: [st('closed', 'Kiinni', 'Closed'), st('open', 'Auki', 'Open')] },
  vent: { name: { fi: 'Puhallin', en: 'Fan' }, w: 34, h: 34, states: onoff },
  boards: { name: { fi: 'Kaukalon laidat', en: 'Rink boards' }, w: 200, h: 24, extendable: true, states: [st('stacked', 'Pinossa', 'Stacked'), st('set', 'Kentällä', 'On court')] },
};

export const DECOR_KINDS: Record<DecorKind, { name: L10n; w: number; h: number; resizable?: boolean }> = {
  table: { name: { fi: 'Pöytä', en: 'Table' }, w: 80, h: 40, resizable: true },
  shelf: { name: { fi: 'Hylly', en: 'Shelf' }, w: 90, h: 20, resizable: true },
  bench: { name: { fi: 'Penkki', en: 'Bench' }, w: 80, h: 18, resizable: true },
  lockers: { name: { fi: 'Vaatekaapit', en: 'Lockers' }, w: 100, h: 24, resizable: true },
  pillar: { name: { fi: 'Pilari', en: 'Pillar' }, w: 26, h: 26 },
  goal: { name: { fi: 'Maali', en: 'Goal' }, w: 36, h: 28 },
  court: { name: { fi: 'Kenttämerkinnät', en: 'Court markings' }, w: 400, h: 200, resizable: true },
  crates: { name: { fi: 'Laatikkopino', en: 'Crate stack' }, w: 50, h: 40 },
  stairs: { name: { fi: 'Portaat', en: 'Stairs' }, w: 50, h: 80, resizable: true },
  sink: { name: { fi: 'Pesuallas', en: 'Sink' }, w: 44, h: 30 },
  rug: { name: { fi: 'Matto', en: 'Rug' }, w: 90, h: 60, resizable: true },
  bunk: { name: { fi: 'Vuode', en: 'Bunk' }, w: 70, h: 36 },
  cabinet: { name: { fi: 'Kaappi (kiintokaluste)', en: 'Fixed cabinet' }, w: 60, h: 24, resizable: true },
  stackedChairs: { name: { fi: 'Pinotut tuolit', en: 'Stacked chairs' }, w: 30, h: 30 },
  stackedBoards: { name: { fi: 'Pinotut laidat', en: 'Stacked boards' }, w: 70, h: 26 },
  indicator: { name: { fi: 'Merkkivalotaulu', en: 'Indicator panel' }, w: 150, h: 34 },
};
