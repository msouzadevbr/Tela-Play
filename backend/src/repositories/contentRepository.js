import { toContent } from '../models/index.js';
import { likeTerm, norm, sha256, uid } from '../utils/text.js';

// Usuário interno, dono do catálogo central. Não tem senha e ninguém entra com ele.
export const CATALOG_OWNER = 'system';

const GENRES = `(SELECT json_group_array(name) FROM (SELECT k.name FROM content_categories cc JOIN categories k ON k.id = cc.category_id
  WHERE cc.content_seq = c.seq ORDER BY cc.position)) AS genres`;
const countEpisodes = (what, name) => `CASE WHEN c.kind = 'series' THEN (SELECT ${what} FROM contents e WHERE e.parent_seq = c.seq
  AND EXISTS (SELECT 1 FROM list_contents lc JOIN lists l ON l.id = lc.list_id WHERE lc.content_seq = e.seq AND l.active = 1)) END AS ${name}`;
const ROW = `c.*, ${GENRES}, (SELECT p.id FROM contents p WHERE p.seq = c.parent_seq) AS series_id,
  ${countEpisodes('count(*)', 'episode_count')}, ${countEpisodes('count(DISTINCT e.season)', 'season_count')}`;
// Episódios aparecem dentro da série, nunca soltos nas telas.
const LISTED = "c.kind <> 'episode'";
// Ordem de exibição: temporada, episódio e, sem número, a ordem da lista.
const EPISODE_ORDER = 'coalesce(c.season, 0), coalesce(c.episode, 0), c.seq';
const SORTS = {
  recentes: 'c.added_at DESC, c.seq',
  az: 'c.search_title, c.seq',
  ano: 'c.year IS NULL, c.year DESC, c.search_title, c.seq',
};

