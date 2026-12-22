import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { auth, profiles as profilesApi, library, notifications as notifApi, prefs as prefsApi, catalog } from '../services/api.js';
import { ratingAllowed } from '../data/catalog.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState(null);
  const [profileList, setProfileList] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [myList, setMyList] = useState([]);
  const [progress, setProgress] = useState({});
  const [notes, setNotes] = useState([]);
  const [allContent, setAllContent] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [prefs, setPrefsState] = useState(prefsApi.get());
  const [help, setHelp] = useState(null); // { context } abre o painel de ajuda contextual

  const profile = profileList.find((p) => p.id === activeId) || null;

  useEffect(() => {
    (async () => {
      setAllContent(await catalog.list());
      const u = await auth.current();
      if (u) {
        setUser(u);
        const list = await profilesApi.list(u.id);
        setProfileList(list);
        const a = profilesApi.getActive();
        if (list.some((p) => p.id === a)) setActiveId(a);
      }
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!profile) { setMyList([]); setProgress({}); setNotes([]); return; }
    (async () => {
      setMyList(await library.myList(profile.id));
      setProgress(await library.progress(profile.id));
      setNotes(await notifApi.list(profile.id));
    })();
  }, [profile?.id]);

  useEffect(() => { document.documentElement.classList.toggle('reduce-motion', !!prefs.reduceMotion); }, [prefs.reduceMotion]);

  const toast = useCallback((msg, kind = 'info') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2800);
  }, []);

  const notify = useCallback(async (n) => { if (profile) setNotes(await notifApi.push(profile.id, n)); }, [profile?.id]);

  const value = useMemo(() => {
    // Conteúdo visível para o perfil ativo (controle de classificação).
    const content = allContent.filter((c) => ratingAllowed(c.rating, profile?.maxRating));
    return {
      ready, user, profile, profiles: profileList, content, allContent, myList, progress, notes, toasts, prefs, help,
      toast, notify, setHelp,
      async login(data) { const u = await auth.login(data); setUser(u); setProfileList(await profilesApi.list(u.id)); setActiveId(null); return u; },
      async register(data) {
        const u = await auth.register(data); setUser(u);
        const list = await profilesApi.save(u.id, { name: u.name.split(' ')[0], color: '#e50914', kids: false });
        setProfileList(list); return u;
      },
      async logout() { await auth.logout(); setUser(null); setProfileList([]); setActiveId(null); },
      async updateAccount(data) { const u = await auth.updateAccount(user.id, data); setUser(u); return u; },
      selectProfile(id) { profilesApi.setActive(id); setActiveId(id); },
      async saveProfile(p) { const l = await profilesApi.save(user.id, p); setProfileList(l); return l; },
      async removeProfile(id) {
        const l = await profilesApi.remove(user.id, id); setProfileList(l);
        if (id === activeId) { profilesApi.setActive(null); setActiveId(null); }
      },
      inList: (id) => myList.some((i) => i.id === id),
      async toggleList(item) {
        const { list, added } = await library.toggleList(profile.id, item.id);
        setMyList(list);
        toast(added ? `"${item.title}" adicionado à Minha Lista` : `"${item.title}" removido da Minha Lista`, added ? 'success' : 'info');
        if (added) setNotes(await notifApi.push(profile.id, { title: 'Adicionado à Minha Lista', body: item.title, kind: 'list' }));
      },
      async saveProgress(id, pos, dur) { if (profile) setProgress(await library.saveProgress(profile.id, id, pos, dur)); },
      async hideContinue(id) { setProgress(await library.hideFromContinue(profile.id, id)); toast('Removido de Continuar assistindo'); },
      async clearHistory() { setProgress(await library.clearHistory(profile.id)); toast('Histórico apagado'); },
      async markAllRead() { setNotes(await notifApi.markAllRead(profile.id)); },
      async removeNote(id) { setNotes(await notifApi.remove(profile.id, id)); },
      setPrefs(p) { const n = { ...prefs, ...p }; prefsApi.set(n); setPrefsState(n); },
    };
  }, [ready, user, profile, profileList, allContent, myList, progress, notes, toasts, prefs, help, activeId, toast, notify]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
