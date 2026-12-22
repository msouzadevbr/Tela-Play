// Consultas do catálogo, sempre do ponto de vista de um usuário + perfil.
import { AppError, notFound } from '../utils/errors.js';
import { norm } from '../utils/text.js';
import { allowedRatings } from '../utils/ratings.js';
import { SECTIONS, categoryFilter } from './sections.js';

const ROW = 20;

export function catalogService({ contents, lists, accounts, library }) {
  const viewer = (userId, profile) => ({ userId, demo: accounts.settings(userId).showDemoCatalog, ratings: allowedRatings(profile?.maxRating) });

  function find(v, id) {
    const r = contents.find(v, id);
    if (r.blocked) throw new AppError(403, 'CLASSIFICACAO_BLOQUEADA', 'A classificação deste título está acima do limite do perfil.');
    if (!r.item) throw notFound('Título não encontrado.');
    return r;
  }

  const service = {
    viewer,
    find,
    home(v, profile) {
      const row = (f, limit = ROW) => contents.search(v, f, { limit });
      const last = profile && library.progress(profile.id)[0];
      const seed = last && contents.find(v, last.id);
      const similar = seed?.item ? contents.similar(v, seed.seq, ROW) : [];
      const recent = row({}, 10);
      const featured = row({ featured: true }, 8);
      return {
        hero: featured.length ? featured : recent.filter((c) => c.image).slice(0, 5).concat(recent.filter((c) => !c.image)).slice(0, 5),
        featured, recent,
        channels: row({ type: 'canal' }), films: row({ type: 'filme' }), series: row({ type: 'serie' }),
        cars: row({ category: categoryFilter('automoveis') }), shorts: row({ type: 'curta' }),
        because: similar.length ? { seed: { id: seed.item.id, title: seed.item.title }, items: similar } : null,
      };
    },
    search(v, { q, field, category, type, sort, page, limit }) {
      const f = { q, field, type, category: category ? categoryFilter(category) : undefined };
      const total = contents.count(v, f);
      const items = contents.search(v, f, { sort, limit, offset: (page - 1) * limit });
      return { items, meta: { total, page, limit, pages: Math.ceil(total / limit) } };
    },
    listContents(v, userId, listId, { q, category, sort, page, limit }) {
      if (!lists.find(listId, userId)) throw notFound('Lista não encontrada.');
      const f = { listId, q, category: category ? { slug: category } : undefined };
      const total = contents.count(v, f);
      return { items: contents.search(v, f, { sort, limit, offset: (page - 1) * limit }), meta: { total, page, limit, pages: Math.ceil(total / limit) } };
    },
    similar(v, id, limit = ROW) { return contents.similar(v, find(v, id).seq, limit); },
    // Próximo a reproduzir: episódio seguinte; em filmes, um semelhante do mesmo tipo. Canais não têm próximo.
    next(v, id) {
      const { item, seq } = find(v, id);
      if (item.type === 'canal') return null;
      if (item.seriesTitle) return contents.nextEpisode(v, item);
      return contents.similar(v, seq, ROW).find((c) => c.type === item.type) || contents.search(v, { type: item.type }, { limit: 2 }).find((c) => c.id !== item.id) || null;
    },
    // Com `type`, devolve só os grupos das listas daquele tipo (filtro da tela Ao Vivo).
    categories(v, type) {
      const rows = contents.categories(v, type);
      if (type) return rows.map((r) => ({ id: r.slug, label: r.name, fixed: false, count: r.count, section: r.section }));
      const fixed = SECTIONS.map((s) => ({ id: s.id, label: s.label, fixed: true, count: contents.count(v, { category: categoryFilter(s.id) }) }));
      const labels = new Set(SECTIONS.flatMap((s) => [s.id, norm(s.label)]));
      return [...fixed, ...rows.filter((r) => !labels.has(r.slug) && !labels.has(norm(r.name))).map((r) => ({ id: r.slug, label: r.name, fixed: false, count: r.count, section: r.section }))];
    },
    category(v, id) {
      const s = SECTIONS.find((x) => x.id === id);
      const label = s?.label ?? contents.categoryName(v, id);
      if (!label) throw notFound('Categoria não encontrada.');
      return { id, label, fixed: !!s };
    },
    suggestions(v, q) {
      const t = norm(q);
      const found = [...contents.titles(v, q, 6), ...contents.people(v, q, 40), ...contents.categories(v).map((c) => c.name)];
      return [...new Set(found.filter((s) => norm(s).includes(t) && norm(s) !== t))].slice(0, 6);
    },
    stats(userId, v) {
      const byType = contents.countByType({ ...v, demo: false, ratings: null });
      return {
        lists: lists.stats(userId),
        contents: { total: Object.values(byType).reduce((a, b) => a + b, 0), channels: byType.canal || 0, films: byType.filme || 0, series: byType.serie || 0, shorts: byType.curta || 0 },
      };
    },
  };
  return service;
}