// Condição de visibilidade: o conteúdo precisa estar em ao menos uma fonte ativa do catálogo central
// e caber na classificação do perfil. O catálogo é o mesmo para todas as contas.
// Todos os valores vão como parâmetros; só trechos fixos entram no texto do SQL.
function scope(viewer) {
  const where = [`c.owner_id = '${CATALOG_OWNER}'`], params = {};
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
    where.push(LISTED);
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
        // O nome de um episódio leva à série dele.
        titulo: "(c.search_title LIKE @q ESCAPE '\\' OR c.seq IN (SELECT e.parent_seq FROM contents e WHERE e.kind = 'episode' AND e.search_title LIKE @q ESCAPE '\\'))",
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
      return prep(`SELECT ${ROW} FROM contents c WHERE ${sql} ORDER BY ${order} LIMIT @limit OFFSET @offset`)
        .all({ ...params, limit, offset }).map((r) => toContent(r));
    },
    count(viewer, f = {}) {
      const { sql, params } = filters(viewer, f);
      return prep(`SELECT count(*) FROM contents c WHERE ${sql}`).pluck().get(params);
    },
    // Devolve { item, blocked }: "blocked" quando existe, mas está acima da classificação do perfil.
    find(viewer, id) {
      const open = scope({ ...viewer, ratings: null });
      const r = prep(`SELECT ${ROW} FROM contents c WHERE c.id = @id AND ${open.where.join(' AND ')}`).get({ ...open.params, id });
      if (!r) return { item: null, blocked: false };
      if (viewer.ratings && !viewer.ratings.includes(r.rating)) return { item: null, blocked: true };
      return { item: toContent(r), blocked: false, seq: r.seq };
    },
    seqOf: (id) => prep('SELECT seq FROM contents WHERE id = ?').pluck().get(id),
    // Endereços originais, para o repasse de vídeo e capa. Nunca saem do servidor.
    media(id) {
      const { where, params } = scope({});
      return prep(`SELECT c.kind, c.url, c.image FROM contents c WHERE c.id = @id AND ${where.join(' AND ')}`).get({ ...params, id });
    },
    // Semelhantes: mesma categoria e, de preferência, o mesmo tipo. A série do próprio episódio fica de fora.
    similar(viewer, seq, limit) {
      const { where, params } = scope(viewer);
      return prep(`WITH me AS (SELECT * FROM contents WHERE seq = @seq)
        SELECT ${ROW} FROM contents c, me WHERE ${where.join(' AND ')} AND ${LISTED} AND c.seq <> @seq AND c.seq IS NOT me.parent_seq
          AND EXISTS (SELECT 1 FROM content_categories a WHERE a.content_seq = c.seq
            AND a.category_id IN (SELECT category_id FROM content_categories WHERE content_seq = @seq))
        ORDER BY c.type = me.type DESC, c.added_at DESC, c.seq LIMIT @limit`).all({ ...params, seq, limit }).map((r) => toContent(r));
    },
    // O mesmo episódio pode vir duas vezes (dublado e legendado): o próximo é sempre o de número maior.
    nextEpisode(viewer, seq) {
      const { where, params } = scope(viewer);
      return toContent(prep(`WITH me AS (SELECT parent_seq, coalesce(season, 0) AS s, coalesce(episode, 0) AS e, episode, seq FROM contents WHERE seq = @seq)
        SELECT ${ROW} FROM contents c, me WHERE ${where.join(' AND ')} AND c.parent_seq = me.parent_seq
          AND ((coalesce(c.season, 0), coalesce(c.episode, 0)) > (me.s, me.e) OR (me.episode IS NULL AND c.episode IS NULL AND coalesce(c.season, 0) = me.s AND c.seq > me.seq))
        ORDER BY ${EPISODE_ORDER} LIMIT 1`).get({ ...params, seq }));
    },
    seasons: (seriesSeq) => prep('SELECT season, episodes FROM seasons WHERE series_seq = ? ORDER BY season IS NULL, season = 0, season').all(seriesSeq),
    // `season`: número, null (episódios sem temporada) ou undefined (todos).
    episodes(viewer, seriesSeq, season, { limit, offset }) {
      const { where, params } = scope(viewer);
      where.push('c.parent_seq = @seriesSeq');
      Object.assign(params, { seriesSeq });
      if (season !== undefined) { where.push('c.season IS @season'); params.season = season; }
      const sql = where.join(' AND ');
      return {
        total: prep(`SELECT count(*) FROM contents c WHERE ${sql}`).pluck().get(params),
        items: prep(`SELECT ${ROW} FROM contents c WHERE ${sql} ORDER BY ${EPISODE_ORDER} LIMIT @limit OFFSET @offset`).all({ ...params, limit, offset }).map((r) => toContent(r)),
      };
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
    // Totais do que está publicado ou, com listId, de uma fonte (ativa ou não).
    totals(listId) {
      const { where, params } = listId ? { where: ['x.list_id = @listId'], params: { listId } } : scope({});
      const from = listId ? 'list_contents x CROSS JOIN contents c ON c.seq = x.content_seq' : 'contents c';
      const rows = prep(`SELECT c.type, c.kind, count(*) AS n FROM ${from} WHERE ${where.join(' AND ')} GROUP BY c.type, c.kind`).all(params);
      const sum = (ok) => rows.reduce((a, r) => a + (ok(r) ? r.n : 0), 0);
      const of = (type) => sum((r) => r.type === type && r.kind !== 'series');
      return { total: sum((r) => r.kind !== 'series'), channels: of('canal'), films: of('filme'), series: sum((r) => r.kind === 'series'), episodes: of('serie'), shorts: of('curta') };
    },
    categories(viewer, type) {
      const { where, params } = scope(viewer);
      where.push(LISTED);
      if (type) { where.push('c.type = @type'); params.type = type; }
      return prep(`SELECT k.slug, min(k.name) AS name, k.section, count(DISTINCT c.seq) AS count
        FROM categories k JOIN content_categories cc ON cc.category_id = k.id JOIN contents c ON c.seq = cc.content_seq
        WHERE ${where.join(' AND ')} GROUP BY k.slug ORDER BY count DESC, k.slug`).all(params);
    },
    listCategories(listId) {
      return prep(`SELECT k.slug AS id, k.name AS label, count(*) AS count FROM list_contents lc
        JOIN contents c ON c.seq = lc.content_seq AND ${LISTED} JOIN content_categories cc ON cc.content_seq = lc.content_seq JOIN categories k ON k.id = cc.category_id
        WHERE lc.list_id = ? GROUP BY k.id ORDER BY k.name`).all(listId);
    },
    categoryName(slug) {
      return prep(`SELECT name FROM categories WHERE slug = ? AND owner_id = ?`).pluck().get(slug, CATALOG_OWNER);
    },

    // --- Gravação (usada pelo processamento de listas) ---
    // Incremental: um registro igual ao da importação anterior (mesma impressão digital) só é marcado como visto.
    saveBatch(ownerId, listId, runId, records, { firstPosition, sectionOf, now, parents = new Map() }) {
      const find = prep('SELECT seq, fingerprint FROM contents WHERE owner_id = ? AND url_key = ?');
      const rekey = prep('UPDATE OR IGNORE contents SET url_key = ? WHERE owner_id = ? AND url_key = ?');
      const up = prep(`INSERT INTO contents (id, owner_id, url_key, url, title, type, image, year, duration, rating, synopsis, external_id,
          series_title, season, episode, featured, metadata, search_title, search_cast, search_director, kind, parent_seq, fingerprint, added_at, updated_at)
        VALUES (@id, @ownerId, @urlKey, @url, @title, @type, @image, @year, @duration, @rating, @synopsis, @externalId,
          @seriesTitle, @season, @episode, @featured, @metadata, @searchTitle, @searchCast, @searchDirector, @kind, @parentSeq, @fingerprint, @addedAt, @now)
        ON CONFLICT (owner_id, url_key) DO UPDATE SET url = excluded.url, title = excluded.title, type = excluded.type, image = excluded.image,
          year = excluded.year, duration = excluded.duration, rating = excluded.rating, synopsis = excluded.synopsis, external_id = excluded.external_id,
          series_title = excluded.series_title, season = excluded.season, episode = excluded.episode, featured = excluded.featured,
          metadata = excluded.metadata, search_title = excluded.search_title, search_cast = excluded.search_cast,
          search_director = excluded.search_director, kind = excluded.kind, parent_seq = excluded.parent_seq, fingerprint = excluded.fingerprint, updated_at = excluded.updated_at
        RETURNING seq`).pluck();
      const catIns = prep('INSERT INTO categories (owner_id, slug, name, section) VALUES (?, ?, ?, ?) ON CONFLICT (owner_id, slug) DO UPDATE SET section = excluded.section RETURNING id').pluck();
      const catDel = prep('DELETE FROM content_categories WHERE content_seq = ?');
      const catLink = prep('INSERT OR IGNORE INTO content_categories VALUES (?, ?, ?)');
      const known = prep('SELECT 1 FROM list_contents WHERE list_id = ? AND content_seq = ?').pluck();
      const link = prep(`INSERT INTO list_contents VALUES (?, ?, ?, ?)
        ON CONFLICT (list_id, content_seq) DO UPDATE SET position = excluded.position, run_id = excluded.run_id`);
      const count = { added: 0, updated: 0 };
      db.transaction(() => {
        const catIds = new Map();
        records.forEach((r, i) => {
          const { oldKey, ...body } = r;
          const fingerprint = sha256(JSON.stringify(body));
          const kind = r.kind || 'title';
          let old = find.get(ownerId, r.urlKey);
          // Título gravado antes de a credencial sair da identidade.
          if (!old && oldKey && rekey.run(r.urlKey, ownerId, oldKey).changes) old = find.get(ownerId, r.urlKey);
          let seq = old?.seq;
          if (old?.fingerprint !== fingerprint) {
            const m = r.metadata;
            seq = up.get({
              id: r.id || uid(), ownerId, urlKey: r.urlKey, url: r.url, title: r.title, type: r.type, image: r.image, year: r.year, duration: r.duration,
              rating: r.rating, synopsis: r.synopsis, externalId: r.externalId, seriesTitle: r.seriesTitle, season: r.season, episode: r.episode,
              featured: r.featured ? 1 : 0, metadata: JSON.stringify(m), searchTitle: norm(r.title), searchCast: norm((m.cast || []).join(' | ')),
              searchDirector: norm((m.director || []).join(' | ')), kind, parentSeq: r.parentKey ? parents.get(r.parentKey) : null, fingerprint, addedAt: r.addedAt || now, now,
            });
            catDel.run(seq);
            r.categories.forEach((c, pos) => {
              let id = catIds.get(c.slug);
              if (!id) { id = catIns.get(ownerId, c.slug, c.name, sectionOf(c.slug)); catIds.set(c.slug, id); }
              catLink.run(seq, id, pos);
            });
          }
          if (kind === 'series') parents.set(r.urlKey, seq); // vem sempre antes dos episódios
          else if (!known.get(listId, seq)) count.added++;
          else if (old?.fingerprint !== fingerprint) count.updated++;
          link.run(listId, seq, firstPosition + i, runId);
        });
      })();
      return count;
    },
    // Quantos títulos a última execução não viu, ou seja, saíram da fonte. A série em si não conta.
    countStale: (listId, runId) => prep(`SELECT count(*) FROM list_contents lc JOIN contents c ON c.seq = lc.content_seq
      WHERE lc.list_id = ? AND lc.run_id <> ? AND c.kind <> 'series'`).pluck().get(listId, runId),
    // Remove da lista o que a última execução não viu, em lotes. Devolve quantas linhas saíram neste lote.
    pruneBatch(listId, runId, size) {
      return prep(`DELETE FROM list_contents WHERE list_id = ? AND content_seq IN
        (SELECT content_seq FROM list_contents WHERE list_id = ? AND run_id <> ? LIMIT ?)`).run(listId, listId, runId, size).changes;
    },
    // Títulos que saíram de todas as fontes somem do catálogo. Os que alguém guardou ou assistiu ficam no banco, escondidos:
    // se voltarem à fonte, Minha Lista e progresso voltam junto.
    deleteOrphansBatch(ownerId, size) {
      return prep(`DELETE FROM contents WHERE seq IN (SELECT c.seq FROM contents c WHERE c.owner_id = ?
        AND NOT EXISTS (SELECT 1 FROM list_contents lc WHERE lc.content_seq = c.seq)
        AND NOT EXISTS (SELECT 1 FROM contents e WHERE e.parent_seq = c.seq)
        AND NOT EXISTS (SELECT 1 FROM my_list m WHERE m.content_seq = c.seq) AND NOT EXISTS (SELECT 1 FROM watch_progress w WHERE w.content_seq = c.seq) LIMIT ?)`).run(ownerId, size).changes;
    },
    deleteEmptyCategories(ownerId) {
      prep(`DELETE FROM categories WHERE owner_id = ? AND NOT EXISTS (SELECT 1 FROM content_categories cc WHERE cc.category_id = categories.id)`).run(ownerId);
    },
    countInList: (listId) => prep("SELECT count(*) FROM list_contents lc JOIN contents c ON c.seq = lc.content_seq WHERE lc.list_id = ? AND c.kind <> 'series'").pluck().get(listId),
  };
}
