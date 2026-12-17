import type { Lang } from '../engine/types';
import type { Reason } from '../engine/network';

const TEXT: Record<Reason, [string, string]> = {
  ok: ['Toimii.', 'Working.'],
  unpowered: ['Ei sähköä: laite ei käy, vaikka kytkin on päällä.', 'No power: the unit does not run even though the switch is on.'],
  off: ['Kytkin on pois päältä.', 'The switch is off.'],
  'no-source': ['Ei yhteyttä ilman lähteeseen: piirretty verkko ei yhdistä laitetta ulkoilmaan tai poistoon.', 'No connection to a source: the drawn network does not join this unit to outside air or extract.'],
  'no-sink': ['Ei yhteyttä päätelaitteeseen: kanava ei johda tilaan tai ulos.', 'No connection to a terminal: the duct does not lead into the room or outside.'],
  blocked: ['Reitti on suljettu: pelti, venttiili tai suodattimen ohitus katkaisee yhteyden.', 'The route is closed: a damper, valve or filter bypass cuts the connection.'],
  disconnected: ['Ei piirrettyä yhteyttä: laite käy, mutta sen vaikutus ei kulje minnekään.', 'No drawn connection: the unit runs but its effect goes nowhere.'],
  closed: ['Suljettu: tämä reitti on kiinni.', 'Closed: this route is shut.'],
  'filter-off': ['Suodatinhaara ei ole käytössä.', 'The filter branch is not in use.'],
};
export const reasonText = (r: Reason, lang: Lang): string => TEXT[r][lang === 'fi' ? 0 : 1];
