/**
 * Equipment names for the scene (v1.4). The dictionary is bilingual and kept apart from the drawing-layer selector
 * (Kuva / Tunnukset / Piirustus). Visible names may be hidden, but the accessible name of an object never is.
 */
import { CONTROL_KINDS } from './kinds';
import type { Control, ControlKind, L10n, Lang } from './types';

export type NamesMode = 'none' | 'ids' | 'short' | 'full';
export const NAMES_MODES: NamesMode[] = ['none', 'ids', 'short', 'full'];
export const NAMES_LABEL: Record<NamesMode, L10n> = {
  none: { fi: 'Ei nimiä', en: 'No names' },
  ids: { fi: 'Tunnukset', en: 'IDs' },
  short: { fi: 'Lyhyet nimet', en: 'Short names' },
  full: { fi: 'Täydet nimet', en: 'Full names' },
};

type G = [string, string, string, string]; // short fi, short en, full fi, full en
/** Short and explanatory names of every kind that can appear in a shelter. Unclear generic names are expanded here. */
const GLOSS: Partial<Record<ControlKind, G>> = {
  pdoor: ['Paineovi', 'Pressure door', 'Paineovi (sisäänkäynnin raskas ovi)', 'Pressure door (heavy entrance door)'],
  gdoor: ['Kaasutiivis ovi', 'Gas-tight door', 'Kaasutiivis ovi (sisäänkäynnin toinen ovi)', 'Gas-tight door (second entrance door)'],
  pesc: ['Poistumisluukku', 'Escape hatch', 'Varapoistumisluukku (hätäpoistumistie)', 'Escape hatch (emergency exit)'],
  phatch: ['Suojaluukku', 'Protective hatch', 'Suojaluukku (pulttilukittu)', 'Protective hatch (bolted)'],
  hatch: ['Huoltoluukku', 'Access hatch', 'Huoltoluukku (yksinkertainen luukku)', 'Access hatch (plain hatch)'],
  door: ['Huoneovi', 'Room door', 'Huoneovi (tilojen välinen ovi)', 'Room door (between two spaces)'],
  wvalve: ['Vesiventtiili', 'Water valve', 'Vesiventtiili (sulkee vesilinjan)', 'Supply-water valve (shuts the water line)'],
  svalve: ['Viemäriventtiili', 'Sewer valve', 'Viemäriventtiili (sulkee viemärilinjan)', 'Sewer valve (shuts the sewer line)'],
  linjakaappi: ['Linjakaappi', 'Line cabinet', 'Linjakaappi (avaa linjakortin)', 'Line cabinet (opens the line card)'],
  fanunit: ['Puhallin', 'Blower', 'Suojan puhallin (tuloilma)', 'Shelter blower (supply air)'],
  vent: ['Pieni puhallin', 'Small fan', 'Pieni puhallin (yksinkertainen)', 'Small fan (simple)'],
  ivunit: ['IV-kone', 'Vent. unit', 'IV-kone (normaalikäytön ilmanvaihto)', 'Ventilation unit (normal use)'],
  filter: ['Suodatin', 'Filter', 'Suodatinyksikkö (kaasusuodatus)', 'Filter unit (gas filtration)'],
  valve: ['Sulkupelti', 'Shut-off damper', 'Sulkupelti (sulkee kanavan)', 'Shut-off damper (closes the duct)'],
  damper: ['Läppäpelti', 'Damper', 'Läppäpelti (säätää ilmavirtaa)', 'Butterfly damper (adjusts the airflow)'],
  diverter: ['Vaihtopelti', 'Diverter', 'Vaihtopelti (valitsee ilmareitin)', 'Diverter (selects the air path)'],
  intake: ['Ulkoilman otto', 'Air intake', 'Ulkoilman otto (ilma sisään)', 'Outside-air intake (air in)'],
  diffuser: ['Tuloilmapääte', 'Supply terminal', 'Tuloilmapääte (tuo ilman huoneeseen)', 'Supply terminal (delivers air to the room)'],
  exhin: ['Poistoilman otto', 'Extract inlet', 'Poistoilman otto (ilma huoneesta)', 'Extract inlet (air from the room)'],
  outlet: ['Ulospuhallus', 'Exhaust outlet', 'Poistoilman ulospuhallus (ilma ulos)', 'Exhaust outlet (air out)'],
  relief: ['Ylipainepelti', 'Relief device', 'Ylipainepelti (avautuu ylipaineesta)', 'Pressure relief device (opens on overpressure)'],
  backflow: ['Paluuläppä', 'Reverse flap', 'Paluuläppä (estää vastavirran)', 'Reverse-closure flap (blocks reverse flow)'],
  reliefclosure: ['Ylipaine+sulku', 'Relief+closure', 'Ylipaine- ja sulkupelti', 'Relief and closure device'],
  transfer: ['Siirtoilmasäleikkö', 'Transfer grille', 'Siirtoilmasäleikkö (kiinteä, huoneiden välillä)', 'Transfer grille (fixed, between rooms)'],
  transferdamper: ['Siirtoilmapelti', 'Transfer damper', 'Siirtoilmapelti (säädettävä, huoneiden välillä)', 'Transfer damper (controllable, between rooms)'],
  wallvent: ['Seinäpelti', 'Wall vent', 'Seinäpelti (ilma-aukko seinässä)', 'Wall vent damper (air opening in a wall)'],
  wmain: ['Vesiliitäntä', 'Water inlet', 'Vesiliitäntä (vesijohto sisään)', 'Water inlet (mains water in)'],
  sout: ['Viemäriliitäntä', 'Sewer outlet', 'Viemäriliitäntä (viemäri ulos)', 'Sewer outlet (sewer out)'],
  gauge: ['Mittari', 'Gauge', 'Mittari (analoginen lukema)', 'Gauge (analogue reading)'],
  panel: ['Merkkivalot', 'Indicators', 'Merkkivalopaneeli (ilmaisee tilan)', 'Indicator panel (shows status)'],
  elcab: ['Sähkökaappi', 'Electr. cabinet', 'Sähkökaappi (verkko tai vara)', 'Electrical cabinet (mains or backup)'],
  generator: ['Varavoima', 'Generator', 'Varavoimakone (aggregaatti)', 'Auxiliary generator (backup power)'],
  watertank: ['Vesisäiliö', 'Water tank', 'Vesisäiliö (käyttövesi)', 'Water container (supply water)'],
  sink: ['Pesuallas', 'Sink', 'Pesuallas (vesi ja viemäri)', 'Sink (water and sewer)'],
  wc: ['Vesi-WC', 'Water closet', 'Vesi-WC (viemäriliitäntä)', 'Water closet (sewer connection)'],
  drytoilet: ['Kuivakäymälä', 'Dry toilet', 'Kuivakäymälä (ei vesiliitäntää)', 'Dry toilet (no water connection)'],
  floordrain: ['Lattiakaivo', 'Floor drain', 'Lattiakaivo (vesilukollinen)', 'Floor drain (water-seal trap)'],
};

