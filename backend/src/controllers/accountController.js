import { COOKIE } from '../middlewares/index.js';
import { ok } from '../utils/respond.js';

export function accountController({ account, config }) {
  // Secure acompanha o protocolo da requisição: funciona em http://localhost e fica obrigatório atrás de HTTPS.
  const cookie = (req) => ({ httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/' });
  const device = (req) => String(req.headers['user-agent'] || '');
  const start = (req, res, { user, token }, status, message) => {
    res.cookie(COOKIE, token, { ...cookie(req), maxAge: config.sessionMs });
    ok(res, user, { status, message });
  };
  return {
    register: async (req, res) => start(req, res, await account.register(req.valid.body, device(req)), 201, 'Conta criada'),
    login: async (req, res) => start(req, res, await account.login(req.valid.body, device(req)), 200, 'Sessão iniciada'),
    logout(req, res) { account.logout(req.sessionId); res.clearCookie(COOKIE, cookie(req)); ok(res, null, { message: 'Sessão encerrada' }); },
    me: (req, res) => ok(res, req.user),
    update: (req, res) => ok(res, account.updateAccount(req.user.id, req.valid.body), { message: 'Dados atualizados' }),
    async password(req, res) { await account.changePassword(req.user.id, req.sessionId, req.valid.body); ok(res, null, { message: 'Senha alterada' }); },
    sessions: (req, res) => ok(res, account.sessions(req.user.id, req.sessionId)),
    endOthers: (req, res) => ok(res, { ended: account.endOtherSessions(req.user.id, req.sessionId) }, { message: 'Outras sessões encerradas' }),
    settings: (req, res) => ok(res, account.settings(req.user.id)),
    updateSettings: (req, res) => ok(res, account.updateSettings(req.user.id, req.valid.body), { message: 'Configurações salvas' }),
    profiles: (req, res) => ok(res, account.profiles(req.user.id)),
    createProfile: (req, res) => ok(res, account.createProfile(req.user.id, req.valid.body), { status: 201, message: 'Perfil criado' }),
    updateProfile: (req, res) => ok(res, account.updateProfile(req.user.id, req.valid.params.id, req.valid.body), { message: 'Perfil salvo' }),
    removeProfile(req, res) { account.removeProfile(req.user.id, req.valid.params.id); ok(res, null, { message: 'Perfil excluído' }); },
  };
}
