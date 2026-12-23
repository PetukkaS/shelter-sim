import type { Control, ControlKind, DecorKind, Family, L10n, PortDef, StateDef } from './types';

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
  /** Fixed installation with a single position: it is inspected, never operated (terminals, wall connections, relief devices). */
  fixed?: boolean;
  /** Added in v0.7 (equipment catalogue). */
  equipment?: boolean;
  /** Typed local ports (schema 5). Rotated and mirrored together with the object. */
  ports?: PortDef[];
  /** Kept so that old layouts still load, but not offered in the palette: it has no functional role in the connected model. */
  legacy?: boolean;
  /** Can be mounted on a wall (live placement preview, side and orientation). */
  wall?: boolean;
  /** Width of the wall opening this object needs when mounted. 0 = it is mounted in the wall without a passage. */
  aperture?: number;
  /** v1.3: the wall itself can be the connection (standalone wall opening) between two identified spaces. */
  walldev?: boolean;
}

const P = (id: string, medium: PortDef['medium'], x: number, y: number, dir: PortDef['dir']): PortDef => ({ id, medium, x, y, dir });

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
  pdoor: { family: 'door', code: 'PO', wall: true, aperture: 60, equipment: true, swing: true, name: { fi: 'Paineovi', en: 'Pressure door' }, w: 64, h: 12, states: closedOpen, desc: { fi: 'Painava teräsovi, jonka lukitus ja saranat näkyvät.', en: 'Heavy steel door with visible locking bolts and hinges.' } },
  gdoor: { family: 'door', code: 'KO', wall: true, aperture: 60, equipment: true, swing: true, name: { fi: 'Kaasutiivis ovi', en: 'Gas-tight door' }, w: 64, h: 12, states: closedOpen, desc: { fi: 'Kevyempi ovi, jossa tiivistelista ja kaksi vipua.', en: 'Lighter door with a gasket and two lever latches.' } },
  pesc: { family: 'door', code: 'PL', wall: true, aperture: 46, equipment: true, name: { fi: 'Varapoistumisluukku', en: 'Escape hatch' }, w: 46, h: 46, states: closedOpen, desc: { fi: 'Pyöreä luukku tikkailla ja kiertolukolla.', en: 'Round hatch with a ladder and a rotary lock.' } },
  wvalve: { family: 'water', code: 'VV', wall: true, aperture: 0, ports: [P('a', 'water', -24, 0, 180), P('b', 'water', 24, 0, 0)], equipment: true, name: { fi: 'Vesiventtiili', en: 'Supply-water valve' }, w: 46, h: 32, states: closedOpen, desc: { fi: 'Siniraitainen käsipyöräventtiili vesijohdossa.', en: 'Blue-banded hand-wheel valve on the water supply.' } },
  svalve: { family: 'sanitation', code: 'VJ', wall: true, aperture: 0, ports: [P('a', 'sewer', -24, 0, 180), P('b', 'sewer', 24, 0, 0)], equipment: true, name: { fi: 'Viemäriventtiili', en: 'Sewer valve' }, w: 46, h: 32, states: closedOpen, desc: { fi: 'Ruskearaitainen sulkuläppä viemärissä.', en: 'Brown-banded flap valve on the sewer.' } },
  linjakaappi: { family: 'panel', code: 'LK', equipment: true, inert: true, name: { fi: 'Linjakaappi', en: 'Line cabinet' }, w: 66, h: 46, states: [st('idle', 'Valmis', 'Idle')], desc: { fi: 'Teräskaappi ja väestönsuojelun merkki. Linjakortti avautuu napsauttamalla.', en: 'Steel cabinet with the civil protection sign. Click it to open the line card.' } },
  phatch: { family: 'door', code: 'LU', wall: true, aperture: 46, equipment: true, name: { fi: 'Suojaluukku', en: 'Protective hatch' }, w: 46, h: 46, states: closedOpen, desc: { fi: 'Kiinnipultattava luukku käsipyörällä.', en: 'Bolted hatch with a hand wheel.' } },
  fanunit: { family: 'ventilation', code: 'IK', ports: [P('a', 'air', -40, 0, 180), P('b', 'air', 40, 0, 0)], equipment: true, name: { fi: 'Puhallin', en: 'Blower' }, w: 70, h: 46, states: [st('off', 'Seis', 'Stopped'), st('low', 'Hidas', 'Low'), st('high', 'Nopea', 'High')], desc: { fi: 'Suojakäytön puhallin: ottoprikka vasemmalla, painepuoli oikealla. Vaikuttaa vain, jos se on kytketty.', en: 'Shelter-use blower: inlet flange on the left, pressure side on the right. It has an effect only when connected.' } },
  filter: { family: 'filter', code: 'SU', ports: [P('a', 'air', -32, -9, 180), P('b', 'air', 32, 12, 0)], equipment: true, name: { fi: 'Suodatin', en: 'Filter' }, w: 40, h: 60, states: [st('idle', 'Sivussa', 'Off line'), st('inline', 'Linjassa', 'In line')], desc: { fi: 'Suodatinkotelo. Ilma kulkee vain, kun vipu on asennossa Linjassa. Kulku suodattimen läpi merkitään erikseen.', en: 'Filter housing. Air passes only with the lever In line. Passing through a filter is tracked separately.' } },
  valve: { family: 'valve', code: 'VA', ports: [P('a', 'air', -24, 0, 180), P('b', 'air', 24, 0, 0)], equipment: true, name: { fi: 'Sulkupelti', en: 'Shut-off damper' }, w: 46, h: 32, states: closedOpen, desc: { fi: 'Sulkee tai avaa kanavan. Suljettu venttiili katkaisee reitin.', en: 'Closes or opens a duct. A closed valve cuts the path.' } },
  damper: { family: 'valve', code: 'PE', ports: [P('a', 'air', -28, 0, 180), P('b', 'air', 28, 0, 0)], equipment: true, name: { fi: 'Läppäpelti', en: 'Butterfly damper' }, w: 50, h: 32, states: [st('closed', 'Kiinni', 'Closed'), st('half', 'Puoliksi', 'Half open'), st('open', 'Auki', 'Open')], desc: { fi: 'Kanavan läppäpelti: pyörivä levy, vipu lukitaan kolmeen asentoon.', en: 'Duct butterfly damper: a rotating disc, the lever locks in three positions.' } },
  gauge: { family: 'gauge', code: 'MI', equipment: true, readonly: true, name: { fi: 'Mittari (analoginen)', en: 'Gauge (analogue)' }, w: 38, h: 38, states: [st('low', 'Matala', 'Low'), st('mid', 'Keski', 'Middle'), st('high', 'Korkea', 'High')], desc: { fi: 'Analoginen mittari.', en: 'Analogue gauge.' } },
  panel: { family: 'panel', code: 'PA', equipment: true, readonly: true, name: { fi: 'Merkkivalopaneeli', en: 'Indicator panel' }, w: 96, h: 40, states: [st('idle', 'Pimeä', 'Dark'), st('a', 'Valo A', 'Lamp A'), st('b', 'Valo B', 'Lamp B')], desc: { fi: 'Paneeli merkkivaloilla.', en: 'Panel with indicator lamps.' } },
  elcab: { family: 'electrical', code: 'SK', equipment: true, name: { fi: 'Sähkökaappi', en: 'Electrical cabinet' }, w: 58, h: 28, states: [st('off', 'Pois', 'Off'), st('mains', 'Verkko', 'Mains'), st('backup', 'Vara', 'Backup')], desc: { fi: 'Kaappi, jossa pyörivä valitsin.', en: 'Cabinet with a rotary selector.' } },
  generator: { family: 'power', code: 'VG', equipment: true, name: { fi: 'Varavoimakone', en: 'Auxiliary generator' }, w: 64, h: 42, states: [st('off', 'Seis', 'Stopped'), st('run', 'Käy', 'Running')], desc: { fi: 'Moottorigeneraattori pakoputkella ja polttoainesäiliöllä.', en: 'Engine generator with exhaust stub and fuel tank.' } },
  watertank: { family: 'water', code: 'VS', ports: [P('in', 'water', 0, -24, 270)], equipment: true, name: { fi: 'Vesisäiliö', en: 'Water container' }, w: 46, h: 46, states: [st('closed', 'Hana kiinni', 'Tap closed'), st('open', 'Hana auki', 'Tap open')], desc: { fi: 'Pyöreä säiliö ja hana.', en: 'Round container with a tap.' } },
  toilet: { family: 'sanitation', code: 'KU', ports: [P('out', 'sewer', 0, 23, 90)], equipment: true, name: { fi: 'Käymälä (vanha malli)', en: 'Toilet (legacy)' }, w: 36, h: 44, states: [st('closed', 'Kansi kiinni', 'Lid closed'), st('open', 'Kansi auki', 'Lid open')], desc: { fi: 'Aiemman version käymälä, jossa on viemäriliitäntä. Tyyppiä ei voi päätellä: vaihda Vesi-WC:ksi tai Kuivakäymäläksi.', en: 'Toilet from an earlier version with a sewer port. Its type cannot be inferred: replace it with a Water closet or a Dry toilet.' } },
  sink: { family: 'sanitation', code: 'PA', ports: [P('w', 'water', -14, -22, 270), P('d', 'sewer', 0, 23, 90)], equipment: true, name: { fi: 'Pesuallas', en: 'Sink' }, w: 44, h: 44, states: [st('closed', 'Hana kiinni', 'Tap closed'), st('open', 'Hana auki', 'Tap open')], desc: { fi: 'Pesuallas: vesiliitäntä ja erillinen viemäriliitäntä. Vesi ja viemäri ovat eri asioita.', en: 'Sink with a water inlet and a separate drain outlet. Water and drainage are different things.' } },
  wc: { family: 'sanitation', code: 'WC', ports: [P('w', 'water', 0, -24, 270), P('d', 'sewer', 0, 23, 90)], equipment: true, name: { fi: 'Vesi-WC', en: 'Water closet' }, w: 36, h: 48, states: [st('closed', 'Kansi kiinni', 'Lid closed'), st('open', 'Kansi auki', 'Lid open')], desc: { fi: 'Vesi-WC: vesiliitäntä huuhteluun ja erillinen viemäriliitäntä. Käyttökelpoisuus vaatii sekä veden että viemärin.', en: 'Water closet: a water inlet for flushing and a separate drain outlet. Usable only with both water and drain.' } },
  drytoilet: { family: 'sanitation', code: 'KU', equipment: true, name: { fi: 'Kuivakäymälä', en: 'Dry toilet' }, w: 36, h: 44, states: [st('closed', 'Kansi kiinni', 'Lid closed'), st('open', 'Kansi auki', 'Lid open')], desc: { fi: 'Kuivakäymälä ilman vesi- ja viemäriliitäntää. Toimii yksinään.', en: 'Dry toilet with no water or sewer connection. Works on its own.' } },
  floordrain: { family: 'sanitation', code: 'LK', fixed: true, ports: [P('d', 'sewer', 0, 15, 90)], equipment: true, name: { fi: 'Lattiakaivo', en: 'Floor drain' }, w: 34, h: 34, states: [st('open', 'Auki', 'Open')], desc: { fi: 'Lattiakaivo viemäriin. Vesilukon tila on oma asetuksensa.', en: 'Floor drain to the sewer. The water seal (trap) has its own setting.' } },

  /* ---- v1.2 connected equipment (fictional models). Ports decide reachability. ---- */
  ivunit: { family: 'ventilation', code: 'IV', equipment: true, ports: [P('a', 'air', -42, 0, 180), P('b', 'air', 42, 0, 0)], name: { fi: 'IV-kone', en: 'Normal-use ventilation unit' }, w: 76, h: 44, states: [st('off', 'Seis', 'Stopped'), st('on', 'Käy', 'Running')], desc: { fi: 'Arjen ilmanvaihtokone. Suodattamaton haara on skenaariovalinta, ei yleinen ratkaisu.', en: 'Everyday ventilation unit. The unfiltered branch is a scenario choice, not a universal arrangement.' } },
  diverter: { family: 'valve', code: 'VK', equipment: true, ports: [P('c', 'air', -30, 0, 180), P('a', 'air', 30, -14, 0), P('b', 'air', 30, 14, 0)], name: { fi: 'Vaihtopelti', en: 'Diverter' }, w: 60, h: 44, states: [st('a', 'Reitti A', 'Path A'), st('b', 'Reitti B', 'Path B')], desc: { fi: 'Yhdistää yhteisen liitännän C joko haaraan A tai B.', en: 'Joins the common port C to branch A or branch B.' } },
  intake: { family: 'ventilation', code: 'UO', fixed: true, equipment: true, wall: true, aperture: 0, ports: [P('out', 'air', 0, -15, 270)], name: { fi: 'Ulkoilman otto', en: 'Outside-air intake' }, w: 40, h: 22, states: [st('open', 'Auki', 'Open')], desc: { fi: 'Seinään asennettu ulkoilman ottoaukko. Ilman lähde.', en: 'Wall-mounted outside-air intake. The source of the air.' } },
  diffuser: { family: 'ventilation', code: 'TP', fixed: true, equipment: true, ports: [P('in', 'air', -24, 0, 180)], name: { fi: 'Tuloilmapääte', en: 'Supply terminal' }, w: 44, h: 28, states: [st('open', 'Auki', 'Open')], desc: { fi: 'Tuo ilman suojatilaan. Kanava, joka ei pääty tähän, ei tuo ilmaa sisään.', en: 'Delivers air into the shelter room. A duct that does not end here brings no air in.' } },
  exhin: { family: 'ventilation', code: 'PO', fixed: true, equipment: true, ports: [P('out', 'air', 24, 0, 0)], name: { fi: 'Poistoilman otto', en: 'Exhaust inlet' }, w: 44, h: 28, states: [st('open', 'Auki', 'Open')], desc: { fi: 'Ottaa ilmaa suojatilasta poistokanavaan.', en: 'Takes air from the shelter room into the exhaust duct.' } },
  outlet: { family: 'ventilation', code: 'UL', fixed: true, equipment: true, wall: true, aperture: 0, ports: [P('in', 'air', 0, -15, 270)], name: { fi: 'Poistoilman ulospuhallus', en: 'Exhaust outlet' }, w: 40, h: 22, states: [st('open', 'Auki', 'Open')], desc: { fi: 'Seinään asennettu poistoilman ulostulo ulkoilmaan.', en: 'Wall-mounted exhaust outlet to the outside.' } },
  relief: { walldev: true, family: 'valve', code: 'YP', fixed: true, equipment: true, wall: true, aperture: 0, ports: [P('in', 'air', 0, -16, 270)], name: { fi: 'Ylipainepelti', en: 'Pressure relief device' }, w: 40, h: 24, states: [st('armed', 'Valmis', 'Armed')], desc: { fi: 'Seinään asennettu. Päästää ilmaa ulos, kun paine ylittää pelin vasteen rajan. Ei sulkeudu käänteistapahtumassa.', en: 'Wall-mounted. Lets air out above the game response threshold. Does not close on a reverse event.' } },
  backflow: { walldev: true, family: 'valve', code: 'PK', fixed: true, equipment: true, wall: true, aperture: 0, ports: [P('in', 'air', 0, -16, 270)], name: { fi: 'Paluuläppä', en: 'Reverse-closure flap' }, w: 40, h: 24, states: [st('armed', 'Valmis', 'Armed')], desc: { fi: 'Seinään asennettu. Sulkeutuu viiveellä käänteistapahtumassa, mutta ei päästä ylipainetta ulos.', en: 'Wall-mounted. Closes after a delay on a reverse event, but does not relieve overpressure.' } },
  reliefclosure: { walldev: true, family: 'valve', code: 'YS', fixed: true, equipment: true, wall: true, aperture: 0, ports: [P('in', 'air', 0, -16, 270)], name: { fi: 'Ylipaine- ja sulkupelti', en: 'Relief and closure device' }, w: 44, h: 26, states: [st('armed', 'Valmis', 'Armed')], desc: { fi: 'Yhdistelmämalli: sekä ylipaineen päästö että sulkeutuminen käänteistapahtumassa.', en: 'Combined variant: both pressure relief and closure on a reverse event.' } },
  wallvent: { walldev: true, family: 'valve', code: 'SP', wall: true, aperture: 0, equipment: true, name: { fi: 'Seinäpelti (ilma-aukko)', en: 'Wall vent damper' }, w: 44, h: 26, states: closedOpen, desc: { fi: 'Seinään asennettu ilma-aukko, jonka voi avata tai sulkea. Toimii ilman kanavaa.', en: 'Wall-mounted air aperture that can be opened or closed. Works without any duct.' } },
  transfer: { walldev: true, family: 'ventilation', code: 'SS', fixed: true, wall: true, aperture: 0, equipment: true, name: { fi: 'Siirtoilmasäleikkö', en: 'Transfer grille' }, w: 44, h: 26, states: [st('open', 'Auki', 'Open')], desc: { fi: 'Kiinteä säleikkö seinässä kahden huoneen välillä. Aina auki.', en: 'Fixed grille in a wall between two rooms. Always open.' } },
  transferdamper: { walldev: true, family: 'ventilation', code: 'SK', wall: true, aperture: 0, equipment: true, name: { fi: 'Siirtoilmapelti', en: 'Transfer damper' }, w: 44, h: 26, states: closedOpen, desc: { fi: 'Säädettävä pelti seinässä kahden huoneen välillä. Käsin auki tai kiinni.', en: 'Controllable damper in a wall between two rooms. Opened or closed by hand.' } },
  wmain: { family: 'water', code: 'VL', fixed: true, equipment: true, wall: true, aperture: 0, ports: [P('out', 'water', 0, -15, 270)], name: { fi: 'Vesiliitäntä', en: 'Water inlet' }, w: 36, h: 22, states: [st('open', 'Auki', 'Open')], desc: { fi: 'Vesijohdon liitäntä seinässä. Veden lähde.', en: 'Wall connection of the water supply. The water source.' } },
  sout: { family: 'sanitation', code: 'VT', fixed: true, equipment: true, wall: true, aperture: 0, ports: [P('in', 'sewer', 0, -15, 270)], name: { fi: 'Viemäriliitäntä', en: 'Sewer outlet' }, w: 36, h: 22, states: [st('open', 'Auki', 'Open')], desc: { fi: 'Viemärin liitäntä seinässä. Jäteveden purkupaikka.', en: 'Wall connection of the sewer. Where waste water leaves.' } },

  /* ---- original objects (kept so that old layouts load; most are not offered in the palette any more) ---- */
  lamp: { family: 'lighting', code: 'KV', legacy: true, name: { fi: 'Kattovalo', en: 'Ceiling lamp' }, w: 40, h: 40, states: onoff, desc: { fi: 'Kattovalaisin.', en: 'Ceiling lamp.' } },
  desklamp: { family: 'lighting', code: 'PV', legacy: true, name: { fi: 'Pöytävalo', en: 'Desk lamp' }, w: 36, h: 36, states: onoff, desc: { fi: 'Pöytävalaisin.', en: 'Desk lamp.' } },
  reading: { family: 'lighting', code: 'LV', legacy: true, name: { fi: 'Lukuvalo', en: 'Reading light' }, w: 34, h: 34, states: onoff, desc: { fi: 'Lukuvalo.', en: 'Reading light.' } },
  switch: { family: 'electrical', code: 'KT', legacy: true, name: { fi: 'Kytkin', en: 'Switch' }, w: 20, h: 30, states: onoff, desc: { fi: 'Seinäkytkin.', en: 'Wall switch.' } },
  divider: { family: 'storage', code: 'JS', legacy: true, name: { fi: 'Jakoseinä', en: 'Folding divider' }, w: 120, h: 26, extendable: true, states: [st('retracted', 'Koottu', 'Retracted'), st('extended', 'Levitetty', 'Extended')], desc: { fi: 'Taitettava jakoseinä.', en: 'Folding room divider.' } },
  sign: { family: 'panel', code: 'KY', legacy: true, name: { fi: 'Kyltti', en: 'Sign' }, w: 64, h: 34, states: [st('day', 'Päivä', 'Day'), st('evening', 'Ilta', 'Evening'), st('night', 'Yö', 'Night')], desc: { fi: 'Vaihdettava kyltti.', en: 'Changeable sign.' } },
  selector: { family: 'panel', code: 'VA', legacy: true, name: { fi: 'Valitsin', en: 'Selector' }, w: 50, h: 50, states: [st('work', 'Työ', 'Work'), st('break', 'Tauko', 'Break'), st('rest', 'Lepo', 'Rest')], desc: { fi: 'Pyörivä valitsin.', en: 'Rotary selector.' } },
  cupboard: { family: 'storage', code: 'KA', legacy: true, name: { fi: 'Kaappi', en: 'Cupboard' }, w: 54, h: 28, states: closedOpen, desc: { fi: 'Varustekaappi.', en: 'Supply cupboard.' } },
  bin: { family: 'storage', code: 'SL', legacy: true, name: { fi: 'Säilytyslaatikko', en: 'Storage bin' }, w: 44, h: 32, states: closedOpen, desc: { fi: 'Kannellinen laatikko.', en: 'Lidded bin.' } },
  chairs: { family: 'storage', code: 'TU', legacy: true, name: { fi: 'Tuolit', en: 'Chairs' }, w: 76, h: 34, states: [st('stacked', 'Pinossa', 'Stacked'), st('set', 'Esillä', 'Set out')], desc: { fi: 'Tuolit pinossa tai esillä.', en: 'Chairs stacked or set out.' } },
  hatch: { family: 'door', code: 'LU', wall: true, aperture: 46, name: { fi: 'Huoltoluukku', en: 'Access hatch' }, w: 46, h: 46, states: closedOpen, desc: { fi: 'Yksinkertainen luukku.', en: 'Plain hatch.' } },
  door: { family: 'door', code: 'OV', wall: true, aperture: 60, swing: true, name: { fi: 'Huoneovi', en: 'Room door' }, w: 60, h: 60, states: closedOpen, desc: { fi: 'Yksinkertainen ovi.', en: 'Plain door.' } },
  vent: { family: 'ventilation', code: 'IV', legacy: true, name: { fi: 'Pieni puhallin', en: 'Small fan' }, w: 34, h: 34, states: onoff, desc: { fi: 'Pieni puhallin.', en: 'Small fan.' } },
  boards: { family: 'storage', code: 'LA', legacy: true, name: { fi: 'Kaukalon laidat', en: 'Rink boards' }, w: 200, h: 24, extendable: true, states: [st('stacked', 'Pinossa', 'Stacked'), st('set', 'Kentällä', 'On court')], desc: { fi: 'Kentän laidat.', en: 'Rink boards.' } },
};

