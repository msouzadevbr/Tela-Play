import { ok } from '../utils/respond.js';

export function catalogController({ catalog, health }) {
  const v = (req) => catalog.viewer(req.user.id, req.profile);
  return {
    home: (req, res) => ok(res, catalog.home(v(req), req.profile)),
    search(req, res) { const { items, meta } = catalog.search(v(req), req.valid.query); ok(res, items, { meta }); },
    suggestions: (req, res) => ok(res, catalog.suggestions(v(req), req.valid.query.q)),
    get: (req, res) => ok(res, catalog.find(v(req), req.valid.params.id).item),
    similar: (req, res) => ok(res, catalog.similar(v(req), req.valid.params.id)),
    next: (req, res) => ok(res, catalog.next(v(req), req.valid.params.id)),
    categories: (req, res) => ok(res, catalog.categories(v(req), req.valid.query.type)),
    category: (req, res) => ok(res, catalog.category(v(req), req.valid.params.id)),
    stats: (req, res) => ok(res, catalog.stats(req.user.id, v(req))),
    health(req, res) { const h = health(); ok(res, h, { status: h.database === 'ok' ? 200 : 503 }); },
  };
}
