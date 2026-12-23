// Camada de serviços do TelaPlay+: cada função corresponde a uma operação do backend (ver backend/docs/API.md).
// Só as preferências do aparelho (menu recolhido, reduzir movimento, perfil em uso) continuam no navegador.
import { api, data } from './http.js';

const NS = 'telaplay:';
const read = (k, fallback) => {
  try { const v = localStorage.getItem(NS + k); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
};
const write = (k, v) => { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch { /* armazenamento cheio/bloqueado */ } };
const id = encodeURIComponent;

/* ---------------- Catálogo ---------------- */
export const catalog = {
  home: (signal) => data('/catalog/home', { signal }),
  search: (query, signal) => api('/search', { query, signal }), // { data, meta }
  suggestions: (q, signal) => data('/search/suggestions', { query: { q }, signal }),
  get: (cid, signal) => data(`/catalog/${id(cid)}`, { signal }),
  player: (cid, signal) => data(`/player/${id(cid)}`, { signal }), // { src, stream, container, live }
  seasons: (cid, signal) => data(`/catalog/series/${id(cid)}/seasons`, { signal }), // [{ season, episodes }]
  episodes: (cid, query, signal) => api(`/catalog/series/${id(cid)}/episodes`, { query, signal }),
  similar: (cid, signal) => data(`/catalog/${id(cid)}/similar`, { signal }),
  next: (cid, signal) => data(`/catalog/${id(cid)}/next`, { signal }),
  categories: (type, signal) => data('/catalog/categories', { query: { type }, signal }),
  version: () => data('/catalog/version'),
  category: (cid, signal) => data(`/catalog/categories/${id(cid)}`, { signal }),
};

/* ---------------- Administração ---------------- */
// A fonte do catálogo e os clientes. O servidor recusa qualquer uma destas chamadas se a conta não for de administrador.
export const admin = {
  overview: (signal) => data('/admin/overview', { signal }),
  saveSource: (body) => data('/admin/source', { method: 'PUT', body }), // { url, name, refreshIntervalHours }
  checkSource: (url) => data('/admin/source/check', { method: 'POST', body: { url } }),
  syncSource: () => data('/admin/source/sync', { method: 'POST' }),
  sources: (signal) => data('/admin/sources', { signal }),
  source: (sid, signal) => data(`/admin/sources/${id(sid)}`, { signal }),
  sourceContents: (sid, query, signal) => api(`/admin/sources/${id(sid)}/contents`, { query, signal }),
  sourceImports: (sid, signal) => data(`/admin/sources/${id(sid)}/imports`, { query: { limit: 10 }, signal }),
  useSource: (sid, active) => data(`/admin/sources/${id(sid)}`, { method: 'PATCH', body: { active } }),
  removeSource: (sid) => data(`/admin/sources/${id(sid)}`, { method: 'DELETE' }),
  imports: (query, signal) => api('/admin/imports', { query, signal }),
  run: (rid) => data(`/admin/imports/${id(rid)}`),
  settings: (signal) => data('/admin/settings', { signal }),
  updateSettings: (body) => data('/admin/settings', { method: 'PATCH', body }),
  users: (query, signal) => api('/admin/users', { query, signal }),
  createUser: (body) => data('/admin/users', { method: 'POST', body }),
  updateUser: (uid, body) => data(`/admin/users/${id(uid)}`, { method: 'PATCH', body }),
  removeUser: (uid) => data(`/admin/users/${id(uid)}`, { method: 'DELETE' }),
};

/* ---------------- Conta e sessões ---------------- */
export const auth = {
  options: (signal) => data('/auth/options', { signal }), // { registration }
  register: ({ name, username, email, password }) => data('/auth/register', { method: 'POST', body: { name, username, email, password } }),
  login: ({ login, password }) => data('/auth/login', { method: 'POST', body: { login, password } }),
  async current() { try { return await data('/me'); } catch (e) { if (e.status === 401) return null; throw e; } },
  async logout() { try { await data('/auth/logout', { method: 'POST' }); } catch (e) { if (e.status !== 401) throw e; } write('activeProfile', null); },
  sessions: () => data('/me/sessions'),
  endOtherSessions: () => data('/me/sessions', { method: 'DELETE' }),
  updateAccount: (body) => data('/me', { method: 'PATCH', body }),
  changePassword: (current, next) => data('/me/password', { method: 'PUT', body: { current, next } }),
};

/* ---------------- Perfis ---------------- */
export const AVATAR_COLORS = ['#e50914', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#14b8a6', '#f97316'];
export const profiles = {
  list: () => data('/profiles'),
  save({ id: pid, name, color, kids, maxRating, autoplay }) {
    const body = { name, color, kids, maxRating, autoplay };
    return pid ? data(`/profiles/${id(pid)}`, { method: 'PATCH', body }) : data('/profiles', { method: 'POST', body });
  },
  remove: (pid) => data(`/profiles/${id(pid)}`, { method: 'DELETE' }),
  getActive() { return read('activeProfile', null); },
  setActive(pid) { write('activeProfile', pid); },
};

/* ---------------- Biblioteca por perfil ---------------- */
export const library = {
  myList: (pid) => data(`/profiles/${id(pid)}/my-list`),
  addToList: (pid, cid) => data(`/profiles/${id(pid)}/my-list/${id(cid)}`, { method: 'PUT' }),
  removeFromList: (pid, cid) => data(`/profiles/${id(pid)}/my-list/${id(cid)}`, { method: 'DELETE' }),
  progress: (pid) => data(`/profiles/${id(pid)}/progress`),
  // keepalive: o último progresso é salvo mesmo se a página estiver fechando.
  saveProgress: (pid, cid, position, duration) => data(`/profiles/${id(pid)}/progress/${id(cid)}`, { method: 'PUT', body: { position, duration }, keepalive: true }),
  hideFromContinue: (pid, cid) => data(`/profiles/${id(pid)}/progress/${id(cid)}/hide`, { method: 'POST' }),
  clearHistory: (pid) => data(`/profiles/${id(pid)}/progress`, { method: 'DELETE' }),
  searchHistory: (pid) => data(`/profiles/${id(pid)}/searches`),
  addSearch: (pid, term) => data(`/profiles/${id(pid)}/searches`, { method: 'POST', body: { term } }),
  clearSearch: (pid) => data(`/profiles/${id(pid)}/searches`, { method: 'DELETE' }),
};

/* ---------------- Notificações ---------------- */
export const notifications = {
  list: (pid) => data(`/profiles/${id(pid)}/notifications`),
  markAllRead: (pid) => data(`/profiles/${id(pid)}/notifications/read`, { method: 'POST' }),
  remove: (pid, nid) => data(`/profiles/${id(pid)}/notifications/${id(nid)}`, { method: 'DELETE' }),
};

/* ---------------- Preferências do dispositivo ---------------- */
export const prefs = {
  get() { return read('prefs', { reduceMotion: false, sidebarCollapsed: false }); },
  set(p) { write('prefs', p); },
};

/* ---------------- Suporte ---------------- */
// Canal de contato: defina VITE_SUPPORT_EMAIL no .env. Sem ele, o formulário avisa que o canal não está configurado.
export const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL || '';
export const support = {
  buildMailto({ protocol, category, subject, description, user, context }) {
    const body = `Protocolo: ${protocol}\nCategoria: ${category}\nConta: ${user?.email || '-'}\nTela: ${context}\n\n${description}`;
    return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`[${protocol}] ${subject}`)}&body=${encodeURIComponent(body)}`;
  },
  create: (pid, req) => data(`/profiles/${id(pid)}/support-requests`, { method: 'POST', body: req }), // devolve o protocolo
  requests: (pid) => data(`/profiles/${id(pid)}/support-requests`),
};