export const portsOf = (k: ControlKind): PortDef[] => CONTROL_KINDS[k].ports ?? [];
/** Can the wall itself be this object's connection (no duct)? */
export const isWallDevKind = (k: ControlKind): boolean => CONTROL_KINDS[k].walldev === true;
/** 'wall' = standalone wall opening, 'duct' = ducted endpoint. A missing value is the legacy ducted variant when the kind has a port. */
export const connOf = (c: Control): 'wall' | 'duct' => (!isWallDevKind(c.kind) ? 'duct' : c.conn ?? ((CONTROL_KINDS[c.kind].ports ?? []).length ? 'duct' : 'wall'));
/** Ports of this particular object: a standalone wall device has none. */
export const portsFor = (c: Control): PortDef[] => (isWallDevKind(c.kind) && connOf(c) === 'wall' ? [] : CONTROL_KINDS[c.kind].ports ?? []);
export const isFixedKind = (k: ControlKind): boolean => CONTROL_KINDS[k].fixed === true;
/** Kinds that close a room or the shelter like a door. */
export const DOORLIKE: string[] = ['pdoor', 'gdoor', 'pesc', 'phatch', 'hatch', 'door'];
export const isDoorLike = (c: Control): boolean => DOORLIKE.includes(c.kind);
export const isInertKind = (k: ControlKind): boolean => CONTROL_KINDS[k].inert === true;
export const isReadonlyKind = (k: ControlKind): boolean => CONTROL_KINDS[k].readonly === true;

