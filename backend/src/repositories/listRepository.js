import { toList, toRun } from '../models/index.js';

const SELECT = `SELECT l.*, (SELECT count(*) FROM list_contents lc JOIN contents c ON c.seq = lc.content_seq WHERE lc.list_id = l.id AND c.kind <> 'series') AS item_count,
  (SELECT json_object('id', r.id, 'status', r.status, 'phase', r.phase, 'progress', r.progress, 'total', r.total, 'processed', r.processed,
     'duplicated', r.duplicated, 'rejected', r.rejected, 'stored', r.stored, 'unchanged', r.unchanged,
     'added', r.added, 'updated', r.updated, 'removed', r.removed,
     'error_code', r.error_code, 'error_message', r.error_message, 'started_at', r.started_at, 'finished_at', r.finished_at)
   FROM import_runs r WHERE r.list_id = l.id ORDER BY r.created_at DESC, r.rowid DESC LIMIT 1) AS last_run FROM lists l`;
const LIST_FIELDS = {
  name: 'name', sourceUrl: 'source_url', fileName: 'file_name', etag: 'etag', lastModified: 'last_modified', format: 'format',
  active: 'active', status: 'status', refreshIntervalHours: 'refresh_interval_hours', nextRefreshAt: 'next_refresh_at', lastProcessedAt: 'last_processed_at', failures: 'failures', updatedAt: 'updated_at',
};
const RUN_FIELDS = {
  status: 'status', phase: 'phase', progress: 'progress', format: 'format', total: 'total', processed: 'processed', duplicated: 'duplicated', rejected: 'rejected',
  stored: 'stored', added: 'added', updated: 'updated', removed: 'removed', unchanged: 'unchanged', issues: 'issues', byType: 'by_type', errorCode: 'error_code', errorMessage: 'error_message',
  startedAt: 'started_at', finishedAt: 'finished_at',
};

export function listRepository(db) {
  const cache = new Map();
  const prep = (sql) => { let s = cache.get(sql); if (!s) { s = db.prepare(sql); cache.set(sql, s); } return s; };
  // Os nomes de coluna vêm só dos mapas acima; os valores são sempre parâmetros.
  const patch = (table, map, id, data) => {
    const keys = Object.keys(data).filter((k) => map[k] && data[k] !== undefined);
    if (!keys.length) return;
    const params = Object.fromEntries(keys.map((k) => [k, typeof data[k] === 'boolean' ? +data[k] : data[k]]));
    prep(`UPDATE ${table} SET ${keys.map((k) => `${map[k]} = @${k}`).join(', ')} WHERE id = @id`).run({ ...params, id });
  };
  return {
    transaction: (fn) => db.transaction(fn)(),
    insert: (l) => prep(`INSERT INTO lists (id, user_id, name, origin, file_name, source_url, format, active, refresh_interval_hours, created_at, updated_at)
      VALUES (@id, @userId, @name, @origin, @fileName, @sourceUrl, @format, 0, @refreshIntervalHours, @now, @now)`).run(l),
    // A fonte em uso. O banco garante que é uma só.
    active: (userId) => toList(prep(`${SELECT} WHERE l.active = 1 AND l.user_id = ?`).get(userId)),
    // Liga uma fonte e desliga a que estava em uso, na mesma transação.
    activate: (id) => db.transaction(() => { prep('UPDATE lists SET active = 0 WHERE active = 1 AND id <> ?').run(id); prep('UPDATE lists SET active = 1 WHERE id = ?').run(id); })(),
    all: (userId) => prep(`${SELECT} WHERE l.user_id = ? ORDER BY l.created_at DESC, l.rowid DESC`).all(userId).map(toList),
    find: (id, userId) => toList(prep(`${SELECT} WHERE l.id = ? AND l.user_id = ?`).get(id, userId)),
    findRow: (id) => prep('SELECT * FROM lists WHERE id = ?').get(id),
    findByUrl: (userId, url) => prep('SELECT id, name FROM lists WHERE user_id = ? AND source_url = ?').get(userId, url),
    update: (id, data) => patch('lists', LIST_FIELDS, id, data),
    remove: (id) => prep('DELETE FROM lists WHERE id = ?').run(id),
    due: (now) => prep(`SELECT id, user_id FROM lists WHERE next_refresh_at <= ? AND active = 1 AND status <> 'processing' ORDER BY next_refresh_at LIMIT 20`).all(now),

    insertRun: (r) => prep(`INSERT INTO import_runs (id, list_id, user_id, trigger, status, created_at) VALUES (@id, @listId, @userId, @trigger, 'pending', @now)`).run(r),
    updateRun: (id, data) => patch('import_runs', RUN_FIELDS, id, data),
    findRun: (id, userId) => toRun(prep(`SELECT r.*, l.name AS list_name, l.origin FROM import_runs r JOIN lists l ON l.id = r.list_id WHERE r.id = ? AND r.user_id = ?`).get(id, userId)),
    runs: (userId, listId, limit, offset) => prep(`SELECT r.*, l.name AS list_name, l.origin FROM import_runs r JOIN lists l ON l.id = r.list_id
      WHERE r.user_id = @userId AND (@listId IS NULL OR r.list_id = @listId) ORDER BY r.created_at DESC, r.rowid DESC LIMIT @limit OFFSET @offset`)
      .all({ userId, listId, limit, offset }).map(toRun),
    countRuns: (userId, listId) => prep('SELECT count(*) FROM import_runs WHERE user_id = @userId AND (@listId IS NULL OR list_id = @listId)').pluck().get({ userId, listId }),
    trimRuns: (listId, keep) => prep(`DELETE FROM import_runs WHERE list_id = ? AND id NOT IN (SELECT id FROM import_runs WHERE list_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?)`).run(listId, listId, keep),
    pendingRuns: (userId) => prep("SELECT count(*) FROM import_runs WHERE user_id = ? AND status IN ('pending', 'running')").pluck().get(userId),
    // Processamentos em andamento não sobrevivem a um reinício: são marcados como interrompidos.
    failInterrupted(now, code, message) {
      return db.transaction(() => {
        const n = prep(`UPDATE import_runs SET status = 'error', error_code = ?, error_message = ?, finished_at = ? WHERE status IN ('pending', 'running')`).run(code, message, now).changes;
        // As fontes com atualização automática tentam de novo no próximo minuto.
        prep("UPDATE lists SET status = 'error', next_refresh_at = CASE WHEN refresh_interval_hours > 0 THEN ? END WHERE status = 'processing'").run(now);
        return n;
      })();
    },
  };
}
