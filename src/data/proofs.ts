// Known winning input sequences. Used ONLY by automated tests; the UI never reads this.
import type { Action } from '../engine/types';

const S = (c: string, s: string): Action => ({ t: 'set', c, s });
const sets = (o: Record<string, string>): Action[] => Object.entries(o).map(([c, s]) => S(c, s));

export const PROOFS: Record<string, Record<string, Action[]>> = {
  kerrostalo: {
    a: [...sets({ LU1: 'closed', KU1: 'closed', IK1: 'low', PE1: 'open', VA1: 'open', SK1: 'mains', PV1: 'on', PV2: 'on' }), { t: 'request', m: 'a' }, { t: 'activate' }],
    b: [...sets({ SK1: 'backup', VG1: 'run', IK1: 'high', SU1: 'inline', VS1: 'open', PV2: 'off', KA1: 'open' }), { t: 'request', m: 'b' }, { t: 'activate' }],
    c: [...sets({ KU1: 'open', LU1: 'open', VG1: 'off', SK1: 'off', IK1: 'off', SU1: 'idle', VA1: 'closed', PE1: 'closed', VS1: 'closed', PV1: 'off', KA1: 'closed' }), { t: 'request', m: 'c' }, { t: 'activate' }],
  },
  koulu: {
    yo: [...sets({ LA: 'off', LB: 'off', LR: 'off', LU: 'off', TA: 'stacked', TB: 'stacked', TR: 'stacked', OA: 'closed', OB: 'closed', OR: 'closed', IA: 'off', IR: 'off', JA: 'extended', KV: 'closed', KS: 'night' }), S('VS', 'break'), S('VS', 'rest'), { t: 'request', m: 'yo' }, { t: 'wait', ms: 4000 }, { t: 'activate' }],
    ilta: [...sets({ LR: 'on', LU: 'on', TR: 'set', OR: 'open', IA: 'on', JA: 'retracted', KS: 'evening', VS: 'break' }), { t: 'request', m: 'ilta' }, { t: 'wait', ms: 2400 }, { t: 'activate' }],
    paiva: [...sets({ LA: 'on', LB: 'on', LR: 'on', LU: 'on', TA: 'set', TB: 'set', TR: 'set', OA: 'open', OB: 'open', OR: 'open', IA: 'on', IR: 'on', KS: 'day', VS: 'work', KV: 'closed' }), { t: 'request', m: 'paiva' }, { t: 'activate' }],
  },
  halli: {
    yo: [...sets({ HV1: 'off', HV2: 'off', HV3: 'off', HV4: 'off', LA1: 'stacked', LA2: 'stacked', LA3: 'stacked', LA4: 'stacked', OV1: 'closed', OV2: 'closed', PU1: 'off', PU2: 'off', PU3: 'on', KY1: 'night', KY2: 'night', VA1: 'rest', VS1: 'extended', SL1: 'closed', LU1: 'closed' }), S('VA2', 'break'), S('VA2', 'rest'), { t: 'request', m: 'yo' }, { t: 'wait', ms: 4000 }, { t: 'activate' }],
    ilta: [...sets({ HV1: 'on', HV3: 'on', LA1: 'set', LA2: 'set', OV1: 'open', PU1: 'on', PU3: 'off', KY1: 'evening', KY2: 'evening', VA1: 'break', VS1: 'retracted', KA1: 'open' }), { t: 'request', m: 'ilta' }, { t: 'activate' }],
    paiva: [...sets({ HV2: 'on', HV4: 'on', LA3: 'set', LA4: 'set', OV2: 'open', OV3: 'closed', PU2: 'on', PU3: 'off', KY1: 'day', KY2: 'day', VA1: 'work', VA2: 'work', LU1: 'closed', SL2: 'open' }), { t: 'request', m: 'paiva' }, { t: 'activate' }],
  },
};
