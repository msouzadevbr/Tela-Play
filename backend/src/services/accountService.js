// Contas, sessões, perfis e configurações.
import { randomBytes } from 'node:crypto';
import { AppError, badRequest, conflict, notFound, unauthorized } from '../utils/errors.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { nowIso, sha256, uid } from '../utils/text.js';

const MAX_PROFILES = 5;

export function accountService({ accounts, config }) {
  function openSession(user, device) {
    const token = randomBytes(32).toString('base64url');
    // No banco fica só o hash do token: um vazamento do arquivo não permite assumir sessões.
    const s = { id: uid(), userId: user.id, tokenHash: sha256(token), device: device.slice(0, 160), createdAt: nowIso(), expiresAt: new Date(Date.now() + config.sessionMs).toISOString() };
    accounts.insertSession(s);
    return { user, token };
  }
  const emailTaken = () => conflict('EMAIL_EM_USO', 'Já existe uma conta com este e-mail.');

  return {
    async register({ name, email, password }, device) {
      if (accounts.findUserByEmail(email)) throw emailTaken();
      const passwordHash = await hashPassword(password);
      const user = { id: uid(), name, email, createdAt: nowIso() };
      accounts.transaction(() => {
        if (accounts.findUserByEmail(email)) throw emailTaken(); // dois cadastros simultâneos
        accounts.insertUser({ ...user, passwordHash });
        accounts.insertProfile({ id: uid(), userId: user.id, name: name.split(' ')[0].slice(0, 20), color: '#e50914', kids: false, maxRating: '18', autoplay: true, createdAt: nowIso() });
      });
      return openSession(user, device);
    },
    async login({ email, password }, device) {
      const row = accounts.findUserByEmail(email);
      if (!(await verifyPassword(password, row?.password_hash))) throw new AppError(401, 'CREDENCIAIS_INVALIDAS', 'E-mail ou senha incorretos.');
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
    updateAccount(userId, data) {
      const other = accounts.findUserByEmail(data.email);
      if (other && other.id !== userId) throw conflict('EMAIL_EM_USO', 'Este e-mail já está em uso.');
      accounts.updateUser({ id: userId, ...data });
      return accounts.findUser(userId);
    },
    async changePassword(userId, sessionId, { current, next }) {
      if (!(await verifyPassword(current, accounts.findUserRow(userId).password_hash))) throw badRequest('SENHA_INCORRETA', 'Senha atual incorreta.');
      const hash = await hashPassword(next);
      accounts.transaction(() => { accounts.updatePassword(userId, hash); accounts.deleteOtherSessions(userId, sessionId); });
    },
    purgeSessions: () => accounts.purgeSessions(nowIso()),

    settings: (userId) => ({ ...accounts.settings(userId), minRefreshHours: config.refresh.minHours, maxListMb: config.maxListBytes / 1048576 }),
    updateSettings(userId, data) {
      if (data.defaultRefreshHours && data.defaultRefreshHours < config.refresh.minHours) throw badRequest('INTERVALO_INVALIDO', `O intervalo mínimo de atualização é de ${config.refresh.minHours} horas.`);
      accounts.saveSettings(userId, { ...accounts.settings(userId), ...data });
      return this.settings(userId);
    },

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
