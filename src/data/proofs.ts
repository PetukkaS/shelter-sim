// Known winning input sequences. Used ONLY by automated tests; the UI never reads this.
import type { Action } from '../engine/types';

const S = (c: string, s: string): Action => ({ t: 'set', c, s });
const sets = (o: Record<string, string>): Action[] => Object.entries(o).map(([c, s]) => S(c, s));

export const PROOFS: Record<string, Record<string, Action[]>> = {
  kerrostalo: {
    sulku: [...sets({ IK1: 'off', PE1: 'closed', PE2: 'closed', VA1: 'closed', VV1: 'closed', VJ1: 'closed' }), { t: 'request', m: 'sulku' }, { t: 'activate' }],
    suodatus: [...sets({ IK1: 'high', PE1: 'open', PE2: 'half', SU1: 'inline', VA1: 'open' }), { t: 'request', m: 'suodatus' }, { t: 'activate' }],
    sahkokatko: [...sets({ SK1: 'backup', VG1: 'run', SU1: 'inline', PE2: 'half', VV1: 'closed', VJ1: 'closed' }), { t: 'wait', ms: 11000 }, { t: 'request', m: 'suodatus' }, { t: 'activate' }],
    valmius: [...sets({ IK1: 'low', PE2: 'open', SU1: 'idle', VV1: 'open', VJ1: 'open' }), { t: 'request', m: 'valmius' }, { t: 'activate' }],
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
