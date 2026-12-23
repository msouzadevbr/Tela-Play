import { ok } from '../utils/respond.js';

export function catalogController({ catalog, stream, health }) {
  const v = (req) => catalog.viewer(req.profile);
  const list = (res, { items, meta }) => ok(res, items, { meta });
  return {
    home: (req, res) => ok(res, catalog.home(v(req), req.profile)),
    search: (req, res) => list(res, catalog.search(v(req), req.valid.query)),
    movies: (req, res) => list(res, catalog.search(v(req), { ...req.valid.query, type: 'filme' })),
    series: (req, res) => list(res, catalog.search(v(req), { ...req.valid.query, type: 'serie' })),
    liveTv: (req, res) => list(res, catalog.search(v(req), { ...req.valid.query, type: 'canal' })),
    seasons: (req, res) => ok(res, catalog.seasons(v(req), req.valid.params.id)),
    episodes: (req, res) => list(res, catalog.episodes(v(req), req.valid.params.id, req.valid.query)),
    episode: (req, res) => ok(res, catalog.episode(v(req), req.valid.params.id)),
    player: async (req, res) => ok(res, await stream.playback(catalog.find(v(req), req.valid.params.id).item)),
    suggestions: (req, res) => ok(res, catalog.suggestions(v(req), req.valid.query.q)),
    get: (req, res) => ok(res, catalog.find(v(req), req.valid.params.id).item),
    similar: (req, res) => ok(res, catalog.similar(v(req), req.valid.params.id)),
    next: (req, res) => ok(res, catalog.next(v(req), req.valid.params.id)),
    categories: (req, res) => ok(res, catalog.categories(v(req), req.valid.query.type)),
    category: (req, res) => ok(res, catalog.category(v(req), req.valid.params.id)),
    version: (req, res) => ok(res, { version: catalog.version() }),
    play: (req, res) => stream.play(req, res, req.valid.params.id),
    part: (req, res) => stream.part(req, res, req.valid.params.id, req.valid.params.token),
    image: (req, res) => stream.image(req, res, req.valid.params.id),
    health(req, res) { const h = health(); ok(res, h, { status: h.database === 'ok' ? 200 : 503 }); },
  };
}
