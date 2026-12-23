import { toAccount, toProfile, toUser } from '../models/index.js';
import { likeTerm } from '../utils/text.js';

export function accountRepository(db) {
  const q = {
    byEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    byUsername: db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE'),
    byId: db.prepare('SELECT * FROM users WHERE id = ?'),
    insert: db.prepare('INSERT INTO users (id, name, username, email, role, password_hash, created_at) VALUES (@id, @name, @username, @email, @role, @passwordHash, @createdAt)'),
    update: db.prepare('UPDATE users SET name = @name, email = @email, username = @username WHERE id = @id'),
    access: db.prepare('UPDATE users SET role = @role, active = @active WHERE id = @id'),
    remove: db.prepare("DELETE FROM users WHERE id = ? AND id <> 'system'"),
    // O usuário interno "system" é o dono do catálogo e nunca aparece.
    all: db.prepare(`SELECT u.*, (SELECT count(*) FROM profiles p WHERE p.user_id = u.id) AS profile_count,
      (SELECT max(s.created_at) FROM sessions s WHERE s.user_id = u.id) AS last_login_at
      FROM users u WHERE u.id <> 'system' AND (@q = '%%' OR lower(u.name) LIKE @q ESCAPE '\\' OR lower(u.username) LIKE @q ESCAPE '\\' OR lower(u.email) LIKE @q ESCAPE '\\')
      ORDER BY u.role, u.created_at DESC, u.rowid DESC LIMIT @limit OFFSET @offset`),
    count: db.prepare(`SELECT count(*) FROM users u WHERE u.id <> 'system' AND (@q = '%%' OR lower(u.name) LIKE @q ESCAPE '\\' OR lower(u.username) LIKE @q ESCAPE '\\' OR lower(u.email) LIKE @q ESCAPE '\\')`).pluck(),
    // Conta de teste desligada (senha "!") não conta como administrador.
    admins: db.prepare("SELECT count(*) FROM users WHERE role = 'admin' AND active = 1 AND password_hash <> '!'").pluck(),
    adminProfiles: db.prepare("SELECT p.id FROM profiles p JOIN users u ON u.id = p.user_id WHERE u.role = 'admin' AND u.active = 1 AND u.password_hash <> '!'").pluck(),
    totals: db.prepare("SELECT count(*) AS total, coalesce(sum(active), 0) AS active FROM users WHERE id <> 'system' AND role = 'client'"),
    password: db.prepare('UPDATE users SET password_hash = ? WHERE id = ?'),
    sessionInsert: db.prepare('INSERT INTO sessions VALUES (@id, @userId, @tokenHash, @device, @createdAt, @expiresAt)'),
    sessionByToken: db.prepare(`SELECT s.id AS session_id, u.* FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`),
    sessions: db.prepare(`SELECT id, device, created_at AS createdAt FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC`),
    sessionDelete: db.prepare('DELETE FROM sessions WHERE id = ?'),
    sessionDeleteOthers: db.prepare('DELETE FROM sessions WHERE user_id = ? AND id <> ?'),
    sessionPurge: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
    profiles: db.prepare('SELECT * FROM profiles WHERE user_id = ? ORDER BY created_at, rowid'),
    profile: db.prepare('SELECT * FROM profiles WHERE id = ? AND user_id = ?'),
    profileInsert: db.prepare(`INSERT INTO profiles VALUES (@id, @userId, @name, @color, @kids, @maxRating, @autoplay, @createdAt)`),
    profileUpdate: db.prepare(`UPDATE profiles SET name = @name, color = @color, kids = @kids, max_rating = @maxRating, autoplay = @autoplay
      WHERE id = @id AND user_id = @userId`),
    profileDelete: db.prepare('DELETE FROM profiles WHERE id = ? AND user_id = ?'),
  };
  const row = (p) => ({ ...p, kids: +p.kids, autoplay: +p.autoplay });
  return {
    transaction: (fn) => db.transaction(fn)(),
    findUserByEmail: (email) => q.byEmail.get(email),
    // Um login com "@" é e-mail; sem, é nome de usuário (que não aceita "@").
    findUserByLogin: (login) => (login.includes('@') ? q.byEmail : q.byUsername).get(login),
    findUserRow: (id) => q.byId.get(id),
    findUser: (id) => toUser(q.byId.get(id)),
    insertUser: (u) => q.insert.run({ role: 'client', username: null, ...u }),
    updateUser: (u) => q.update.run(u),
    updateAccess: ({ id, role, active }) => q.access.run({ id, role, active: +active }),
    removeUser: (id) => q.remove.run(id).changes,
    findAccount: (id) => toAccount(q.byId.get(id)),
    listAccounts: (term, limit, offset) => ({ items: q.all.all({ q: likeTerm(term), limit, offset }).map(toAccount), total: q.count.get({ q: likeTerm(term) }) }),
    countAdmins: () => q.admins.get(),
    adminProfiles: () => q.adminProfiles.all(),
    clientTotals: () => q.totals.get(),
    updatePassword: (id, hash) => q.password.run(hash, id),
    insertSession: (s) => q.sessionInsert.run(s),
    findSession(tokenHash, now) {
      const r = q.sessionByToken.get(tokenHash, now);
      return r ? { sessionId: r.session_id, user: toUser(r) } : null;
    },
    listSessions: (userId, now) => q.sessions.all(userId, now),
    deleteSession: (id) => q.sessionDelete.run(id),
    deleteOtherSessions: (userId, id) => q.sessionDeleteOthers.run(userId, id).changes,
    purgeSessions: (now) => q.sessionPurge.run(now).changes,
    listProfiles: (userId) => q.profiles.all(userId).map(toProfile),
    findProfile: (id, userId) => toProfile(q.profile.get(id, userId)),
    insertProfile: (p) => q.profileInsert.run(row(p)),
    updateProfile: (p) => q.profileUpdate.run(row(p)),
    deleteProfile: (id, userId) => q.profileDelete.run(id, userId).changes,
  };
}
