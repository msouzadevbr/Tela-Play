// Fontes do catálogo: só o administrador chega aqui (ver requireAdmin nas rotas).
import { ok } from '../utils/respond.js';

export function listController({ lists, catalog }) {
  const page = (req) => { const { page: p, limit } = req.valid.query; return { page: p, limit, offset: (p - 1) * limit }; };
  const runs = (req, res, listId) => {
    const { page: p, limit, offset } = page(req);
    const { items, total } = lists.runs(listId, { limit, offset });
    ok(res, items, { meta: { total, page: p, limit, pages: Math.ceil(total / limit) } });
  };
  // 202: o pedido foi aceito e a importação segue em segundo plano (acompanhe em /admin/imports/:id).
  const accepted = (res, data, message) => { res.setHeader('Location', `/api/admin/imports/${data.run.id}`); ok(res, data, { status: 202, message }); };
  const withTotals = (l) => l && { ...l, totals: catalog.totals(l.id) };
  const current = (data) => ({ ...data, source: withTotals(data.source) });
  return {
    overview: (req, res) => ok(res, { ...current(lists.current()), ...catalog.overview() }),
    settings: (req, res) => ok(res, lists.settings()),
    updateSettings: (req, res) => ok(res, lists.updateSettings(req.valid.body), { message: 'Configurações salvas' }),
    // Fonte única
    source: (req, res) => ok(res, current(lists.current())),
    save(req, res) {
      const data = current(lists.save(req.valid.body, req.profile?.id));
      if (data.run) accepted(res, data, 'Fonte definida; importação iniciada'); else ok(res, data, { message: 'Fonte atualizada' });
    },
    check: async (req, res) => ok(res, await lists.check(req.valid.body.url)),
    sync: (req, res) => accepted(res, lists.sync(req.profile?.id), 'Sincronização iniciada'),
    // Fontes guardadas, a atual inclusive
    all: (req, res) => ok(res, lists.list().map(withTotals)),
    get: (req, res) => ok(res, { ...withTotals(lists.get(req.valid.params.id)), categories: lists.categories(req.valid.params.id) }),
    update: (req, res) => ok(res, lists.setActive(req.valid.params.id, req.valid.body.active), { message: 'Fonte atualizada' }),
    async remove(req, res) { await lists.remove(req.valid.params.id); ok(res, null, { message: 'Fonte removida' }); },
    contents(req, res) {
      const { items, meta } = catalog.listContents(catalog.viewer(null), req.valid.params.id, req.valid.query);
      ok(res, items, { meta });
    },
    listRuns(req, res) { lists.get(req.valid.params.id); runs(req, res, req.valid.params.id); },
    allRuns: (req, res) => runs(req, res, null),
    run(req, res) {
      const r = lists.run(req.valid.params.id);
      ok(res, r, { message: r.status === 'success' ? 'Fonte processada com sucesso' : r.status === 'error' ? 'Falha no processamento' : 'Processamento em andamento' });
    },
  };
}