export const DECOR_KINDS: Record<DecorKind, { name: L10n; w: number; h: number; resizable?: boolean; legacy?: boolean }> = {
  table: { name: { fi: 'Pöytä', en: 'Table' }, w: 80, h: 40, resizable: true, legacy: true },
  shelf: { name: { fi: 'Hylly', en: 'Shelf' }, w: 90, h: 20, resizable: true },
  bench: { name: { fi: 'Penkki', en: 'Bench' }, w: 80, h: 18, resizable: true, legacy: true },
  lockers: { name: { fi: 'Vaatekaapit', en: 'Lockers' }, w: 100, h: 24, resizable: true },
  pillar: { name: { fi: 'Pilari', en: 'Pillar' }, w: 26, h: 26 },
  goal: { name: { fi: 'Maali', en: 'Goal' }, w: 36, h: 28, legacy: true },
  court: { name: { fi: 'Kenttämerkinnät', en: 'Court markings' }, w: 400, h: 200, resizable: true, legacy: true },
  crates: { name: { fi: 'Laatikkopino', en: 'Crate stack' }, w: 50, h: 40 },
  stairs: { name: { fi: 'Portaat', en: 'Stairs' }, w: 50, h: 80, resizable: true },
  sink: { name: { fi: 'Pesuallas', en: 'Sink' }, w: 44, h: 30, legacy: true },
  rug: { name: { fi: 'Matto', en: 'Rug' }, w: 90, h: 60, resizable: true, legacy: true },
  bunk: { name: { fi: 'Vuode', en: 'Bunk' }, w: 70, h: 36, legacy: true },
  cabinet: { name: { fi: 'Kaappi (kiintokaluste)', en: 'Fixed cabinet' }, w: 60, h: 24, resizable: true },
  stackedChairs: { name: { fi: 'Pinotut tuolit', en: 'Stacked chairs' }, w: 30, h: 30, legacy: true },
  stackedBoards: { name: { fi: 'Pinotut laidat', en: 'Stacked boards' }, w: 70, h: 26, legacy: true },
  indicator: { name: { fi: 'Merkkivalotaulu', en: 'Indicator panel' }, w: 150, h: 34 },
  duct: { name: { fi: 'Ilmakanava', en: 'Air duct' }, w: 120, h: 18, resizable: true, legacy: true },
  pipe: { name: { fi: 'Putki', en: 'Pipe' }, w: 100, h: 8, resizable: true, legacy: true },
  cabletray: { name: { fi: 'Kaapelihylly', en: 'Cable tray' }, w: 100, h: 12, resizable: true, legacy: true },
  fuelcan: { name: { fi: 'Polttoainekanisteri', en: 'Fuel can' }, w: 20, h: 26, legacy: true },
};
