/** What a wall-mounted object joins, in words. Pure, used by the game and the editor. */
import { connOf, isDoorLike, isWallDevKind } from '../engine/kinds';
import { passOf } from '../engine/wallconn';
import { deviceVolumes } from '../engine/zones';
import type { DeviceVolumes } from '../engine/zones';
import type { Control, L10n, Layout } from '../engine/types';

export const joinsSpaces = (c: Control): boolean => !!c.anchor && (isDoorLike(c) || (isWallDevKind(c.kind) && connOf(c) === 'wall'));

export interface Connection {
  volumes: DeviceVolumes;
  /** "A → B", in the direction air may pass. "?" for a side that is unknown. */
  path: L10n;
  status: L10n;
  /** How to correct the placement. Null when it connects two different places. */
  fix: L10n | null;
  ok: boolean;
}

const STATUS: Record<DeviceVolumes['connects'], L10n> = {
  internal: { fi: 'Sisäinen yhteys', en: 'Internal connection' },
  exterior: { fi: 'Yhteys ulkoilmaan', en: 'Exterior connection' },
  'same-space': { fi: 'Sama ilmatila molemmin puolin', en: 'Same atmospheric volume on both sides' },
  ambiguous: { fi: 'Epäselvä sijoitus', en: 'Ambiguous placement' },
  'no-wall': { fi: 'Seinä puuttuu', en: 'Missing wall' },
};
export const FIX: Partial<Record<DeviceVolumes['connects'], L10n>> = {
  'same-space': {
    fi: 'Laite ei yhdistä mitään. Siirrä se kahden tilan väliselle seinälle, tai jaa huone Väliseinä-työkalulla. Piirretyn seinän on yllettävä seinästä seinään. Yhdistetyt huoneet voi erottaa valitsemalla niiden yhteisen rajan.',
    en: 'The device connects nothing. Move it to a wall between two spaces, or divide the room with the Partition tool. A drawn wall must reach from wall to wall. Merged rooms can be split by selecting their shared boundary.',
  },
  ambiguous: {
    fi: 'Seinän puolia ei voi päätellä. Siirrä laite kauemmas seinien risteyksestä tai korjaa päällekkäiset huoneet. Voit myös valita puolet käsin kohdassa Seinäliitäntä.',
    en: 'The two sides cannot be told apart. Move the device away from where walls meet, or fix overlapping rooms. You can also choose the sides by hand under Wall connection.',
  },
  'no-wall': { fi: 'Raahaa laite seinälle.', en: 'Drag the device onto a wall.' },
};

export function connectionOf(l: Layout, c: Control): Connection {
  const volumes = deviceVolumes(l, c);
  const pass = isDoorLike(c) ? 'both' : passOf(l, { ...c, conn: 'wall' });
  const [a, b] = pass === 'b2f' ? [volumes.back, volumes.front] : [volumes.front, volumes.back];
  const arrow = pass === 'both' ? '⇄' : '→';
  const nm = (s: DeviceVolumes['front'], lang: 'fi' | 'en') => s?.name[lang] ?? '?';
  const ok = volumes.connects === 'internal' || volumes.connects === 'exterior';
  return { volumes, path: { fi: `${nm(a, 'fi')} ${arrow} ${nm(b, 'fi')}`, en: `${nm(a, 'en')} ${arrow} ${nm(b, 'en')}` }, status: STATUS[volumes.connects], fix: FIX[volumes.connects] ?? null, ok };
}
