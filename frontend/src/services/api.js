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
  home: (signal) => data('/home', { signal }),
  search: (query, signal) => api('/contents', { query, signal }), // { data, meta }
  suggestions: (q, signal) => data('/contents/suggestions', { query: { q }, signal }),
  get: (cid, signal) => data(`/contents/${id(cid)}`, { signal }),
  similar: (cid, signal) => data(`/contents/${id(cid)}/similar`, { signal }),
  next: (cid, signal) => data(`/contents/${id(cid)}/next`, { signal }),
  categories: (type, signal) => data('/categories', { query: { type }, signal }),
  category: (cid, signal) => data(`/categories/${id(cid)}`, { signal }),
};

/* ---------------- Listas e links ---------------- */
export const lists = {
  all: (signal) => data('/lists', { signal }),
  get: (lid, signal) => data(`/lists/${id(lid)}`, { signal }),
  contents: (lid, query, signal) => api(`/lists/${id(lid)}/contents`, { query, signal }),
  history: (lid, signal) => data(`/lists/${id(lid)}/imports`, { query: { limit: 10 }, signal }),
  upload: (body) => data('/lists/upload', { method: 'POST', body }),
  link: (body) => data('/lists/link', { method: 'POST', body }),
  process: (lid, body = {}) => data(`/lists/${id(lid)}/process`, { method: 'POST', body }),
  update: (lid, body) => data(`/lists/${id(lid)}`, { method: 'PATCH', body }),
  remove: (lid) => data(`/lists/${id(lid)}`, { method: 'DELETE' }),
  run: (rid) => data(`/imports/${id(rid)}`),
  stats: (signal) => data('/stats', { signal }),
};

/* ---------------- Conta e sessões ---------------- */
export const auth = {
  register: ({ name, email, password }) => data('/auth/register', { method: 'POST', body: { name, email, password } }),
  login: ({ email, password }) => data('/auth/login', { method: 'POST', body: { email, password } }),
  async current() { try { return await data('/me'); } catch (e) { if (e.status === 401) return null; throw e; } },
  async logout() { try { await data('/auth/logout', { method: 'POST' }); } catch (e) { if (e.status !== 401) throw e; } write('activeProfile', null); },
  sessions: () => data('/me/sessions'),
  endOtherSessions: () => data('/me/sessions', { method: 'DELETE' }),
  updateAccount: (body) => data('/me', { method: 'PATCH', body }),
  changePassword: (current, next) => data('/me/password', { method: 'PUT', body: { current, next } }),
};
export const settings = {
  get: (signal) => data('/settings', { signal }),
  update: (body) => data('/settings', { method: 'PATCH', body }),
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
