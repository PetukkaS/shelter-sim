/**
 * Equipment dictionary (v1.3): localised, data-driven help for every interactive object.
 *
 * Each entry separates what a real-world term means (`term`, general terminology) from what THIS GAME does (`game`).
 * Nothing here claims a manufacturer value. See docs/equipment-sources.md for the source and assumption table.
 */
import type { Control, ControlKind, L10n } from './types';
import { CONTROL_KINDS } from './kinds';

export interface EquipText {
  /** One sentence: what it is for. */
  purpose: L10n;
  /** How it connects: wall opening, duct ports, water, drain. */
  connection: L10n;
  /** What the player can choose. */
  options?: L10n;
  /** What happens without the player acting. */
  auto?: L10n;
}
const T = (fi: string, en: string): L10n => ({ fi, en });

export const EQUIPMENT: Partial<Record<ControlKind, EquipText>> = {
  relief: {
    purpose: T('Ylipaineventtiili päästää ylipaineen ulos suojatilasta.', 'A pressure relief valve lets overpressure out of the shelter.'),
    connection: T('Asennetaan seinään. Ei tarvitse kanavaa.', 'Mounted in a wall. Needs no duct.'),
    auto: T('Aukeaa itsestään, kun paine ylittää pelin vasteen rajan. Ei vaadi käyttäjän toimia.', 'Opens by itself above the game response threshold. No player action needed.'),
  },
  backflow: {
    purpose: T('Takaiskuventtiili estää ilman virtauksen takaisin ulkoa sisään.', 'A non-return valve stops air flowing back from outside to inside.'),
    connection: T('Asennetaan seinään. Ei tarvitse kanavaa.', 'Mounted in a wall. Needs no duct.'),
    auto: T('Sulkeutuu itsestään käänteisvirtauksessa. Ei päästä ylipainetta ulos.', 'Closes by itself on reverse flow. It does not relieve overpressure.'),
  },
  reliefclosure: {
    purpose: T('Ylipaine- ja sulkupelti yhdistää paineen päästön ja sulkeutumisen (pelin yhdistelmämalli).', 'Combined relief and closure device (a game combination).'),
    connection: T('Asennetaan seinään. Ei tarvitse kanavaa.', 'Mounted in a wall. Needs no duct.'),
    auto: T('Päästää ylipaineen ulos ja sulkeutuu käänteistapahtumassa.', 'Relieves overpressure and closes on a reverse event.'),
  },
  wallvent: {
    purpose: T('Seinäpelti avaa tai sulkee ilma-aukon seinässä käsin.', 'A wall vent damper opens or closes an air aperture in a wall by hand.'),
    connection: T('Asennetaan seinään. Toimii ilman kanavaa; ilma kulkee seinän läpi.', 'Mounted in a wall. Works without a duct; air passes through the wall.'),
    options: T('Auki tai kiinni.', 'Open or closed.'),
  },
  valve: {
    purpose: T('Sulkupelti katkaisee tai avaa kanavan.', 'A shut-off damper cuts or opens a duct.'),
    connection: T('Asennetaan kanavaan, kaksi liitäntää.', 'Fitted in a duct, two ports.'),
    options: T('Auki tai kiinni.', 'Open or closed.'),
  },
  damper: {
    purpose: T('Säätöpelti rajoittaa ilmavirtaa kanavassa.', 'An adjustable damper limits airflow in a duct.'),
    connection: T('Asennetaan kanavaan, kaksi liitäntää.', 'Fitted in a duct, two ports.'),
    options: T('Asento valitaan portaittain; terän kulma näkyy symbolissa. Läpäisy ei ole suoraan verrannollinen kulmaan.', 'Position is set in steps; the blade angle shows on the symbol. Passage is not proportional to the angle.'),
  },
  diverter: {
    purpose: T('Vaihtopelti ohjaa ilman yhdestä kanavasta joko haaraan A tai B.', 'A diverter damper sends air from one duct into branch A or B.'),
    connection: T('Kolme liitäntää: yhteinen C ja haarat A ja B.', 'Three ports: common C and branches A and B.'),
    options: T('Reitti A tai reitti B.', 'Path A or path B.'),
  },
  fanunit: {
    purpose: T('Suojapuhallin tuo tai poistaa ilmaa suojatilassa.', 'The shelter blower moves air into or out of the shelter.'),
    connection: T('Asennetaan kanavaan, kaksi liitäntää. Suodatus päätellään reitistä.', 'Fitted in a duct, two ports. Filtration is inferred from the route.'),
    options: T('Seis, sähkönopeudet ja mahdollinen käsikäyttö. Veivaus ei vaadi sähköä.', 'Stopped, electric speeds and optional manual drive. Cranking needs no power.'),
    auto: T('Sähkön katketessa sähköasetus lakkaa tuottamasta ilmaa. Veivaus ei käynnisty itsestään.', 'On power loss the electric setting stops delivering air. Cranking never starts by itself.'),
  },
  ivunit: {
    purpose: T('IV-kone on arjen ilmanvaihtoa varten, ei suojakäyttöä.', 'The normal-use ventilation unit is for everyday ventilation, not shelter use.'),
    connection: T('Asennetaan kanavaan, kaksi liitäntää.', 'Fitted in a duct, two ports.'),
    options: T('Seis tai käy.', 'Stopped or running.'),
  },
  filter: {
    purpose: T('Erityissuodatin puhdistaa suojailman. Suodatus päätellään siitä, kulkeeko ilma suodattimen kautta.', 'The special filter cleans shelter air. Filtration follows from whether air passes through it.'),
    connection: T('Asennetaan kanavaan, kaksi liitäntää.', 'Fitted in a duct, two ports.'),
    options: T('Sivussa tai linjassa.', 'Off line or in line.'),
  },
  toilet: {
    purpose: T('Vanha käymälämalli (tuotu aiemmasta versiosta): kuivakäymälä viemäriliitännällä.', 'Legacy toilet (imported from an earlier version): a dry toilet with a sewer port.'),
    connection: T('Viemäriliitäntä. Ilma- ja vesivuotoja ei päätellä tästä.', 'Sewer port. No air or water leakage is inferred from it.'),
  },
  sink: {
    purpose: T('Pesuallas tarvitsee vesiliitännän ja erillisen viemäriliitännän.', 'A sink needs a water inlet and a separate drain outlet.'),
    connection: T('Vesi (hana) ja viemäri ovat kaksi eri liitäntää. Vesi ei kulje viemäriin eikä ilmaa vesiputken kautta.', 'Water (tap) and drain are two separate connections. Water does not travel as air, and the drain carries no supply water.'),
    options: T('Hana auki tai kiinni.', 'Tap open or closed.'),
  },
  wc: {
    purpose: T('Vesi-WC tarvitsee vettä huuhteluun ja viemärin jätteen poistoon.', 'A water closet needs water to flush and a drain to carry waste away.'),
    connection: T('Vesiliitäntä ja viemäriliitäntä ovat erilliset. Käyttökelpoinen vain, kun molemmat toimivat.', 'Water and drain connections are separate. Usable only when both work.'),
    options: T('Kansi auki tai kiinni.', 'Lid open or closed.'),
  },
  drytoilet: {
    purpose: T('Kuivakäymälä toimii ilman vettä ja viemäriä.', 'A dry toilet works without water or a drain.'),
    connection: T('Ei liitäntöjä. Toimii yksinään, eikä aiheuta ilmavuotoa.', 'No connections. Works on its own and causes no air leakage.'),
    options: T('Kansi auki tai kiinni.', 'Lid open or closed.'),
  },
  floordrain: {
    purpose: T('Lattiakaivo johtaa lattialle tulleen veden viemäriin.', 'A floor drain carries water from the floor into the drain.'),
    connection: T('Viemäriliitäntä. Vesilukko (haju- ja ilmasulku) on oma asetuksensa: ehjä, tehoton tai tuntematon.', 'Drain connection. The water seal (trap) is its own setting: intact, ineffective or unknown.'),
    auto: T('Ilmareitti syntyy vain, jos vesilukko on tehoton ja viemärireitti on yhtenäinen ulos asti. Tuntematonta ei arvata.', 'An air path exists only if the trap is ineffective and the drain route is continuous to the outside. Unknown is never guessed.'),
  },
  wvalve: {
    purpose: T('Vesiventtiili sulkee tai avaa vesijohdon.', 'The water valve closes or opens the supply pipe.'),
    connection: T('Vesiputkessa, kaksi liitäntää.', 'In the water pipe, two ports.'),
    options: T('Auki tai kiinni.', 'Open or closed.'),
  },
  svalve: {
    purpose: T('Viemäriventtiili sulkee tai avaa viemärin.', 'The sewer valve closes or opens the drain.'),
    connection: T('Viemäriputkessa, kaksi liitäntää.', 'In the drain pipe, two ports.'),
    options: T('Auki tai kiinni.', 'Open or closed.'),
  },
};

export interface Tip { title: L10n; lines: L10n[]; }
/** Tooltip content for a control. `now` is the current state label; `why` an optional reason it is inactive. */
export function tipFor(c: Control, now: L10n, why?: L10n | null): Tip {
  const spec = CONTROL_KINDS[c.kind];
  const e = EQUIPMENT[c.kind];
  const lines: L10n[] = [e?.purpose ?? spec.desc ?? c.name];
  if (e?.connection) lines.push(e.connection);
  if (e?.options) lines.push(T('Valinnat: ' + e.options.fi, 'Options: ' + e.options.en));
  if (e?.auto) lines.push(T('Automaattinen: ' + e.auto.fi, 'Automatic: ' + e.auto.en));
  if (spec.readonly) lines.push(T('Vain lukema.', 'Read-only.'));
  lines.push(T('Nyt: ' + now.fi, 'Now: ' + now.en));
  if (why) lines.push(T('Ei vaikutusta: ' + why.fi, 'No effect: ' + why.en));
  return { title: c.name, lines };
}
export const wrapText = (s: string, n: number): string[] => {
  const out: string[] = []; let cur = '';
  for (const w of s.split(/\s+/)) { if ((cur + ' ' + w).trim().length > n && cur) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) out.push(cur);
  return out;
};
