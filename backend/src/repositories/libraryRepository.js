// Dados de cada perfil: Minha Lista, progresso, buscas, notificações e solicitações de suporte.
import { toNotification, toProgress } from '../models/index.js';

export function libraryRepository(db) {
  const p = (sql) => db.prepare(sql);
  const q = {
    list: p('SELECT c.id, m.added_at AS addedAt FROM my_list m JOIN contents c ON c.seq = m.content_seq WHERE m.profile_id = ? ORDER BY m.added_at DESC LIMIT 1000'),
    listAdd: p('INSERT OR IGNORE INTO my_list VALUES (?, ?, ?)'),
    listDel: p('DELETE FROM my_list WHERE profile_id = ? AND content_seq = (SELECT seq FROM contents WHERE id = ?)'),
    progress: p('SELECT c.id, w.* FROM watch_progress w JOIN contents c ON c.seq = w.content_seq WHERE w.profile_id = ? ORDER BY w.updated_at DESC LIMIT 300'),
    progressSave: p(`INSERT INTO watch_progress VALUES (@profileId, @seq, @position, @duration, 0, @now)
      ON CONFLICT (profile_id, content_seq) DO UPDATE SET position = excluded.position, duration = excluded.duration, hidden = 0, updated_at = excluded.updated_at`),
    progressHide: p('UPDATE watch_progress SET hidden = 1 WHERE profile_id = ? AND content_seq = (SELECT seq FROM contents WHERE id = ?)'),
    progressClear: p('DELETE FROM watch_progress WHERE profile_id = ?'),
    searches: p('SELECT term FROM search_history WHERE profile_id = ? ORDER BY searched_at DESC LIMIT 8').pluck(),
    searchAdd: p(`INSERT INTO search_history VALUES (?, ?, ?, ?) ON CONFLICT (profile_id, term_key) DO UPDATE SET term = excluded.term, searched_at = excluded.searched_at`),
    searchTrim: p('DELETE FROM search_history WHERE profile_id = ? AND term_key NOT IN (SELECT term_key FROM search_history WHERE profile_id = ? ORDER BY searched_at DESC LIMIT 8)'),
    searchClear: p('DELETE FROM search_history WHERE profile_id = ?'),
    notes: p('SELECT * FROM notifications WHERE profile_id = ? ORDER BY at DESC, rowid DESC LIMIT 50'),
    noteAdd: p('INSERT INTO notifications (id, profile_id, title, body, kind, at) VALUES (@id, @profileId, @title, @body, @kind, @at)'),
    noteTrim: p('DELETE FROM notifications WHERE profile_id = ? AND id NOT IN (SELECT id FROM notifications WHERE profile_id = ? ORDER BY at DESC, rowid DESC LIMIT 50)'),
    noteRead: p('UPDATE notifications SET read = 1 WHERE profile_id = ?'),
    noteDel: p('DELETE FROM notifications WHERE id = ? AND profile_id = ?'),
    tickets: p('SELECT protocol, category, subject, description, email, context, at FROM support_requests WHERE profile_id = ? ORDER BY at DESC LIMIT 100'),
    ticketAdd: p('INSERT INTO support_requests VALUES (@protocol, @profileId, @category, @subject, @description, @email, @context, @at)'),
  };
  return {
    myList: (pid) => q.list.all(pid),
    addToList: (pid, seq, at) => q.listAdd.run(pid, seq, at).changes,
    removeFromList: (pid, id) => q.listDel.run(pid, id).changes,
    progress: (pid) => q.progress.all(pid).map((r) => ({ id: r.id, ...toProgress(r) })),
    saveProgress: (row) => q.progressSave.run(row),
    hideProgress: (pid, id) => q.progressHide.run(pid, id).changes,
    clearProgress: (pid) => q.progressClear.run(pid).changes,
    searches: (pid) => q.searches.all(pid),
    addSearch(pid, key, term, at) { q.searchAdd.run(pid, key, term, at); q.searchTrim.run(pid, pid); },
    clearSearches: (pid) => q.searchClear.run(pid),
    notifications: (pid) => q.notes.all(pid).map(toNotification),
    notify(n) { q.noteAdd.run(n); q.noteTrim.run(n.profileId, n.profileId); },
    readNotifications: (pid) => q.noteRead.run(pid),
    removeNotification: (pid, id) => q.noteDel.run(id, pid).changes,
    requests: (pid) => q.tickets.all(pid),
    addRequest: (r) => q.ticketAdd.run(r),
  };
}
