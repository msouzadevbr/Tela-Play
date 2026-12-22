import { ok } from '../utils/respond.js';

export function listController({ lists, catalog }) {
  const page = (req) => { const { page: p, limit } = req.valid.query; return { page: p, limit, offset: (p - 1) * limit }; };
  const runs = (req, res, listId) => {
    const { page: p, limit, offset } = page(req);
    const { items, total } = lists.runs(req.user.id, listId, { limit, offset });
    ok(res, items, { meta: { total, page: p, limit, pages: Math.ceil(total / limit) } });
  };
  // 202: o cadastro foi aceito e o processamento segue em segundo plano (acompanhe em /imports/:id).
  const accepted = (res, data, message) => { res.setHeader('Location', `/api/imports/${data.run.id}`); ok(res, data, { status: 202, message }); };
  return {
    upload: (req, res) => accepted(res, lists.createFromUpload(req.user.id, req.valid.body, req.profile?.id), 'Lista recebida; processamento iniciado'),
    link: (req, res) => accepted(res, lists.createFromLink(req.user.id, req.valid.body, req.profile?.id), 'Link recebido; processamento iniciado'),
    process: (req, res) => accepted(res, lists.process(req.user.id, req.valid.params.id, req.valid.body, req.profile?.id), 'Atualização iniciada'),
    all: (req, res) => ok(res, lists.list(req.user.id)),
    get: (req, res) => ok(res, { ...lists.get(req.user.id, req.valid.params.id), categories: lists.categories(req.user.id, req.valid.params.id) }),
    update: (req, res) => ok(res, lists.update(req.user.id, req.valid.params.id, req.valid.body), { message: 'Lista atualizada' }),
    async remove(req, res) { await lists.remove(req.user.id, req.valid.params.id); ok(res, null, { message: 'Lista excluída' }); },
    contents(req, res) {
      const { items, meta } = catalog.listContents(catalog.viewer(req.user.id, req.profile), req.user.id, req.valid.params.id, req.valid.query);
      ok(res, items, { meta });
    },
    listRuns(req, res) { lists.get(req.user.id, req.valid.params.id); runs(req, res, req.valid.params.id); },
    allRuns: (req, res) => runs(req, res, null),
    run(req, res) {
      const r = lists.run(req.user.id, req.valid.params.id);
      ok(res, r, { message: r.status === 'success' ? 'Lista processada com sucesso' : r.status === 'error' ? 'Falha no processamento' : 'Processamento em andamento' });
    },
  };
}
