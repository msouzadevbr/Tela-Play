// Contas criadas pelo próprio sistema ao iniciar: a do administrador (definida no .env) e as de teste (dados no README).
import { TEST_ACCOUNT, TEST_ADMIN } from '../../../database/seeds/test-account.js';
import { noEmail } from '../models/index.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { nowIso, uid } from '../utils/text.js';

// A cada início, o acesso volta ao que está documentado. Desligada, a conta não é criada e, se já existir, ninguém entra nela.
async function ensureTestAccount(accounts, { id, name, username, email, password, role, profiles }, enabled, log) {
  const exists = !!accounts.findUserRow(id);
  if (!enabled) {
    if (exists) accounts.transaction(() => { accounts.updatePassword(id, '!'); accounts.deleteOtherSessions(id, ''); });
    return false;
  }
  const taken = [email, username].some((login) => { const other = accounts.findUserByLogin(login); return other && other.id !== id; });
  if (taken) { log.warn({ event: 'test-account.skipped', username }, 'usuário ou e-mail da conta de teste já usado por outra conta'); return false; }
  const passwordHash = await hashPassword(password);
  accounts.transaction(() => {
    if (exists) { accounts.updateUser({ id, name, email, username }); accounts.updateAccess({ id, role, active: true }); accounts.updatePassword(id, passwordHash); return; }
    const now = nowIso();
    accounts.insertUser({ id, name, username, email, role, passwordHash, createdAt: now });
    for (const p of profiles) accounts.insertProfile({ ...p, userId: id, createdAt: now });
  });
  return true;
}

// ADMIN_USERNAME e ADMIN_PASSWORD criam o administrador, ou promovem uma conta que já existe.
// A senha do .env só é aplicada quando muda lá; assim, uma troca feita pela tela não é desfeita ao reiniciar.
async function ensureAdmin(accounts, settings, admin) {
  const row = accounts.findUserByLogin(admin.login);
  const applied = JSON.parse(settings.get('admin_env') || '{}');
  const changed = !row || applied.id !== row.id || !(await verifyPassword(admin.password, applied.hash));
  const hash = changed ? await hashPassword(admin.password) : null;
  accounts.transaction(() => {
    let id = row?.id;
    if (!row) {
      id = uid();
      const isEmail = admin.login.includes('@');
      accounts.insertUser({ id, name: 'Administrador', username: isEmail ? null : admin.login, email: isEmail ? admin.login : noEmail(id), role: 'admin', passwordHash: hash, createdAt: nowIso() });
      accounts.insertProfile({ id: uid(), userId: id, name: 'Admin', color: '#e50914', kids: false, maxRating: '18', autoplay: true, createdAt: nowIso() });
    } else {
      accounts.updateAccess({ id, role: 'admin', active: true });
      if (changed) { accounts.updatePassword(id, hash); accounts.deleteOtherSessions(id, ''); }
    }
    if (changed) settings.set('admin_env', JSON.stringify({ id, hash }));
  });
}

export async function ensureSystemAccounts({ repos: { accounts, settings }, config, log }) {
  const test = await ensureTestAccount(accounts, TEST_ACCOUNT, config.testAccount, log);
  if (config.admin) await ensureAdmin(accounts, settings, config.admin);
  const testAdmin = await ensureTestAccount(accounts, TEST_ADMIN, config.testAdmin, log);
  if (test || testAdmin) log.warn({ event: 'test-account.enabled', admin: testAdmin }, 'contas de teste ativas (acesso público no README); use NODE_ENV=production ao publicar');
  if (!accounts.countAdmins()) log.warn({ event: 'admin.missing' }, 'nenhum administrador: defina ADMIN_USERNAME e ADMIN_PASSWORD no .env para cadastrar as fontes');
}
