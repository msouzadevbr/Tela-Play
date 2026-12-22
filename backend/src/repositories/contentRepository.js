import { toContent } from '../models/index.js';
import { likeTerm, norm, uid } from '../utils/text.js';

export const SYSTEM_USER = 'system';

const GENRES = `(SELECT json_group_array(name) FROM (SELECT k.name FROM content_categories cc JOIN categories k ON k.id = cc.category_id
  WHERE cc.content_seq = c.seq ORDER BY cc.position)) AS genres`;
const SORTS = {
  recentes: 'c.added_at DESC, c.seq',
  az: 'c.search_title, c.seq',
  ano: 'c.year IS NULL, c.year DESC, c.search_title, c.seq',
};

// Condição de visibilidade: o conteúdo precisa estar em ao menos uma lista ativa do usuário
// (ou do catálogo de demonstração, quando ligado) e caber na classificação do perfil.
// Todos os valores vão como parâmetros; só trechos fixos entram no texto do SQL.
function scope(viewer) {
  const where = [], params = { uid: viewer.userId };
  where.push(viewer.demo ? "c.owner_id IN (@uid, 'system')" : 'c.owner_id = @uid');
  where.push('EXISTS (SELECT 1 FROM list_contents lc JOIN lists l ON l.id = lc.list_id WHERE lc.content_seq = c.seq AND l.active = 1)');
  addRatings(where, params, viewer.ratings);
  return { where, params };
}
function addRatings(where, params, ratings) {
  if (!ratings) return;
  where.push(`c.rating IN (${ratings.map((r, i) => { params['r' + i] = r; return '@r' + i; }).join(', ')})`);
}
const IN_CATEGORY = (cond) => `c.seq IN (SELECT cc.content_seq FROM categories k CROSS JOIN content_categories cc ON cc.category_id = k.id WHERE ${cond})`;

