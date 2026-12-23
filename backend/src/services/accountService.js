// Contas, sessões, perfis e configurações.
import { randomBytes } from 'node:crypto';
import { noEmail } from '../models/index.js';
import { AppError, badRequest, conflict, forbidden, notFound, unauthorized } from '../utils/errors.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { nowIso, sha256, uid } from '../utils/text.js';

const MAX_PROFILES = 5;

export function accountService({ accounts, settings, config }) {
  function openSession(user, device) {
    const token = randomBytes(32).toString('base64url');
    // No banco fica só o hash do token: um vazamento do arquivo não permite assumir sessões.
    const s = { id: uid(), userId: user.id, tokenHash: sha256(token), device: device.slice(0, 160), createdAt: nowIso(), expiresAt: new Date(Date.now() + config.sessionMs).toISOString() };
    accounts.insertSession(s);
    return { user, token };
  }
  const registrationOpen = () => settings.get('open_registration') === '1';
  function assertFree({ email, username }, exceptId) {
    if (email && ![undefined, exceptId].includes(accounts.findUserByEmail(email)?.id)) throw conflict('EMAIL_EM_USO', 'Já existe uma conta com este e-mail.');
    if (username && ![undefined, exceptId].includes(accounts.findUserByLogin(username)?.id)) throw conflict('USUARIO_EM_USO', 'Este nome de usuário já está em uso.');
  }
  async function create({ name, username, email, password, role = 'client' }) {
    assertFree({ email, username });
    const passwordHash = await hashPassword(password);
    const id = uid();
    accounts.transaction(() => {
      assertFree({ email, username }); // dois cadastros simultâneos
      accounts.insertUser({ id, name, username: username || null, email: email || noEmail(id), role, passwordHash, createdAt: nowIso() });
      accounts.insertProfile({ id: uid(), userId: id, name: name.split(' ')[0].slice(0, 20), color: '#e50914', kids: false, maxRating: '18', autoplay: true, createdAt: nowIso() });
    });
    return accounts.findUser(id);
  }
  const target = (id) => (id !== 'system' && accounts.findAccount(id)) || (() => { throw notFound('Conta não encontrada.'); })();
  const notSelf = (me, id) => { if (me === id) throw conflict('PROPRIA_CONTA', 'Você não pode bloquear, rebaixar ou excluir a sua própria conta.'); };

  return {
    options: () => ({ registration: registrationOpen() }),
    async register(data, device) {
      if (!registrationOpen()) throw forbidden('CADASTRO_FECHADO', 'As contas são criadas pelo administrador.');
      const { name, username, email, password } = data;
      return openSession(await create({ name, username, email, password }), device);
    },
    async login({ login, password }, device) {
      const row = accounts.findUserByLogin(login);
      if (!(await verifyPassword(password, row?.password_hash))) throw new AppError(401, 'CREDENCIAIS_INVALIDAS', 'Usuário ou senha incorretos.');
      if (!row.active) throw forbidden('CONTA_BLOQUEADA', 'Esta conta está sem acesso. Fale com o administrador.');
      return openSession(accounts.findUser(row.id), device);
    },
    authenticate(token) {
      const s = token && accounts.findSession(sha256(token), nowIso());
      if (!s) throw unauthorized();
      return s;
    },
    logout: (sessionId) => accounts.deleteSession(sessionId),
    sessions: (userId, currentId) => accounts.listSessions(userId, nowIso()).map((s) => ({ ...s, current: s.id === currentId })),
    endOtherSessions: (userId, currentId) => accounts.deleteOtherSessions(userId, currentId),
    updateAccount(userId, { name, email, username }) {
      assertFree({ email, username }, userId);
      const row = accounts.findUserRow(userId);
      const next = { id: userId, name: name ?? row.name, email: email === null ? noEmail(userId) : email ?? row.email, username: username ?? row.username };
      if (!next.username && email === null) throw badRequest('DADOS_INVALIDOS', 'Informe um usuário ou um e-mail para entrar.');
      accounts.updateUser(next);
      return accounts.findUser(userId);
    },
    async changePassword(userId, sessionId, { current, next }) {
      if (!(await verifyPassword(current, accounts.findUserRow(userId).password_hash))) throw badRequest('SENHA_INCORRETA', 'Senha atual incorreta.');
      const hash = await hashPassword(next);
      accounts.transaction(() => { accounts.updatePassword(userId, hash); accounts.deleteOtherSessions(userId, sessionId); });
    },
    purgeSessions: () => accounts.purgeSessions(nowIso()),

    // --- Clientes (só o administrador) ---
    accounts: ({ q, page, limit }) => accounts.listAccounts(q, limit, (page - 1) * limit),
    async createAccount(data) { return target((await create(data)).id); },
    async updateAccountAccess(me, id, { password, role, active, ...data }) {
      const u = target(id);
      if ((role && role !== u.role) || active === false) notSelf(me, id);
      const hash = password && await hashPassword(password);
      accounts.transaction(() => {
        if (Object.values(data).some((v) => v !== undefined)) this.updateAccount(id, data);
        if (role !== undefined || active !== undefined) accounts.updateAccess({ id, role: role ?? u.role, active: active ?? u.active });
        if (hash) accounts.updatePassword(id, hash);
        if ((hash && id !== me) || active === false) accounts.deleteOtherSessions(id, '');
      });
      return target(id);
    },
    removeAccount(me, id) { target(id); notSelf(me, id); accounts.removeUser(id); },

    profiles: (userId) => accounts.listProfiles(userId),
    profile(userId, id) {
      const p = accounts.findProfile(id, userId);
      if (!p) throw notFound('Perfil não encontrado.');
      return p;
    },
    createProfile(userId, data) {
      return accounts.transaction(() => {
        if (accounts.listProfiles(userId).length >= MAX_PROFILES) throw conflict('LIMITE_DE_PERFIS', `Limite de ${MAX_PROFILES} perfis por conta.`);
        const p = { autoplay: true, kids: false, maxRating: '18', ...data, id: uid(), userId, createdAt: nowIso() };
        if (p.kids) p.maxRating = 'L';
        accounts.insertProfile(p);
        return accounts.findProfile(p.id, userId);
      });
    },
    updateProfile(userId, id, data) {
      const p = { ...this.profile(userId, id), ...data, userId };
      if (p.kids) p.maxRating = 'L';
      accounts.updateProfile(p);
      return accounts.findProfile(id, userId);
    },
    removeProfile(userId, id) {
      this.profile(userId, id);
      if (accounts.listProfiles(userId).length <= 1) throw conflict('ULTIMO_PERFIL', 'A conta precisa ter ao menos um perfil.');
      accounts.deleteProfile(id, userId);
    },
  };
}
