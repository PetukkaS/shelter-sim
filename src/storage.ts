import { parseLayout } from './engine/io';
import type { Layout, Run } from './engine/types';

const NS = 'shelter-sim:v1:';

function get(k: string): string | null { try { return localStorage.getItem(NS + k); } catch { return null; } }
function set(k: string, v: string): boolean { try { localStorage.setItem(NS + k, v); return true; } catch { return false; } }
function del(k: string) { try { localStorage.removeItem(NS + k); } catch { /* ignore */ } }

export interface SaveBlob {
  mode: 'free' | 'challenge';
  free: Run; ch: Run | null; order: string[]; idx: number; refCol: string | null;
}

export function loadSave(layout: Layout): SaveBlob | null {
  const t = get('save:' + layout.id);
  if (!t) return null;
  try {
    const b = JSON.parse(t) as SaveBlob;
    const fix = (r0: Run | null): Run | null => {
      if (!r0 || typeof r0 !== 'object' || typeof r0.states !== 'object') return null;
      let r: Run = r0;
      const states: Record<string, string> = {};
      for (const c of layout.controls) { const s = r.states[c.id]; states[c.id] = c.states.some((x) => x.id === s) ? s : c.initial; }
      if (r.challengeId && !layout.challenges.some((c) => c.id === r.challengeId)) return null;
      if (r.activeMode && !layout.modes.some((m) => m.id === r.activeMode)) r = { ...r, activeMode: null };
      return { ...r, states, requestedMode: r.requestedMode && layout.modes.some((m) => m.id === r.requestedMode) ? r.requestedMode : null };
    };
    const free = fix(b.free);
    if (!free) return null;
    return { mode: b.mode === 'challenge' ? 'challenge' : 'free', free, ch: fix(b.ch), order: (b.order ?? []).filter((id) => layout.challenges.some((c) => c.id === id)), idx: Math.max(0, b.idx | 0), refCol: b.refCol && layout.modes.some((m) => m.id === b.refCol) ? b.refCol : null };
  } catch { return null; }
}
export const writeSave = (layoutId: string, b: SaveBlob) => set('save:' + layoutId, JSON.stringify(b));
export const clearSave = (layoutId: string) => del('save:' + layoutId);

export interface UserEntry { id: string; name: string; savedAt: number }
function index(): UserEntry[] { try { return JSON.parse(get('user-index') ?? '[]') as UserEntry[]; } catch { return []; } }
export const listUser = (): UserEntry[] => index().filter((e) => e && typeof e.id === 'string');
export function getUser(id: string): Layout | null {
  const t = get('user:' + id);
  if (!t) return null;
  try { return parseLayout(JSON.parse(t)); } catch { return null; }
}
export function putUser(layout: Layout): boolean {
  const ok = set('user:' + layout.id, JSON.stringify(layout));
  if (!ok) return false;
  const idx = index().filter((e) => e.id !== layout.id);
  idx.unshift({ id: layout.id, name: layout.name.fi, savedAt: Date.now() });
  return set('user-index', JSON.stringify(idx));
}
export function delUser(id: string) {
  del('user:' + id); del('save:' + id);
  set('user-index', JSON.stringify(index().filter((e) => e.id !== id)));
}

export function loadDraft(): Layout | null {
  const t = get('draft');
  if (!t) return null;
  try { return parseLayout(JSON.parse(t)); } catch { return null; }
}
export const saveDraft = (l: Layout) => set('draft', JSON.stringify(l));
export const clearDraft = () => del('draft');

export const getLang = (): 'fi' | 'en' => (get('lang') === 'en' ? 'en' : 'fi');
export const setLangStore = (l: 'fi' | 'en') => set('lang', l);
