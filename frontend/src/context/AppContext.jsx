import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { auth, profiles as profilesApi, library, admin as adminApi, catalog as catalogApi, notifications as notifApi, prefs as prefsApi } from '../services/api.js';
import { setRequestProfile } from '../services/http.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const byId = (rows) => Object.fromEntries(rows.map((r) => [r.id, r]));

export function AppProvider({ children }) {
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState(null);
  const [user, setUser] = useState(null);
  const [profileList, setProfileList] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [myList, setMyList] = useState([]);       // [{ id, addedAt, item }]
  const [progress, setProgress] = useState({});   // { [id]: { position, duration, pct, ..., item } }
  const [notes, setNotes] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [prefs, setPrefsState] = useState(prefsApi.get());
  const [help, setHelp] = useState(null); // { context } abre o painel de ajuda contextual
  const [catalogVersion, setCatalogVersion] = useState(0); // muda quando o catálogo muda; as telas recarregam sem F5
  const [imports, setImports] = useState({}); // processamentos acompanhados: { [runId]: run }

  const profile = profileList.find((p) => p.id === activeId) || null;
  // Definido durante a renderização para que as telas filhas já busquem com o perfil certo.
  setRequestProfile(profile?.id ?? null);
  const pid = profile?.id;
  const session = useRef(null);
  session.current = user?.id ?? null;

  const toast = useCallback((msg, kind = 'info') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 5000 : 2800);
  }, []);
  // Ações disparadas por botões: a falha vira aviso na tela, nunca um erro silencioso.
  const attempt = useCallback(async (fn) => {
    try { return await fn(); } catch (e) { if (e.status !== 401) toast(e.userMessage || 'Não foi possível concluir. Tente novamente.', 'error'); return undefined; }
  }, [toast]);

  const signOut = useCallback(() => { setUser(null); setProfileList([]); setActiveId(null); setImports({}); }, []);

  const boot = useCallback(async () => {
    setBootError(null);
    try {
      const u = await auth.current();
      if (u) {
        const list = await profilesApi.list();
        const a = profilesApi.getActive();
        setUser(u); setProfileList(list);
        if (list.some((p) => p.id === a)) setActiveId(a);
      }
      setReady(true);
    } catch (e) { setBootError(e.userMessage || 'Não foi possível iniciar o aplicativo.'); }
  }, []);
  useEffect(() => { boot(); }, [boot]);

  useEffect(() => {
    const f = () => { if (session.current) { signOut(); toast('Sua sessão expirou. Entre novamente.', 'error'); } };
    window.addEventListener('telaplay:sessao-expirada', f);
    return () => window.removeEventListener('telaplay:sessao-expirada', f);
  }, [signOut, toast]);

  // Dados do perfil. Recarregam também quando o catálogo muda (itens podem ter saído ou voltado).
  useEffect(() => { setMyList([]); setProgress({}); setNotes([]); }, [pid]);
  useEffect(() => {
    if (!pid) return undefined;
    let alive = true;
    attempt(async () => {
      const [l, p, n] = await Promise.all([library.myList(pid), library.progress(pid), notifApi.list(pid)]);
      if (alive) { setMyList(l); setProgress(byId(p)); setNotes(n); }
    });
    return () => { alive = false; };
  }, [pid, profile?.maxRating, catalogVersion, attempt]);

  useEffect(() => { document.documentElement.classList.toggle('reduce-motion', !!prefs.reduceMotion); }, [prefs.reduceMotion]);

  const refreshCatalog = useCallback(() => setCatalogVersion((v) => v + 1), []);

  // O catálogo é atualizado no servidor: a tela percebe e recarrega sozinha, a cada 2 minutos ou ao voltar para a aba.
  useEffect(() => {
    if (!pid) return undefined;
    let known = null, alive = true;
    const check = async () => {
      if (document.hidden) return;
      try {
        const { version } = await catalogApi.version();
        if (!alive) return;
        if (known && known !== version) refreshCatalog();
        known = version;
      } catch { /* tenta de novo na próxima vez */ }
    };
    check();
    const t = setInterval(check, 120000);
    document.addEventListener('visibilitychange', check);
    return () => { alive = false; clearInterval(t); document.removeEventListener('visibilitychange', check); };
  }, [pid, refreshCatalog]);

  // (Administrador) Acompanha um processamento até o fim, mesmo que o usuário troque de tela.
  const watching = useRef(new Set());
  const watchImport = useCallback(async (run) => {
    if (watching.current.has(run.id)) return;
    watching.current.add(run.id);
    // Só o processamento mais recente de cada lista fica na tela.
    setImports((m) => ({ ...Object.fromEntries(Object.entries(m).filter(([, r]) => r.listId !== run.listId)), [run.id]: run }));
    const owner = session.current;
    let wait = 500;
    while (owner && session.current === owner) {
      await new Promise((r) => setTimeout(r, wait));
      wait = Math.min(3000, wait * 1.3);
      try {
        const r = await adminApi.run(run.id);
        if (session.current !== owner) break;
        setImports((m) => (m[run.id] ? { ...m, [run.id]: r } : m));
        if (r.status === 'success' || r.status === 'error') {
          if (r.status === 'success') toast(r.unchanged ? `"${r.listName}": sem alterações na fonte` : `"${r.listName}" processada: ${r.stored.toLocaleString('pt-BR')} ${r.stored === 1 ? 'item' : 'itens'}`, 'success');
          else toast(`"${r.listName}": ${r.error.message}`, 'error');
          refreshCatalog();
          break;
        }
      } catch (e) {
        if (e.status === 401 || e.status === 404) { setImports(({ [run.id]: _, ...m }) => m); break; }
        wait = 3000; // servidor fora do ar: continua tentando, com calma
      }
    }
    watching.current.delete(run.id);
  }, [refreshCatalog, toast]);
  const dismissImport = useCallback((id) => setImports(({ [id]: _, ...m }) => m), []);
  const forgetList = useCallback((listId) => setImports((m) => Object.fromEntries(Object.entries(m).filter(([, r]) => r.listId !== listId))), []);

  // Referência estável: o player depende dela em efeitos, e recriá-la a cada progresso salvo geraria um ciclo de gravações.
  const saveProgress = useCallback(async (item, position, duration) => {
    if (!pid) return;
    const pct = position / duration;
    setProgress((m) => ({ ...m, [item.id]: { id: item.id, item, position, duration, pct, finished: pct >= 0.95, hidden: false, updatedAt: Date.now() } }));
    try { await library.saveProgress(pid, item.id, position, duration); } catch { /* tenta de novo no próximo ciclo de 5 s */ }
  }, [pid]);

  const value = useMemo(() => ({
    ready, bootError, retryBoot: boot, user, profile, profiles: profileList, myList, progress, notes, toasts, prefs, help, imports, catalogVersion,
    toast, attempt, setHelp, refreshCatalog, watchImport, dismissImport, forgetList, saveProgress,
    async login(data) { const u = await auth.login(data); const l = await profilesApi.list(); setProfileList(l); setActiveId(null); setUser(u); return u; },
    async register(data) { const u = await auth.register(data); const l = await profilesApi.list(); setProfileList(l); setActiveId(null); setUser(u); return u; },
    async logout() { const done = await attempt(async () => { await auth.logout(); return true; }); if (done) signOut(); return !!done; },
    async updateAccount(data) { const u = await auth.updateAccount(data); setUser(u); return u; },
    selectProfile(id) { profilesApi.setActive(id); setActiveId(id); },
    async saveProfile(p) { await profilesApi.save(p); const l = await profilesApi.list(); setProfileList(l); return l; },
    async removeProfile(id) {
      await profilesApi.remove(id); setProfileList(await profilesApi.list());
      if (id === activeId) { profilesApi.setActive(null); setActiveId(null); }
    },
    inList: (id) => myList.some((i) => i.id === id),
    toggleList: (item) => attempt(async () => {
      const added = !myList.some((i) => i.id === item.id);
      setMyList(await (added ? library.addToList : library.removeFromList)(pid, item.id));
      toast(added ? `"${item.title}" adicionado à Minha Lista` : `"${item.title}" removido da Minha Lista`, added ? 'success' : 'info');
      if (added) setNotes(await notifApi.list(pid));
    }),
    hideContinue: (id) => attempt(async () => { setProgress(byId(await library.hideFromContinue(pid, id))); toast('Removido de Continuar assistindo'); }),
    clearHistory: () => attempt(async () => { await library.clearHistory(pid); setProgress({}); toast('Histórico apagado'); }),
    markAllRead: () => attempt(async () => setNotes(await notifApi.markAllRead(pid))),
    removeNote: (id) => attempt(async () => setNotes(await notifApi.remove(pid, id))),
    setPrefs(p) { const n = { ...prefs, ...p }; prefsApi.set(n); setPrefsState(n); },
  }), [ready, bootError, boot, user, profile, profileList, myList, progress, notes, toasts, prefs, help, imports, catalogVersion, activeId, pid, toast, attempt, signOut, refreshCatalog, watchImport, dismissImport, forgetList, saveProgress]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
