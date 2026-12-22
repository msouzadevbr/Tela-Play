import { ok } from '../utils/respond.js';

export function libraryController({ library, catalog }) {
  const v = (req) => catalog.viewer(req.user.id, req.profile);
  const pid = (req) => req.profile.id;
  return {
    myList: (req, res) => ok(res, library.myList(v(req), pid(req))),
    addToList: (req, res) => ok(res, library.addToList(v(req), pid(req), req.params.contentId), { message: 'Adicionado à Minha Lista' }),
    removeFromList: (req, res) => ok(res, library.removeFromList(v(req), pid(req), req.params.contentId), { message: 'Removido da Minha Lista' }),
    progress: (req, res) => ok(res, library.progress(v(req), pid(req))),
    saveProgress(req, res) { library.saveProgress(v(req), pid(req), req.params.contentId, req.valid.body); ok(res); },
    hideProgress(req, res) { library.hideProgress(pid(req), req.params.contentId); ok(res, library.progress(v(req), pid(req))); },
    clearProgress(req, res) { library.clearProgress(pid(req)); ok(res, [], { message: 'Histórico apagado' }); },
    searches: (req, res) => ok(res, library.searches(pid(req))),
    addSearch: (req, res) => ok(res, library.addSearch(pid(req), req.valid.body.term)),
    clearSearches(req, res) { library.clearSearches(pid(req)); ok(res, []); },
    notifications: (req, res) => ok(res, library.notifications(pid(req))),
    readNotifications(req, res) { library.readNotifications(pid(req)); ok(res, library.notifications(pid(req))); },
    removeNotification(req, res) { library.removeNotification(pid(req), req.params.id); ok(res, library.notifications(pid(req))); },
    requests: (req, res) => ok(res, library.requests(pid(req))),
    addRequest: (req, res) => ok(res, library.addRequest(pid(req), req.valid.body), { status: 201, message: 'Solicitação registrada' }),
  };
}
