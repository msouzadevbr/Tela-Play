import { randomInt } from 'node:crypto';
import { badRequest, notFound } from '../utils/errors.js';
import { norm, uid } from '../utils/text.js';

export function libraryService({ library, contents, catalog }) {
  // Junta os dados do título; o que não está visível para o perfil fica de fora.
  const attach = (v, rows) => rows.map((r) => { const { item } = contents.find(v, r.id); if (!item) return null; return { ...r, item }; }).filter(Boolean);
  const s = {
    myList: (v, pid) => attach(v, library.myList(pid)),
    addToList(v, pid, contentId) {
      const { item, seq } = catalog.find(v, contentId);
      if (library.addToList(pid, seq, Date.now())) s.notify(pid, 'Adicionado à Minha Lista', item.title, 'list');
      return s.myList(v, pid);
    },
    removeFromList(v, pid, contentId) { library.removeFromList(pid, contentId); return s.myList(v, pid); },
    progress: (v, pid) => attach(v, library.progress(pid)),
    saveProgress(v, pid, contentId, { position, duration }) {
      const { item, seq } = catalog.find(v, contentId);
      if (item.kind === 'series') throw badRequest('ESCOLHA_UM_EPISODIO', 'O progresso é guardado por episódio.');
      library.saveProgress({ profileId: pid, seq, position: Math.min(position, duration), duration, now: Date.now() });
    },
    hideProgress(pid, contentId) { if (!library.hideProgress(pid, contentId)) throw notFound('Título não está no histórico.'); },
    clearProgress: (pid) => library.clearProgress(pid),
    searches: (pid) => library.searches(pid),
    addSearch(pid, term) { library.addSearch(pid, norm(term), term, Date.now()); return library.searches(pid); },
    clearSearches: (pid) => library.clearSearches(pid),
    notifications: (pid) => library.notifications(pid),
    notify: (profileId, title, body, kind = 'info') => library.notify({ id: uid(), profileId, title, body, kind, at: Date.now() }),
    readNotifications: (pid) => library.readNotifications(pid),
    removeNotification: (pid, id) => library.removeNotification(pid, id),
    requests: (pid) => library.requests(pid),
    addRequest(pid, data) {
      const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const code = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('');
      const r = { ...data, protocol: `TP${day}-${code}`, profileId: pid, at: Date.now() };
      library.addRequest(r);
      return r;
    },
  };
  return s;
}
