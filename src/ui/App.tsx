import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Lang, Layout } from '../engine/types';
import { BUNDLED, DEFAULT_LAYOUT, bundledById } from '../data';
import { clearGuide, clearInvite, delUser, getLang, getUser, loadInvite, saveInvite, userLoadError, setLangStore } from '../storage';
import { apartment } from '../data/apartment';
import { guideLayoutOf } from '../engine/guide';
import { Header } from './Header';
import type { Tab } from './Header';
import { Game } from './Game';
import { Editor } from './Editor';
import { tr } from '../i18n';
import { Catalogue } from './Catalogue';

export default function App() {
  // ?catalogue shows the equipment catalogue on its own page (also used for visual checks)
  const catalogueOnly = new URLSearchParams(location.search).has('catalogue');
  const [lang, setLangState] = useState<Lang>(getLang);
  const setLang = (l: Lang) => { setLangState(l); setLangStore(l); document.documentElement.lang = l; };
  const [sel, setSel] = useState<{ kind: 'bundled' | 'user'; id: string }>({ kind: 'bundled', id: DEFAULT_LAYOUT.id });
  const [tab, setTab] = useState<Tab>('free');
  const [mode, setMode] = useState<'free' | 'challenge'>('free');
  const [menuOpen, setMenuOpen] = useState(false);
  const [playCopy, setPlayCopy] = useState<Layout | null>(null);
  const [editSeed, setEditSeed] = useState<{ layout: Layout | null; n: number }>({ layout: null, n: 0 });
  const [rev, setRev] = useState(0);
  const [storeErr, setStoreErr] = useState<string | null>(null);
  const [editorSeen, setEditorSeen] = useState(false);
  // Opastus: the tab we came from, so leaving the guide returns to the same session untouched.
  const [prevTab, setPrevTab] = useState<Tab>('free');
  const [invite, setInvite] = useState(() => loadInvite() === null && !catalogueOnly);
  const guideLayout = useMemo(() => guideLayoutOf(apartment), []);
  useEffect(() => { if (tab === 'edit') setEditorSeen(true); }, [tab]);

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  const layout: Layout = useMemo(() => {
    if (playCopy) return playCopy;
    if (sel.kind === 'user') return getUser(sel.id) ?? DEFAULT_LAYOUT; // failure is reported by the effect below, never silent
    return bundledById(sel.id) ?? BUNDLED[0];
  }, [sel, playCopy, rev]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (playCopy || sel.kind !== 'user') return;
    const err = userLoadError(sel.id);
    if (err) setStoreErr(`${lang === 'fi' ? 'Tallennettua suojaa ei voitu avata. Alkuperäinen tieto on tallessa' : 'The saved shelter could not be opened. The original data is kept'}: ${err}`);
  }, [sel, playCopy, rev, lang]);
  const canChallenge = layout.challenges.length > 0;
  // Free-only layouts never show a challenge tab, however the selection got there.
  useEffect(() => {
    if (canChallenge) return;
    if (tab === 'challenge') setTab('free');
    if (mode === 'challenge') setMode('free');
  }, [canChallenge, tab, mode]);

  const onTab = (t: Tab) => {
    if (t === 'guide') { if (tab !== 'guide') setPrevTab(tab); setInvite(false); saveInvite('started'); setTab('guide'); return; }
    if (t === 'challenge' && !canChallenge) return;
    setTab(t); if (t !== 'edit') setMode(t);
  };
  const exitGuide = () => setTab(prevTab === 'guide' ? 'free' : prevTab);
  const open = (kind: 'bundled' | 'user', id: string) => { setPlayCopy(null); setSel({ kind, id }); setTab(mode); };
  const duplicate = (id: string, bundled: boolean) => {
    const src = bundled ? bundledById(id) : getUser(id);
    if (!src) return;
    setEditSeed((e) => ({ layout: src, n: e.n + 1 })); setPlayCopy(null); setTab('edit');
  };
  const onModeChange = useCallback((m: 'free' | 'challenge') => { setMode(m); setTab((t) => (t === 'edit' ? t : m)); }, []);

  const onBackToEdit = () => { setPlayCopy(null); setTab('edit'); };
  const playDraft = (l: Layout) => { setPlayCopy(l); setMode('free'); setTab('free'); };

  if (catalogueOnly) return <div className="app"><div className="cat-page"><Catalogue lang={lang} standalone /></div></div>;
  const showInvite = invite && tab !== 'guide' && tab !== 'edit';
  return (
    <div className="app">
      <Header lang={lang} setLang={setLang} tab={tab} layout={tab === 'edit' ? null : layout} onTab={onTab} canChallenge={canChallenge}
        onOpenBundled={(id) => open('bundled', id)} onOpenUser={(id) => open('user', id)}
        onDuplicate={duplicate} onDeleteUser={(id) => { delUser(id); if (sel.kind === 'user' && sel.id === id) open('bundled', DEFAULT_LAYOUT.id); setRev((r) => r + 1); }}
        onMenu={setMenuOpen}
        onResetGuide={() => { clearGuide(); clearInvite(); setInvite(true); }} />
      {storeErr && <div className="storebar" role="alert" data-ui="1">{tr(lang, 'storageFail')} <small>{storeErr}</small> <button onClick={() => setStoreErr(null)} aria-label={tr(lang, 'close')}>✕</button></div>}
      {(tab === 'edit' || editorSeen) && (
        <div className="editor-host" style={{ display: tab === 'edit' ? 'flex' : 'none' }}>
          <Editor lang={lang} active={tab === 'edit'} seed={editSeed} onPlay={playDraft} onSaved={() => setRev((r) => r + 1)} />
        </div>
      )}
      {tab === 'guide' && <Game key="guide" layout={guideLayout} lang={lang} persist={false} paused={menuOpen} mode="free" onModeChange={() => {}} guide={{ onExit: exitGuide }} />}
      {tab !== 'edit' && tab !== 'guide' && (
        <Game key={`${layout.id}:${playCopy ? 'draft' : 'live'}:${rev}`} layout={layout} lang={lang} persist={!playCopy} paused={menuOpen}
          mode={mode} onModeChange={onModeChange} onStorageError={setStoreErr}
          banner={playCopy ? (
            <div className="banner" data-ui="1"><span>{tr(lang, 'playDraft')}: <b>{layout.name[lang]}</b></span><button onClick={onBackToEdit}>{tr(lang, 'backToEdit')}</button></div>
          ) : undefined} />
      )}
      {showInvite && (
        <div className="guideinvite" role="region" aria-label={lang === 'fi' ? 'Opastuksen kutsu' : 'Guide invitation'} data-ui="1" data-testid="guide-invite">
          <span>{lang === 'fi' ? 'Uusi täällä? Lyhyt opastus kestää 3–5 minuuttia.' : 'New here? A short guide takes 3–5 minutes.'}</span>
          <button className="primary" data-testid="guide-start" onClick={() => onTab('guide')}>{lang === 'fi' ? 'Aloita opastus' : 'Start the guide'}</button>
          <button data-testid="guide-dismiss" onClick={() => { saveInvite('dismissed'); setInvite(false); }}>{lang === 'fi' ? 'Ohita' : 'Skip'}</button>
        </div>
      )}
    </div>
  );
}
