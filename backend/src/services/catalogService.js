// Consultas do catálogo central, sempre do ponto de vista de um perfil (classificação indicativa).
import { AppError, notFound } from '../utils/errors.js';
import { norm } from '../utils/text.js';
import { CATALOG_OWNER } from '../repositories/contentRepository.js';
import { allowedRatings } from '../utils/ratings.js';
import { SECTIONS, categoryFilter } from './sections.js';

const ROW = 20;

export function catalogService({ contents, lists, accounts, library, cache }) {
  const viewer = (profile) => ({ ratings: allowedRatings(profile?.maxRating) });

  function find(v, id) {
    const r = contents.find(v, id);
    if (r.blocked) throw new AppError(403, 'CLASSIFICACAO_BLOQUEADA', 'A classificação deste título está acima do limite do perfil.');
    if (!r.item) throw notFound('Título não encontrado.');
    return r;
  }

  function series(v, id) {
    const r = find(v, id);
    if (r.item.kind !== 'series') throw notFound('Série não encontrada.');
    return r;
  }

  // Parte da tela inicial que é igual para todos os perfis com a mesma classificação.
  function rows(v) {
    const row = (f, limit = ROW) => contents.search(v, f, { limit });
    const recent = row({}, 10);
    const featured = row({ featured: true }, 8);
    return {
      hero: featured.length ? featured : recent.filter((c) => c.image).slice(0, 5).concat(recent.filter((c) => !c.image)).slice(0, 5),
      featured, recent,
      channels: row({ type: 'canal' }), films: row({ type: 'filme' }), series: row({ type: 'serie' }),
      cars: row({ category: categoryFilter('automoveis') }), shorts: row({ type: 'curta' }),
    };
  }

  const service = {
    viewer,
    find,
    version: () => cache.version(),
    home(v, profile) {
      const last = profile && library.progress(profile.id)[0];
      const seed = last && contents.find(v, last.id);
      const similar = seed?.item ? contents.similar(v, seed.seq, ROW) : [];
      return { ...cache.get(['home', v], () => rows(v)), because: similar.length ? { seed: { id: seed.item.id, title: seed.item.seriesTitle || seed.item.title }, items: similar } : null };
    },
    search(v, { q, field, category, type, sort, page, limit }) {
      const f = { q, field, type, category: category ? categoryFilter(category) : undefined };
      const total = cache.get(['count', v, f], () => contents.count(v, f));
      const items = cache.get(['search', v, f, sort, page, limit], () => contents.search(v, f, { sort, limit, offset: (page - 1) * limit }));
      return { items, meta: { total, page, limit, pages: Math.ceil(total / limit) } };
    },
    // Só o administrador consulta uma fonte isolada.
    listContents(v, listId, { q, category, sort, page, limit }) {
      if (!lists.find(listId, CATALOG_OWNER)) throw notFound('Fonte não encontrada.');
      const f = { listId, q, category: category ? { slug: category } : undefined };
      const total = contents.count(v, f);
      return { items: contents.search(v, f, { sort, limit, offset: (page - 1) * limit }), meta: { total, page, limit, pages: Math.ceil(total / limit) } };
    },
    similar(v, id, limit = ROW) { return contents.similar(v, find(v, id).seq, limit); },
    // Série: temporadas e episódios na ordem de exibição.
    seasons(v, id) { return contents.seasons(series(v, id).seq); },
    episodes(v, id, { season, page, limit }) {
      const { items, total } = contents.episodes(v, series(v, id).seq, season === 'sem' ? null : season, { limit, offset: (page - 1) * limit });
      return { items, meta: { total, page, limit, pages: Math.ceil(total / limit) } };
    },
    episode(v, id) {
      const { item, seq } = find(v, id);
      if (item.kind !== 'episode') throw notFound('Episódio não encontrado.');
      return { ...item, series: contents.find(v, item.seriesId).item, next: contents.nextEpisode(v, seq) };
    },
    // Próximo a reproduzir: episódio seguinte; em filmes, um semelhante do mesmo tipo. Canais não têm próximo.
    next(v, id) {
      const { item, seq } = find(v, id);
      if (item.type === 'canal') return null;
      if (item.kind === 'episode') return contents.nextEpisode(v, seq);
      if (item.kind === 'series') return null;
      return contents.similar(v, seq, ROW).find((c) => c.type === item.type) || contents.search(v, { type: item.type }, { limit: 2 }).find((c) => c.id !== item.id) || null;
    },
    // Com `type`, devolve só os grupos das listas daquele tipo (filtro da tela Ao Vivo).
    categories(v, type) {
      return cache.get(['categories', v, type], () => service.readCategories(v, type));
    },
    readCategories(v, type) {
      const rows = contents.categories(v, type);
      if (type) return rows.map((r) => ({ id: r.slug, label: r.name, fixed: false, count: r.count, section: r.section }));
      const fixed = SECTIONS.map((s) => ({ id: s.id, label: s.label, fixed: true, count: contents.count(v, { category: categoryFilter(s.id) }) }));
      const labels = new Set(SECTIONS.flatMap((s) => [s.id, norm(s.label)]));
      return [...fixed, ...rows.filter((r) => !labels.has(r.slug) && !labels.has(norm(r.name))).map((r) => ({ id: r.slug, label: r.name, fixed: false, count: r.count, section: r.section }))];
    },
    category(v, id) {
      const s = SECTIONS.find((x) => x.id === id);
      const label = s?.label ?? contents.categoryName(id);
      if (!label) throw notFound('Categoria não encontrada.');
      return { id, label, fixed: !!s };
    },
    suggestions(v, q) {
      const t = norm(q);
      const found = [...contents.titles(v, q, 6), ...contents.people(v, q, 40), ...service.categories(v).filter((c) => c.count).map((c) => c.label)];
      return [...new Set(found.filter((s) => norm(s).includes(t) && norm(s) !== t))].slice(0, 6);
    },
    // Painel do administrador.
    totals: (listId) => cache.get(['totals', listId], () => contents.totals(listId)),
    overview: () => ({ contents: service.totals(), clients: accounts.clientTotals() }),
  };
  return service;
}
