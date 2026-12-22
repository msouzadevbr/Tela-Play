import { toProfile, toUser } from '../models/index.js';

export function accountRepository(db) {
  const q = {
    byEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    byId: db.prepare('SELECT * FROM users WHERE id = ?'),
    insert: db.prepare('INSERT INTO users (id, name, email, password_hash, created_at) VALUES (@id, @name, @email, @passwordHash, @createdAt)'),
    update: db.prepare('UPDATE users SET name = @name, email = @email WHERE id = @id'),
    password: db.prepare('UPDATE users SET password_hash = ? WHERE id = ?'),
    sessionInsert: db.prepare('INSERT INTO sessions VALUES (@id, @userId, @tokenHash, @device, @createdAt, @expiresAt)'),
    sessionByToken: db.prepare(`SELECT s.id AS session_id, u.* FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ?`),
    sessions: db.prepare(`SELECT id, device, created_at AS createdAt FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC`),
    sessionDelete: db.prepare('DELETE FROM sessions WHERE id = ?'),
    sessionDeleteOthers: db.prepare('DELETE FROM sessions WHERE user_id = ? AND id <> ?'),
    sessionPurge: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
    settings: db.prepare('SELECT * FROM user_settings WHERE user_id = ?'),
    settingsSave: db.prepare(`INSERT INTO user_settings VALUES (@userId, @showDemoCatalog, @defaultRefreshHours)
      ON CONFLICT (user_id) DO UPDATE SET show_demo_catalog = excluded.show_demo_catalog, default_refresh_hours = excluded.default_refresh_hours`),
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
    findUserRow: (id) => q.byId.get(id),
    findUser: (id) => toUser(q.byId.get(id)),
    insertUser: (u) => q.insert.run(u),
    updateUser: (u) => q.update.run(u),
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
    settings(userId) {
      const r = q.settings.get(userId);
      return { showDemoCatalog: !!r?.show_demo_catalog, defaultRefreshHours: r?.default_refresh_hours ?? 0 };
    },
    saveSettings: (userId, s) => q.settingsSave.run({ userId, showDemoCatalog: +s.showDemoCatalog, defaultRefreshHours: s.defaultRefreshHours }),
    listProfiles: (userId) => q.profiles.all(userId).map(toProfile),
    findProfile: (id, userId) => toProfile(q.profile.get(id, userId)),
    insertProfile: (p) => q.profileInsert.run(row(p)),
    updateProfile: (p) => q.profileUpdate.run(row(p)),
    deleteProfile: (id, userId) => q.profileDelete.run(id, userId).changes,
  };
}
