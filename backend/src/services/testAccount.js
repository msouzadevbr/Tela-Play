// Conta de teste com dados de acesso públicos (estão no README). A cada início, o acesso volta ao que está documentado.
// Em produção ela fica desligada: não é criada e, se já existir no banco, ninguém consegue entrar nela.
import { TEST_ACCOUNT } from '../../../database/seeds/test-account.js';
import { hashPassword } from '../utils/password.js';
import { nowIso } from '../utils/text.js';

export async function ensureTestAccount({ accounts, enabled, log }) {
  const { id, name, email, password, profiles } = TEST_ACCOUNT;
  const exists = !!accounts.findUserRow(id);
  if (!enabled) {
    if (exists) accounts.transaction(() => { accounts.updatePassword(id, '!'); accounts.deleteOtherSessions(id, ''); });
    return false;
  }
  const other = accounts.findUserByEmail(email);
  if (other && other.id !== id) { log.warn({ event: 'test-account.skipped' }, 'e-mail da conta de teste já usado por outra conta'); return false; }
  const passwordHash = await hashPassword(password);
  accounts.transaction(() => {
    if (exists) { accounts.updateUser({ id, name, email }); accounts.updatePassword(id, passwordHash); return; }
    const now = nowIso();
    accounts.insertUser({ id, name, email, passwordHash, createdAt: now });
    for (const p of profiles) accounts.insertProfile({ ...p, userId: id, createdAt: now });
  });
  return true;
}
