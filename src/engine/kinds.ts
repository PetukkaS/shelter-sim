import type { ControlKind, DecorKind, Family, L10n, StateDef } from './types';

const st = (id: string, fi: string, en: string): StateDef => ({ id, label: { fi, en } });
const onoff = [st('off', 'Pois', 'Off'), st('on', 'Päällä', 'On')];
const closedOpen = [st('closed', 'Kiinni', 'Closed'), st('open', 'Auki', 'Open')];

export interface KindSpec {
  name: L10n; w: number; h: number; states: StateDef[]; extendable?: boolean;
  family: Family;
  /** Prefix for generated IDs. */
  code: string;
  /** Read-only instrument: the player cannot set it, its state is derived from `observe` rules. */
  readonly?: boolean;
  /** Opens a card when clicked. Has no state of its own and takes no part in modes. */
  inert?: boolean;
  /** Door-like object whose leaf swings out of its own footprint. */
  swing?: boolean;
  /** One line of plain description for the catalogue. */
  desc: L10n;
  /** Added in v0.7 (equipment catalogue). */
  equipment?: boolean;
}

export const FAMILIES: Record<Family, { name: L10n; order: number }> = {
  door: { name: { fi: 'Ovet ja luukut', en: 'Doors and hatches' }, order: 1 },
  ventilation: { name: { fi: 'Ilmanvaihtokoneet', en: 'Ventilation machinery' }, order: 2 },
  filter: { name: { fi: 'Suodattimet', en: 'Filters' }, order: 3 },
  valve: { name: { fi: 'Venttiilit ja pellit', en: 'Valves and dampers' }, order: 4 },
  panel: { name: { fi: 'Merkkivalot ja ohjauspaneelit', en: 'Indicator and selector panels' }, order: 5 },
  gauge: { name: { fi: 'Mittarit', en: 'Gauges' }, order: 6 },
  electrical: { name: { fi: 'Sähkökaapit', en: 'Electrical cabinets' }, order: 7 },
  power: { name: { fi: 'Varavoima', en: 'Auxiliary power' }, order: 8 },
  water: { name: { fi: 'Vesi', en: 'Water' }, order: 9 },
  sanitation: { name: { fi: 'Hygienia', en: 'Sanitation' }, order: 10 },
  storage: { name: { fi: 'Säilytys ja kalusteet', en: 'Storage and furniture' }, order: 11 },
  lighting: { name: { fi: 'Valaistus', en: 'Lighting' }, order: 12 },
};

