import { useEffect, useRef, useState } from 'react';
import type { Lang, Layout } from '../engine/types';
import { BUNDLED } from '../data';
import { listUser } from '../storage';
import type { UserEntry } from '../storage';
import { lt, tr } from '../i18n';

export type Tab = 'free' | 'challenge' | 'edit' | 'guide';
interface Props {
  lang: Lang; setLang: (l: Lang) => void; tab: Tab; layout: Layout | null;
  onTab: (t: Tab) => void; onOpenBundled: (id: string) => void; onOpenUser: (id: string) => void;
  onDuplicate: (id: string, bundled: boolean) => void; onDeleteUser: (id: string) => void;
  onMenu?: (open: boolean) => void; canChallenge?: boolean;
  /** Forget guide progress and show the first-visit invitation again. */
  onResetGuide?: () => void;
}

export function Header(p: Props) {
  const { lang } = p;
  const [menu, setMenu] = useState(false);
  const [about, setAbout] = useState(false);
  const [users, setUsers] = useState<UserEntry[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (menu) setUsers(listUser()); p.onMenu?.(menu); }, [menu]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!menu) return;
    const h = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(false); };
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('pointerdown', h); document.addEventListener('keydown', k);
    return () => { document.removeEventListener('pointerdown', h); document.removeEventListener('keydown', k); };
  }, [menu]);
  const seg = (t: Tab, key: 'free' | 'challenge' | 'draw' | 'guide') => (
    <button className={`seg ${p.tab === t ? 'on' : ''}`} aria-pressed={p.tab === t} onClick={() => p.onTab(t)}
      disabled={t === 'challenge' && p.canChallenge === false} title={t === 'challenge' && p.canChallenge === false ? tr(lang, 'noChallenges') : undefined}>{tr(lang, key)}</button>
  );
  return (
    <header className="top" data-ui="1">
      <div className="brand"><svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true"><rect x="3" y="3" width="26" height="26" fill="none" stroke="#F5EBD6" strokeWidth="2.4" /><rect x="8" y="8" width="16" height="16" fill="none" stroke="#F5EBD6" strokeWidth="1.2" /><circle cx="16" cy="16" r="4" fill="#D99A36" /></svg><strong>Suoja</strong></div>
      <nav className="tabs" aria-label="Pelitilat">
        {seg('free', 'free')}{seg('challenge', 'challenge')}{seg('guide', 'guide')}
        <div className="menuwrap" ref={ref}>
          <button className={`seg ${menu ? 'on' : ''}`} aria-haspopup="true" aria-expanded={menu} onClick={() => setMenu(!menu)}>{tr(lang, 'shelters')} ▾</button>
          {menu && (
            <div className="menu" role="menu">
              <div className="mh">{tr(lang, 'bundled')}</div>
              {BUNDLED.map((l) => (
                <div key={l.id} className={`mi ${p.layout?.id === l.id ? 'cur' : ''}`} role="none">
                  <button role="menuitem" className="mmain" onClick={() => { setMenu(false); p.onOpenBundled(l.id); }}>
                    <b>{lt(lang, l.name)}</b><small>{lt(lang, l.blurb)}</small>
                  </button>
                  <button className="mini" title={tr(lang, 'duplicate')} aria-label={`${tr(lang, 'duplicate')}: ${lt(lang, l.name)}`} onClick={() => { setMenu(false); p.onDuplicate(l.id, true); }}>⧉</button>
                </div>
              ))}
              <div className="mh">{tr(lang, 'mine')}</div>
              {users.length === 0 && <div className="mi empty">{tr(lang, 'empty')}</div>}
              {users.map((u) => (
                <div key={u.id} className={`mi ${p.layout?.id === u.id ? 'cur' : ''}`}>
                  <button role="menuitem" className="mmain" onClick={() => { setMenu(false); p.onOpenUser(u.id); }}><b>{u.name}</b><small>{new Date(u.savedAt).toLocaleString(lang === 'fi' ? 'fi-FI' : 'en-GB')}</small></button>
                  <button className="mini" title={tr(lang, 'duplicate')} aria-label={tr(lang, 'duplicate')} onClick={() => { setMenu(false); p.onDuplicate(u.id, false); }}>⧉</button>
                  <button className="mini" title={tr(lang, 'delete')} aria-label={`${tr(lang, 'delete')}: ${u.name}`} onClick={() => { p.onDeleteUser(u.id); setUsers(listUser()); }}>✕</button>
                </div>
              ))}
            </div>
          )}
        </div>
        {seg('edit', 'draw')}
      </nav>
      <div className="right">
        <div className="menuwrap">
          <button className="about-btn" aria-haspopup="true" aria-expanded={about} onClick={() => setAbout(!about)}>{lang === 'fi' ? 'Tietoja' : 'About'}</button>
          {about && (
            <div className="menu about" role="dialog" aria-label={lang === 'fi' ? 'Tietoja' : 'About'} onKeyDown={(e) => { if (e.key === 'Escape') setAbout(false); }}>
              <p>{lang === 'fi' ? 'Suoja on selaimessa toimiva suojasimulaattori ja karttaeditori.' : 'Suoja is a browser shelter simulator and map editor.'}</p>
              {p.onResetGuide && <button className="link" data-testid="guide-reset" onClick={() => { p.onResetGuide?.(); setAbout(false); }}>{lang === 'fi' ? 'Nollaa opastus' : 'Reset the guide'}</button>}
              <a href="https://github.com/PetukkaS/shelter-sim/blob/main/docs/equipment-sources.md" target="_blank" rel="noreferrer">{lang === 'fi' ? 'Lähteet ja mallin rajat' : 'Sources and model limits'}</a>
            </div>
          )}
        </div>
        <button className="lang" onClick={() => p.setLang(lang === 'fi' ? 'en' : 'fi')} aria-label="Language">{tr(lang, 'language')}</button>
      </div>
    </header>
  );
}
