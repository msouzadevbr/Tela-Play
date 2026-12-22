// Camada de serviços do TelaPlay+.
// HOJE: adaptador local (localStorage) — os dados ficam somente neste navegador/dispositivo.
// AMANHÃ: trocar cada função por uma chamada HTTP ao backend mantendo as mesmas assinaturas
// (todas já são assíncronas). Nada na interface precisa mudar.
import { CATALOG } from '../data/catalog.js';

const NS = 'telaplay:';
const read = (k, fallback) => {
  try { const v = localStorage.getItem(NS + k); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
};
const write = (k, v) => { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch { /* armazenamento cheio/bloqueado */ } };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

async function hash(password, salt) {
  const data = new TextEncoder().encode(salt + ':' + password);
  if (crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  throw new Error('Contexto inseguro: abra o app em https ou localhost.');
}

const fail = (msg) => { const e = new Error(msg); e.userMessage = msg; throw e; };
const publicUser = (u) => u && { id: u.id, name: u.name, email: u.email, createdAt: u.createdAt };

/* ---------------- Catálogo ---------------- */
export const catalog = {
  async list() { return CATALOG; },
  async get(id) { return CATALOG.find((c) => c.id === id) || null; },
};

/* ---------------- Autenticação ---------------- */
export const auth = {
  async register({ name, email, password }) {
    email = email.trim().toLowerCase();
    if (!name.trim()) fail('Informe seu nome.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('E-mail inválido.');
    if (password.length < 8) fail('A senha precisa ter pelo menos 8 caracteres.');
    const users = read('users', []);
    if (users.some((u) => u.email === email)) fail('Já existe uma conta com este e-mail.');
    const salt = uid();
    const user = { id: uid(), name: name.trim(), email, salt, hash: await hash(password, salt), createdAt: new Date().toISOString() };
    write('users', [...users, user]);
    return auth._startSession(user);
  },
  async login({ email, password }) {
    email = email.trim().toLowerCase();
    const user = read('users', []).find((u) => u.email === email);
    if (!user || (await hash(password, user.salt)) !== user.hash) fail('E-mail ou senha incorretos.');
    return auth._startSession(user);
  },
  _startSession(user) {
    const session = { id: uid(), userId: user.id, device: navigator.userAgent.slice(0, 120), createdAt: new Date().toISOString() };
    write('sessions', [...read('sessions', []), session]);
    write('session', session.id);
    return publicUser(user);
  },
  async current() {
    const sid = read('session', null);
    const s = read('sessions', []).find((x) => x.id === sid);
    if (!s) return null;
    return publicUser(read('users', []).find((u) => u.id === s.userId));
  },
  async logout() {
    const sid = read('session', null);
    write('sessions', read('sessions', []).filter((s) => s.id !== sid));
    write('session', null);
    write('activeProfile', null);
  },
  async sessions(userId) { return read('sessions', []).filter((s) => s.userId === userId); },
  async endOtherSessions(userId) {
    const sid = read('session', null);
    write('sessions', read('sessions', []).filter((s) => s.userId !== userId || s.id === sid));
  },
  async updateAccount(userId, { name, email }) {
    const users = read('users', []);
    email = email.trim().toLowerCase();
    if (users.some((u) => u.email === email && u.id !== userId)) fail('Este e-mail já está em uso.');
    const next = users.map((u) => (u.id === userId ? { ...u, name: name.trim(), email } : u));
    write('users', next);
    return publicUser(next.find((u) => u.id === userId));
  },
  async changePassword(userId, current, next) {
    const users = read('users', []);
    const u = users.find((x) => x.id === userId);
    if ((await hash(current, u.salt)) !== u.hash) fail('Senha atual incorreta.');
    if (next.length < 8) fail('A nova senha precisa ter pelo menos 8 caracteres.');
    const salt = uid();
    const h = await hash(next, salt);
    write('users', users.map((x) => (x.id === userId ? { ...x, salt, hash: h } : x)));
  },
  // Recuperação de senha exige envio de e-mail (backend). Não é simulada.
  passwordRecoveryAvailable: false,
};

/* ---------------- Perfis ---------------- */
export const AVATAR_COLORS = ['#e50914', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#14b8a6', '#f97316'];
export const profiles = {
  async list(userId) { return read('profiles:' + userId, []); },
  async save(userId, profile) {
    const list = read('profiles:' + userId, []);
    if (!profile.name?.trim()) fail('Dê um nome ao perfil.');
    if (!profile.id && list.length >= 5) fail('Limite de 5 perfis por conta.');
    let next;
    if (profile.id) next = list.map((p) => (p.id === profile.id ? { ...p, ...profile } : p));
    else next = [...list, { id: uid(), autoplay: true, maxRating: profile.kids ? 'L' : '18', ...profile, createdAt: new Date().toISOString() }];
    write('profiles:' + userId, next);
    return next;
  },
  async remove(userId, profileId) {
    const next = read('profiles:' + userId, []).filter((p) => p.id !== profileId);
    write('profiles:' + userId, next);
    ['list', 'progress', 'search', 'notifications'].forEach((k) => localStorage.removeItem(NS + k + ':' + profileId));
    return next;
  },
  getActive() { return read('activeProfile', null); },
  setActive(id) { write('activeProfile', id); },
};

/* ---------------- Biblioteca por perfil ---------------- */
export const library = {
  async myList(pid) { return read('list:' + pid, []); },
  async toggleList(pid, contentId) {
    const list = read('list:' + pid, []);
    const exists = list.some((i) => i.id === contentId);
    const next = exists ? list.filter((i) => i.id !== contentId) : [{ id: contentId, addedAt: Date.now() }, ...list];
    write('list:' + pid, next);
    return { list: next, added: !exists };
  },
  async progress(pid) { return read('progress:' + pid, {}); },
  async saveProgress(pid, contentId, position, duration) {
    const all = read('progress:' + pid, {});
    const pct = duration ? position / duration : 0;
    all[contentId] = { position, duration, pct, updatedAt: Date.now(), finished: pct >= 0.95, hidden: false };
    write('progress:' + pid, all);
    return all;
  },
  async hideFromContinue(pid, contentId) {
    const all = read('progress:' + pid, {});
    if (all[contentId]) all[contentId].hidden = true;
    write('progress:' + pid, all);
    return all;
  },
  async clearHistory(pid) { write('progress:' + pid, {}); return {}; },
  async searchHistory(pid) { return read('search:' + pid, []); },
  async addSearch(pid, term) {
    const t = term.trim(); if (!t) return read('search:' + pid, []);
    const next = [t, ...read('search:' + pid, []).filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 8);
    write('search:' + pid, next); return next;
  },
  async clearSearch(pid) { write('search:' + pid, []); return []; },
};

/* ---------------- Notificações (eventos reais da conta/perfil) ---------------- */
export const notifications = {
  async list(pid) { return read('notifications:' + pid, []); },
  async push(pid, { title, body, kind = 'info' }) {
    const next = [{ id: uid(), title, body, kind, read: false, at: Date.now() }, ...read('notifications:' + pid, [])].slice(0, 50);
    write('notifications:' + pid, next); return next;
  },
  async markAllRead(pid) { const n = read('notifications:' + pid, []).map((x) => ({ ...x, read: true })); write('notifications:' + pid, n); return n; },
  async remove(pid, id) { const n = read('notifications:' + pid, []).filter((x) => x.id !== id); write('notifications:' + pid, n); return n; },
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
  // Gera protocolo local e abre o cliente de e-mail do usuário com a solicitação preenchida.
  // O sistema de chamados com status (Fase 2) depende de backend: POST /api/tickets.
  buildMailto({ protocol, category, subject, description, user, context }) {
    const body = `Protocolo: ${protocol}\nCategoria: ${category}\nConta: ${user?.email || '-'}\nTela: ${context}\n\n${description}`;
    return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`[${protocol}] ${subject}`)}&body=${encodeURIComponent(body)}`;
  },
  newProtocol() {
    const d = new Date();
    return 'TP' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + Math.random().toString(36).slice(2, 7).toUpperCase();
  },
  async saveRequest(pid, req) {
    const next = [req, ...read('requests:' + pid, [])];
    write('requests:' + pid, next); return next;
  },
  async requests(pid) { return read('requests:' + pid, []); },
};