export const CONTROL_KINDS: Record<ControlKind, KindSpec> = {
  /* ---- v0.7 equipment catalogue (fictional models) ---- */
  pdoor: { family: 'door', code: 'PO', equipment: true, swing: true, name: { fi: 'Paineovi', en: 'Pressure door' }, w: 64, h: 12, states: closedOpen, desc: { fi: 'Painava teräsovi, jonka lukitus ja saranat näkyvät. Kuvitteellinen malli.', en: 'Heavy steel door with visible locking bolts and hinges. Fictional model.' } },
  gdoor: { family: 'door', code: 'KO', equipment: true, swing: true, name: { fi: 'Kaasutiivis ovi', en: 'Gas-tight door' }, w: 64, h: 12, states: closedOpen, desc: { fi: 'Kevyempi ovi, jossa tiivistelista ja kaksi vipua. Kuvitteellinen malli.', en: 'Lighter door with a gasket and two lever latches. Fictional model.' } },
  pesc: { family: 'door', code: 'PL', equipment: true, name: { fi: 'Varapoistumisluukku', en: 'Escape hatch' }, w: 46, h: 46, states: closedOpen, desc: { fi: 'Pyöreä luukku tikkailla ja kiertolukolla.', en: 'Round hatch with a ladder and a rotary lock.' } },
  wvalve: { family: 'water', code: 'VV', equipment: true, name: { fi: 'Vesiventtiili', en: 'Supply-water valve' }, w: 46, h: 32, states: closedOpen, desc: { fi: 'Siniraitainen käsipyöräventtiili vesijohdossa.', en: 'Blue-banded hand-wheel valve on the water supply.' } },
  svalve: { family: 'sanitation', code: 'VJ', equipment: true, name: { fi: 'Viemäriventtiili', en: 'Sewer valve' }, w: 46, h: 32, states: closedOpen, desc: { fi: 'Ruskearaitainen sulkuläppä viemärissä.', en: 'Brown-banded flap valve on the sewer.' } },
  linjakaappi: { family: 'panel', code: 'LK', equipment: true, inert: true, name: { fi: 'Linjakaappi', en: 'Line cabinet' }, w: 66, h: 46, states: [st('idle', 'Valmis', 'Idle')], desc: { fi: 'Teräskaappi ja väestönsuojelun merkki. Linjakortti avautuu napsauttamalla.', en: 'Steel cabinet with the civil protection sign. Click it to open the line card.' } },
  phatch: { family: 'door', code: 'LU', equipment: true, name: { fi: 'Suojaluukku', en: 'Protective hatch' }, w: 46, h: 46, states: closedOpen, desc: { fi: 'Kiinnipultattava luukku käsipyörällä.', en: 'Bolted hatch with a hand wheel.' } },
  fanunit: { family: 'ventilation', code: 'IK', equipment: true, name: { fi: 'Ilmanvaihtokone', en: 'Ventilation unit' }, w: 70, h: 46, states: [st('off', 'Seis', 'Stopped'), st('low', 'Hidas', 'Low'), st('high', 'Nopea', 'High')], desc: { fi: 'Puhallin, moottori ja liitosprikat. Kolme käyntiasentoa.', en: 'Fan, motor and connection flanges. Three running positions.' } },
  filter: { family: 'filter', code: 'SU', equipment: true, name: { fi: 'Suodatinyksikkö', en: 'Filter unit' }, w: 40, h: 60, states: [st('idle', 'Sivussa', 'Off line'), st('inline', 'Linjassa', 'In line')], desc: { fi: 'Sylinterimäinen suodatinkotelo ja kytkentävipu.', en: 'Cylindrical filter housing with a changeover lever.' } },
  valve: { family: 'valve', code: 'VA', equipment: true, name: { fi: 'Sulkuventtiili', en: 'Shut-off valve' }, w: 46, h: 32, states: closedOpen, desc: { fi: 'Putkiventtiili käsipyörällä ja nousevalla karalla.', en: 'Pipe valve with hand wheel and rising stem.' } },
  damper: { family: 'valve', code: 'PE', equipment: true, name: { fi: 'Säätöpelti', en: 'Damper' }, w: 50, h: 32, states: [st('closed', 'Kiinni', 'Closed'), st('half', 'Puoliksi', 'Half open'), st('open', 'Auki', 'Open')], desc: { fi: 'Kanavapelti, jonka vipu lukitaan kolmeen asentoon.', en: 'Duct damper with a lever that locks in three positions.' } },
  gauge: { family: 'gauge', code: 'MI', equipment: true, readonly: true, name: { fi: 'Mittari', en: 'Gauge' }, w: 38, h: 38, states: [st('low', 'Matala', 'Low'), st('mid', 'Keski', 'Middle'), st('high', 'Korkea', 'High')], desc: { fi: 'Analoginen mittari. Vain lukema, ei käsiteltävä.', en: 'Analogue gauge. A reading only, never operated.' } },
  panel: { family: 'panel', code: 'PA', equipment: true, readonly: true, name: { fi: 'Merkkivalopaneeli', en: 'Indicator panel' }, w: 96, h: 40, states: [st('idle', 'Pimeä', 'Dark'), st('a', 'Valo A', 'Lamp A'), st('b', 'Valo B', 'Lamp B')], desc: { fi: 'Paneeli merkkivaloilla. Vain lukema.', en: 'Panel with indicator lamps. A reading only.' } },
  elcab: { family: 'electrical', code: 'SK', equipment: true, name: { fi: 'Sähkökaappi', en: 'Electrical cabinet' }, w: 58, h: 28, states: [st('off', 'Pois', 'Off'), st('mains', 'Verkko', 'Mains'), st('backup', 'Vara', 'Backup')], desc: { fi: 'Kaappi, jossa pyörivä valitsin.', en: 'Cabinet with a rotary selector.' } },
  generator: { family: 'power', code: 'VG', equipment: true, name: { fi: 'Varavoimakone', en: 'Auxiliary generator' }, w: 64, h: 42, states: [st('off', 'Seis', 'Stopped'), st('run', 'Käy', 'Running')], desc: { fi: 'Moottorigeneraattori pakoputkella ja polttoainesäiliöllä.', en: 'Engine generator with exhaust stub and fuel tank.' } },
  watertank: { family: 'water', code: 'VS', equipment: true, name: { fi: 'Vesisäiliö', en: 'Water container' }, w: 46, h: 46, states: [st('closed', 'Hana kiinni', 'Tap closed'), st('open', 'Hana auki', 'Tap open')], desc: { fi: 'Pyöreä säiliö ja hana.', en: 'Round container with a tap.' } },
  toilet: { family: 'sanitation', code: 'KU', equipment: true, name: { fi: 'Kuivakäymälä', en: 'Dry toilet' }, w: 36, h: 44, states: [st('closed', 'Kansi kiinni', 'Lid closed'), st('open', 'Kansi auki', 'Lid open')], desc: { fi: 'Kuivakäymälä kansineen.', en: 'Dry toilet with a lid.' } },

  /* ---- original objects (kept; used by the school and the hall) ---- */
  lamp: { family: 'lighting', code: 'KV', name: { fi: 'Kattovalo', en: 'Ceiling lamp' }, w: 40, h: 40, states: onoff, desc: { fi: 'Kattovalaisin.', en: 'Ceiling lamp.' } },
  desklamp: { family: 'lighting', code: 'PV', name: { fi: 'Pöytävalo', en: 'Desk lamp' }, w: 36, h: 36, states: onoff, desc: { fi: 'Pöytävalaisin.', en: 'Desk lamp.' } },
  reading: { family: 'lighting', code: 'LV', name: { fi: 'Lukuvalo', en: 'Reading light' }, w: 34, h: 34, states: onoff, desc: { fi: 'Lukuvalo.', en: 'Reading light.' } },
  switch: { family: 'electrical', code: 'KT', name: { fi: 'Kytkin', en: 'Switch' }, w: 20, h: 30, states: onoff, desc: { fi: 'Seinäkytkin.', en: 'Wall switch.' } },
  divider: { family: 'storage', code: 'JS', name: { fi: 'Jakoseinä', en: 'Folding divider' }, w: 120, h: 26, extendable: true, states: [st('retracted', 'Koottu', 'Retracted'), st('extended', 'Levitetty', 'Extended')], desc: { fi: 'Taitettava jakoseinä.', en: 'Folding room divider.' } },
  sign: { family: 'panel', code: 'KY', name: { fi: 'Kyltti', en: 'Sign' }, w: 64, h: 34, states: [st('day', 'Päivä', 'Day'), st('evening', 'Ilta', 'Evening'), st('night', 'Yö', 'Night')], desc: { fi: 'Vaihdettava kyltti.', en: 'Changeable sign.' } },
  selector: { family: 'panel', code: 'VA', name: { fi: 'Valitsin', en: 'Selector' }, w: 50, h: 50, states: [st('work', 'Työ', 'Work'), st('break', 'Tauko', 'Break'), st('rest', 'Lepo', 'Rest')], desc: { fi: 'Pyörivä valitsin.', en: 'Rotary selector.' } },
  cupboard: { family: 'storage', code: 'KA', name: { fi: 'Kaappi', en: 'Cupboard' }, w: 54, h: 28, states: closedOpen, desc: { fi: 'Varustekaappi.', en: 'Supply cupboard.' } },
  bin: { family: 'storage', code: 'SL', name: { fi: 'Säilytyslaatikko', en: 'Storage bin' }, w: 44, h: 32, states: closedOpen, desc: { fi: 'Kannellinen laatikko.', en: 'Lidded bin.' } },
  chairs: { family: 'storage', code: 'TU', name: { fi: 'Tuolit', en: 'Chairs' }, w: 76, h: 34, states: [st('stacked', 'Pinossa', 'Stacked'), st('set', 'Esillä', 'Set out')], desc: { fi: 'Tuolit pinossa tai esillä.', en: 'Chairs stacked or set out.' } },
  hatch: { family: 'door', code: 'LU', name: { fi: 'Luukku', en: 'Hatch' }, w: 46, h: 46, states: closedOpen, desc: { fi: 'Yksinkertainen luukku.', en: 'Plain hatch.' } },
  door: { family: 'door', code: 'OV', swing: true, name: { fi: 'Ovi', en: 'Door' }, w: 60, h: 60, states: closedOpen, desc: { fi: 'Yksinkertainen ovi.', en: 'Plain door.' } },
  vent: { family: 'ventilation', code: 'IV', name: { fi: 'Puhallin', en: 'Fan' }, w: 34, h: 34, states: onoff, desc: { fi: 'Pieni puhallin.', en: 'Small fan.' } },
  boards: { family: 'storage', code: 'LA', name: { fi: 'Kaukalon laidat', en: 'Rink boards' }, w: 200, h: 24, extendable: true, states: [st('stacked', 'Pinossa', 'Stacked'), st('set', 'Kentällä', 'On court')], desc: { fi: 'Kentän laidat.', en: 'Rink boards.' } },
};

export const isInertKind = (k: ControlKind): boolean => CONTROL_KINDS[k].inert === true;
export const isReadonlyKind = (k: ControlKind): boolean => CONTROL_KINDS[k].readonly === true;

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
  duct: { name: { fi: 'Ilmakanava', en: 'Air duct' }, w: 120, h: 18, resizable: true },
  pipe: { name: { fi: 'Putki', en: 'Pipe' }, w: 100, h: 8, resizable: true },
  cabletray: { name: { fi: 'Kaapelihylly', en: 'Cable tray' }, w: 100, h: 12, resizable: true },
  fuelcan: { name: { fi: 'Polttoainekanisteri', en: 'Fuel can' }, w: 20, h: 26 },
};