export function contentRepository(db) {
  const cache = new Map();
  const prep = (sql) => { let s = cache.get(sql); if (!s) { if (cache.size > 300) cache.clear(); s = db.prepare(sql); cache.set(sql, s); } return s; };

  function filters(viewer, f) {
    let base;
    if (f.listId) {
      // Gerenciamento: mostra os itens da lista mesmo inativa. A posse da lista é conferida no serviço.
      base = { where: ['EXISTS (SELECT 1 FROM list_contents lc WHERE lc.list_id = @listId AND lc.content_seq = c.seq)'], params: { listId: f.listId } };
      addRatings(base.where, base.params, viewer.ratings);
    } else base = scope(viewer);
    const { where, params } = base;
    if (f.type) { where.push('c.type = @type'); params.type = f.type; }
    if (f.featured) where.push('c.featured = 1');
    if (f.category) {
      const s = f.category; // { type?, section?, slug?, freeFilms? }
      const or = [];
      if (s.type) { or.push('c.type = @catType'); params.catType = s.type; }
      if (s.section) { or.push(IN_CATEGORY('k.section = @section')); params.section = s.section; }
      if (s.slug) { or.push(IN_CATEGORY('k.slug = @slug')); params.slug = s.slug; }
      if (s.freeFilms) or.push("(c.type = 'filme' AND c.rating = 'L')");
      where.push(`(${or.join(' OR ')})`);
    }
    if (f.q) {
      params.q = likeTerm(f.q);
      const by = {
        titulo: "c.search_title LIKE @q ESCAPE '\\'",
        ator: "c.search_cast LIKE @q ESCAPE '\\'",
        diretor: "c.search_director LIKE @q ESCAPE '\\'",
        genero: IN_CATEGORY("replace(k.slug, '-', ' ') LIKE @qSlug ESCAPE '\\'"),
        ano: "CAST(c.year AS TEXT) LIKE @q ESCAPE '\\'",
      };
      const field = by[f.field] ? f.field : 'todos';
      if (field === 'todos' || field === 'genero') params.qSlug = likeTerm(norm(f.q).replace(/[^\p{L}\p{N}]+/gu, ' '));
      if (field === 'genero' && params.qSlug === '%%') where.push('0');
      // O campo que não é usado não pode sobrar nos parâmetros nomeados.
      if (field === 'genero') delete params.q;
      where.push(field === 'todos' ? `(${Object.entries(by).filter(([k]) => k !== 'genero' || params.qSlug !== '%%').map(([, v]) => v).join(' OR ')})` : by[field]);
    }
    return { sql: where.join(' AND '), params };
  }

  return {
    search(viewer, f = {}, { sort = 'recentes', limit = 40, offset = 0 } = {}) {
      const { sql, params } = filters(viewer, f);
      const order = f.listId && sort === 'recentes'
        ? '(SELECT position FROM list_contents lc WHERE lc.list_id = @listId AND lc.content_seq = c.seq)' : SORTS[sort] || SORTS.recentes;
      return prep(`SELECT c.*, ${GENRES} FROM contents c WHERE ${sql} ORDER BY ${order} LIMIT @limit OFFSET @offset`)
        .all({ ...params, limit, offset }).map((r) => toContent(r));
    },
    count(viewer, f = {}) {
      const { sql, params } = filters(viewer, f);
      return prep(`SELECT count(*) FROM contents c WHERE ${sql}`).pluck().get(params);
    },
    // Devolve { item, blocked }: "blocked" quando existe, mas está acima da classificação do perfil.
    find(viewer, id) {
      const open = scope({ ...viewer, ratings: null });
      const r = prep(`SELECT c.*, ${GENRES} FROM contents c WHERE c.id = @id AND ${open.where.join(' AND ')}`).get({ ...open.params, id });
      if (!r) return { item: null, blocked: false };
      if (viewer.ratings && !viewer.ratings.includes(r.rating)) return { item: null, blocked: true };
      return { item: toContent(r, { withSource: true }), blocked: false, seq: r.seq };
    },
    // Semelhantes: mesma série primeiro; depois, mesma categoria e tipo.
    similar(viewer, seq, limit) {
      const { where, params } = scope(viewer);
      return prep(`WITH me AS (SELECT * FROM contents WHERE seq = @seq)
        SELECT c.*, ${GENRES} FROM contents c, me WHERE ${where.join(' AND ')} AND c.seq <> @seq AND (
          (me.series_title IS NOT NULL AND c.series_title = me.series_title)
          OR EXISTS (SELECT 1 FROM content_categories a WHERE a.content_seq = c.seq
            AND a.category_id IN (SELECT category_id FROM content_categories WHERE content_seq = @seq)))
        ORDER BY (me.series_title IS NOT NULL AND c.series_title IS me.series_title) DESC, c.type = me.type DESC, c.season, c.episode, c.added_at DESC, c.seq
        LIMIT @limit`).all({ ...params, seq, limit }).map((r) => toContent(r));
    },
    nextEpisode(viewer, item) {
      if (!item.seriesTitle || item.episode === null) return null;
      const { where, params } = scope(viewer);
      return toContent(prep(`SELECT c.*, ${GENRES} FROM contents c WHERE ${where.join(' AND ')} AND c.series_title = @series
        AND (coalesce(c.season, 1), c.episode) > (@season, @episode) ORDER BY coalesce(c.season, 1), c.episode, c.seq LIMIT 1`)
        .get({ ...params, series: item.seriesTitle, season: item.season ?? 1, episode: item.episode }));
    },
    titles(viewer, q, limit) {
      const { sql, params } = filters(viewer, { q, field: 'titulo' });
      return prep(`SELECT DISTINCT c.title FROM contents c WHERE ${sql} LIMIT @limit`).pluck().all({ ...params, limit });
    },
    people(viewer, q, limit) {
      const { where, params } = scope(viewer);
      return prep(`SELECT DISTINCT j.value AS name FROM contents c, json_each(json_array(json_extract(c.metadata, '$.cast'), json_extract(c.metadata, '$.director'))) g, json_each(g.value) j
        WHERE ${where.join(' AND ')} AND (c.search_cast LIKE @q ESCAPE '\\' OR c.search_director LIKE @q ESCAPE '\\') LIMIT @limit`).pluck()
        .all({ ...params, q: likeTerm(q), limit });
    },
    countByType(viewer) {
      const { where, params } = scope(viewer);
      return Object.fromEntries(prep(`SELECT c.type, count(*) AS n FROM contents c WHERE ${where.join(' AND ')} GROUP BY c.type`).all(params).map((r) => [r.type, r.n]));
    },
    categories(viewer, type) {
      const { where, params } = scope(viewer);
      if (type) { where.push('c.type = @type'); params.type = type; }
      return prep(`SELECT k.slug, min(k.name) AS name, k.section, count(DISTINCT c.seq) AS count
        FROM categories k JOIN content_categories cc ON cc.category_id = k.id JOIN contents c ON c.seq = cc.content_seq
        WHERE ${where.join(' AND ')} GROUP BY k.slug ORDER BY count DESC, k.slug`).all(params);
    },
    listCategories(listId) {
      return prep(`SELECT k.slug AS id, k.name AS label, count(*) AS count FROM list_contents lc
        JOIN content_categories cc ON cc.content_seq = lc.content_seq JOIN categories k ON k.id = cc.category_id
        WHERE lc.list_id = ? GROUP BY k.id ORDER BY k.name`).all(listId);
    },
    categoryName(viewer, slug) {
      return prep(`SELECT name FROM categories WHERE slug = ? AND owner_id IN (?, ?) LIMIT 1`).pluck().get(slug, viewer.userId, viewer.demo ? SYSTEM_USER : viewer.userId);
    },

    // --- Gravação (usada pelo processamento de listas) ---
    saveBatch(ownerId, listId, runId, records, { firstPosition, sectionOf, now }) {
      const up = prep(`INSERT INTO contents (id, owner_id, url_key, url, title, type, image, year, duration, rating, synopsis, external_id,
          series_title, season, episode, featured, metadata, search_title, search_cast, search_director, added_at, updated_at)
        VALUES (@id, @ownerId, @urlKey, @url, @title, @type, @image, @year, @duration, @rating, @synopsis, @externalId,
          @seriesTitle, @season, @episode, @featured, @metadata, @searchTitle, @searchCast, @searchDirector, @addedAt, @now)
        ON CONFLICT (owner_id, url_key) DO UPDATE SET url = excluded.url, title = excluded.title, type = excluded.type, image = excluded.image,
          year = excluded.year, duration = excluded.duration, rating = excluded.rating, synopsis = excluded.synopsis, external_id = excluded.external_id,
          series_title = excluded.series_title, season = excluded.season, episode = excluded.episode, featured = excluded.featured,
          metadata = excluded.metadata, search_title = excluded.search_title, search_cast = excluded.search_cast,
          search_director = excluded.search_director, updated_at = excluded.updated_at
        RETURNING seq`).pluck();
      const catIns = prep('INSERT INTO categories (owner_id, slug, name, section) VALUES (?, ?, ?, ?) ON CONFLICT (owner_id, slug) DO UPDATE SET section = excluded.section RETURNING id').pluck();
      const catDel = prep('DELETE FROM content_categories WHERE content_seq = ?');
      const catLink = prep('INSERT OR IGNORE INTO content_categories VALUES (?, ?, ?)');
      const known = prep('SELECT 1 FROM list_contents WHERE list_id = ? AND content_seq = ?').pluck();
      const link = prep(`INSERT INTO list_contents VALUES (?, ?, ?, ?)
        ON CONFLICT (list_id, content_seq) DO UPDATE SET position = excluded.position, run_id = excluded.run_id`);
      let added = 0;
      db.transaction(() => {
        const catIds = new Map();
        records.forEach((r, i) => {
          const m = r.metadata;
          const seq = up.get({
            id: r.id || uid(), ownerId, urlKey: r.urlKey, url: r.url, title: r.title, type: r.type, image: r.image, year: r.year, duration: r.duration,
            rating: r.rating, synopsis: r.synopsis, externalId: r.externalId, seriesTitle: r.seriesTitle, season: r.season, episode: r.episode,
            featured: r.featured ? 1 : 0, metadata: JSON.stringify(m), searchTitle: norm(r.title), searchCast: norm((m.cast || []).join(' | ')),
            searchDirector: norm((m.director || []).join(' | ')), addedAt: r.addedAt || now, now,
          });
          catDel.run(seq);
          r.categories.forEach((c, pos) => {
            let id = catIds.get(c.slug);
            if (!id) { id = catIns.get(ownerId, c.slug, c.name, sectionOf(c.slug)); catIds.set(c.slug, id); }
            catLink.run(seq, id, pos);
          });
          if (!known.get(listId, seq)) added++;
          link.run(listId, seq, firstPosition + i, runId);
        });
      })();
      return added;
    },
    // Remove da lista o que a última execução não viu, em lotes. Devolve quantos saíram neste lote.
    pruneBatch(listId, runId, size) {
      return prep(`DELETE FROM list_contents WHERE list_id = ? AND content_seq IN
        (SELECT content_seq FROM list_contents WHERE list_id = ? AND run_id <> ? LIMIT ?)`).run(listId, listId, runId, size).changes;
    },
    deleteOrphansBatch(ownerId, size) {
      return prep(`DELETE FROM contents WHERE seq IN (SELECT c.seq FROM contents c WHERE c.owner_id = ?
        AND NOT EXISTS (SELECT 1 FROM list_contents lc WHERE lc.content_seq = c.seq) LIMIT ?)`).run(ownerId, size).changes;
    },
    deleteEmptyCategories(ownerId) {
      prep(`DELETE FROM categories WHERE owner_id = ? AND NOT EXISTS (SELECT 1 FROM content_categories cc WHERE cc.category_id = categories.id)`).run(ownerId);
    },
    countInList: (listId) => prep('SELECT count(*) FROM list_contents WHERE list_id = ?').pluck().get(listId),
  };
}