/** Kinds whose plain name is unclear on its own, so the full name carries a short explanation. */
const NEEDS_GLOSS = new Set<ControlKind>(['door', 'hatch', 'vent', 'gauge', 'panel', 'valve', 'damper', 'diverter', 'wallvent', 'relief', 'backflow', 'reliefclosure', 'intake', 'outlet', 'exhin', 'diffuser', 'wmain', 'sout', 'elcab']);
const kindNames = (k: ControlKind): string[] => { const n = CONTROL_KINDS[k].name; return [n.fi, n.en, 'Ovi', 'Door', 'Luukku', 'Hatch', 'Mittari', 'Gauge']; };
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** An instance name that only repeats the kind ("Ovi 1", "Mittari") says too little on its own. */
export function isGenericName(c: Control): boolean {
  const names = kindNames(c.kind);
  return [c.name.fi, c.name.en].some((n) => names.some((k) => new RegExp(`^${escapeRe(k)}(\\s+\\d+)?$`, 'i').test(n.trim())));
}
const numberOf = (c: Control): string => (/(\d+)\s*$/.exec(c.name.fi) ?? /(\d+)\s*$/.exec(c.name.en))?.[1] ?? '';

/** Short and full name of one object in a language. */
export function nameParts(c: Control, lang: Lang): { short: string; full: string } {
  const g = GLOSS[c.kind];
  const i = lang === 'fi' ? 0 : 1;
  const n = numberOf(c);
  const kindShort = g ? g[i] : CONTROL_KINDS[c.kind].name[lang];
  const kindFull = g ? g[2 + i] : CONTROL_KINDS[c.kind].name[lang];
  const own = c.name[lang] || c.name.fi;
  const generic = isGenericName(c);
  // Only kinds whose plain name says little get the explanatory parenthesis.
  const gloss = NEEDS_GLOSS.has(c.kind) ? kindFull : kindFull.replace(/\s*\(.*\)\s*$/, '');
  return {
    short: generic ? kindShort + (n ? ` ${n}` : '') : own.length <= 18 ? own : kindShort,
    full: generic ? gloss + (n ? ` ${n}` : '') : own,
  };
}

/** Visible label text for a mode, or null when nothing is drawn. */
export function labelFor(c: Control, mode: NamesMode, lang: Lang): string | null {
  if (mode === 'none') return null;
  if (mode === 'ids') return c.id;
  const p = nameParts(c, lang);
  return `${c.id} · ${mode === 'short' ? p.short : p.full}`;
}

/** The accessible name is always the full one, whatever is drawn. */
export const accessibleName = (c: Control, lang: Lang): string => `${c.id} ${nameParts(c, lang).full}`;
export const glossOf = (k: ControlKind): { short: L10n; full: L10n } | null => { const g = GLOSS[k]; return g ? { short: { fi: g[0], en: g[1] }, full: { fi: g[2], en: g[3] } } : null; };
