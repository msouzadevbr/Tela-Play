import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import request from 'supertest';
import { loadConfig } from '../src/config/env.js';
import { TEST_ACCOUNT, TEST_ADMIN } from '../../database/seeds/test-account.js';
import { ensureSystemAccounts } from '../src/services/systemAccounts.js';
import { M3U, setup, source } from './helpers.js';

const titles = (r) => r.body.data.map((c) => c.title);
const err = (r, status, code) => assert.deepEqual([r.status, r.body.success, r.body.error?.code], [status, false, code], JSON.stringify(r.body));

test('contas: login, sessões e senha', async (t) => {
  const s = setup(); t.after(s.close);
  const u = await s.user();
  assert.equal(JSON.stringify((await u.agent.get('/api/me')).body).includes('hash'), false);
  err(await request(s.app).post('/api/auth/login').send({ login: u.email, password: 'errada-123' }), 401, 'CREDENCIAIS_INVALIDAS');
  err(await request(s.app).post('/api/auth/login').send({ login: 'system@invalid', password: '!' }), 401, 'CREDENCIAIS_INVALIDAS');
  err(await request(s.app).get('/api/catalog'), 401, 'NAO_AUTENTICADO');
  const other = request.agent(s.app);
  const login = await other.post('/api/auth/login').send({ login: u.email.toUpperCase(), password: 'senha-forte' });
  assert.match(login.headers['set-cookie'][0], /HttpOnly.*SameSite=Lax/i);
  assert.equal((await u.agent.get('/api/me/sessions')).body.data.length, 2);
  err(await u.agent.put('/api/me/password').send({ current: 'nao-e-essa', next: 'nova-senha-1' }), 400, 'SENHA_INCORRETA');
  assert.equal((await u.agent.put('/api/me/password').send({ current: 'senha-forte', next: 'nova-senha-1' })).status, 200);
  assert.equal((await other.get('/api/me')).status, 401); // trocar a senha derruba as outras sessões
  assert.equal((await u.agent.get('/api/me')).status, 200);
  await u.agent.post('/api/auth/logout');
  assert.equal((await u.agent.get('/api/me')).status, 401);
});

test('importação: processamento, consultas, filtros e fonte desligada', async (t) => {
  const s = setup(); t.after(s.close);
  const { agent, profile } = await s.user('admin');
  const run = await s.publish(agent);
  assert.deepEqual([run.status, run.total, run.processed, run.duplicated, run.rejected, run.stored], ['success', 10, 6, 1, 3, 6]);
  assert.deepEqual([run.added, run.updated, run.removed, run.durationMs >= 0], [6, 0, 0, true]);
  assert.equal(run.issues.length, 4);
  const id = run.listId;
  const list = (await agent.get(`/api/admin/sources/${id}`)).body.data;
  assert.deepEqual([list.origin, list.status, list.itemCount, list.categories.length], ['link', 'ready', 6, 5]);
  assert.match((await agent.get(`/api/profiles/${profile.id}/notifications`)).body.data[0].title, /atualizada/);

  const get = (q) => agent.get('/api/catalog').query(q);
  assert.deepEqual(titles(await get({ q: 'lagrimas' })), ['Aço e Lágrimas (2012) 4K']);
  assert.equal((await get({ q: '%' })).body.meta.total, 0); // curinga do SQL é texto comum
  assert.equal((await get({ q: "' OR 1=1 --" })).body.meta.total, 0);
  assert.equal((await get({ q: 'esportes', field: 'genero' })).body.meta.total, 1);
  assert.equal((await get({ q: '2008', field: 'ano' })).body.meta.total, 1);
  assert.equal((await get({ q: 'x', field: 'ator' })).body.meta.total, 0);
  assert.equal((await get({ q: '!!', field: 'genero' })).body.meta.total, 0);
  assert.equal((await get({ type: 'canal' })).body.meta.total, 2);
  assert.equal((await get({ category: 'series' })).body.meta.total, 1);
  assert.equal((await get({ category: 'esportes' })).body.meta.total, 1);
  assert.equal((await get({ category: 'canais-educacao' })).body.meta.total, 1);
  assert.equal((await get({ category: 'nada' })).body.meta.total, 0);
  const pg = await get({ limit: 3, page: 2, sort: 'az' });
  assert.deepEqual([pg.body.data.length, pg.body.meta.total, pg.body.meta.pages], [2, 5, 2]);
  err(await get({ limit: 1000 }), 400, 'DADOS_INVALIDOS');
  assert.equal(JSON.stringify(pg.body).includes('exemplo.com/live'), false); // listagem não expõe o endereço do vídeo

  assert.deepEqual(titles(await agent.get('/api/catalog/movies?sort=az')), ['Aço e Lágrimas (2012) 4K', 'O Coelho Gigante (2008)']);
  assert.deepEqual(titles(await agent.get('/api/catalog/series')), ['Vila Nova']);
  assert.deepEqual(titles(await agent.get('/api/catalog/live-tv?q=esporte')), ['Esporte Um']);
  assert.deepEqual(titles(await agent.get('/api/search?q=coelho')), ['O Coelho Gigante (2008)']);
  err(await agent.get('/api/catalog/nao-existe'), 404, 'NAO_ENCONTRADO');
  assert.deepEqual((await agent.get('/api/search/suggestions').query({ q: 'vila' })).body.data, ['Vila Nova']);
  const cats = (await agent.get('/api/catalog/categories')).body.data;
  assert.equal(cats.find((c) => c.id === 'filmes').count, 2);
  assert.deepEqual(cats.filter((c) => c.label === 'Séries').map((c) => c.count), [1]);
  assert.equal((await agent.get('/api/catalog/categories/canais-educacao')).body.data.label, 'Canais | Educação');
  const home = (await agent.get('/api/catalog/home')).body.data;
  assert.deepEqual([home.channels.length, home.films.length, home.series.length, home.featured.length], [2, 2, 1, 0]);
  assert.deepEqual((await agent.get('/api/admin/overview')).body.data.contents, { total: 6, channels: 2, films: 2, series: 1, episodes: 2, shorts: 0 });
  assert.deepEqual(titles(await agent.get(`/api/admin/sources/${id}/contents`).query({ q: 'esporte' })), ['Esporte Um']);

  // Fonte desligada some do catálogo, mas continua guardada.
  assert.equal((await agent.patch(`/api/admin/sources/${id}`).send({ active: false })).body.data.active, false);
  assert.equal((await get({})).body.meta.total, 0);
  assert.equal((await agent.get(`/api/admin/sources/${id}/contents`)).body.meta.total, 5);
  err(await agent.post('/api/admin/source/sync'), 404, 'NAO_ENCONTRADO');
  err(await agent.patch(`/api/admin/sources/${id}`).send({}), 400, 'DADOS_INVALIDOS');

  assert.equal((await agent.delete(`/api/admin/sources/${id}`)).status, 200);
  err(await agent.get(`/api/admin/sources/${id}`), 404, 'NAO_ENCONTRADO');
  assert.deepEqual(s.db.prepare("SELECT (SELECT count(*) FROM contents WHERE url_key NOT LIKE 'demo:%') a, (SELECT count(*) FROM categories WHERE slug LIKE 'canais-%') b, (SELECT count(*) FROM import_runs) c").get(), { a: 0, b: 0, c: 0 });
});

test('séries: temporadas, episódios, próximo e busca pelo nome do episódio', async (t) => {
  const s = setup(); t.after(s.close);
  const { agent, profile } = await s.user('admin');
  const line = (name, u) => `#EXTINF:-1 tvg-logo="http://img.com/v.jpg" group-title="Séries | Drama",${name}\nhttp://a.com/series/${u}.mp4`;
  const list = ['#EXTM3U', line('Vila Nova S02E01 A Volta', 21), line('Vila Nova S01E02', 12), line('Vila Nova S01E01 - O Começo', 11), line('Vila Nova S01E01 - O Começo [L]', '11l'), line('Vila Nova S01E10', 110), line('Documentário Avulso', 99),
    '#EXTINF:60 group-title="Filmes | Drama",Um Drama\nhttp://a.com/movie/1.mp4'];
  await s.publish(agent, list.join('\n'));
  const found = (await agent.get('/api/catalog/series?sort=az')).body.data;
  assert.deepEqual(found.map((x) => [x.title, x.kind, x.seasonCount, x.episodeCount]), [['Documentário Avulso', 'series', 0, 1], ['Vila Nova', 'series', 2, 5]]);
  const [solo, vila] = found;
  assert.equal(vila.image, `/media/${vila.id}/image`);
  assert.deepEqual((await agent.get(`/api/catalog/series/${vila.id}/seasons`)).body.data, [{ season: 1, episodes: 4 }, { season: 2, episodes: 1 }]);
  assert.deepEqual((await agent.get(`/api/catalog/series/${solo.id}/seasons`)).body.data, [{ season: null, episodes: 1 }]); // a lista não informou: não inventa
  const eps = async (id, q = '') => (await agent.get(`/api/catalog/series/${id}/episodes${q}`)).body;
  const first = (await eps(vila.id, '?season=1')).data;
  assert.deepEqual(first.map((e) => [e.season, e.episode, e.episodeTitle, e.seriesId]), [[1, 1, 'O Começo', vila.id], [1, 1, 'O Começo [L]', vila.id], [1, 2, null, vila.id], [1, 10, null, vila.id]]);
  assert.deepEqual([(await eps(vila.id, '?limit=2&page=3')).data.length, (await eps(solo.id, '?season=sem')).data[0].season], [1, null]);
  const next = async (id) => (await agent.get(`/api/catalog/${id}/next`)).body.data;
  assert.equal((await next(first[0].id)).id, first[2].id); // pula a outra versão do mesmo episódio
  const last = await next(first[3].id);
  assert.deepEqual([last.season, last.episode, await next(last.id), await next(vila.id)], [2, 1, null, null]);
  const ep = (await agent.get(`/api/catalog/episodes/${first[2].id}`)).body.data;
  assert.deepEqual([ep.series.id, ep.next.id], [vila.id, first[3].id]);
  err(await agent.get(`/api/catalog/episodes/${vila.id}`), 404, 'NAO_ENCONTRADO');
  err(await agent.get(`/api/catalog/series/${ep.id}/seasons`), 404, 'NAO_ENCONTRADO');
  err(await agent.get(`/api/player/${vila.id}`), 409, 'ESCOLHA_UM_EPISODIO');
  assert.deepEqual(titles(await agent.get('/api/search?q=a volta')), ['Vila Nova']);
  assert.deepEqual(titles(await agent.get(`/api/catalog/${ep.id}/similar`)), ['Documentário Avulso']);
  // Minha Lista guarda a série; o progresso é de cada episódio.
  const lib = `/api/profiles/${profile.id}`;
  assert.equal((await agent.put(`${lib}/my-list/${vila.id}`)).body.data[0].item.title, 'Vila Nova');
  err(await agent.put(`${lib}/progress/${vila.id}`).send({ position: 1, duration: 2 }), 400, 'ESCOLHA_UM_EPISODIO');
  assert.equal((await agent.put(`${lib}/progress/${ep.id}`).send({ position: 1, duration: 2 })).status, 200);
  // Episódio novo entra na mesma série; série sem episódios na fonte sai.
  const run = await s.publish(agent, [...list.filter((l) => !l.includes('Avulso')), line('Vila Nova S02E02', 22)].join('\n'));
  assert.deepEqual([run.added, run.updated, run.removed], [1, 0, 1]);
  assert.deepEqual((await agent.get('/api/catalog/series')).body.data.map((x) => [x.id, x.episodeCount]), [[vila.id, 6]]);
});

test('sincronização incremental: conta novos, atualizados e removidos, sem duplicar nem regravar o que não mudou', async (t) => {
  const s = setup(); t.after(s.close);
  const { agent, profile } = await s.user('admin');
  const m = (items) => '#EXTM3U\n' + items.map(([n, u]) => `#EXTINF:60 group-title="G",${n}\nhttp://a.com/${u}.mp4`).join('\n');
  const { listId } = await s.publish(agent, m([['A', 1], ['B', 2], ['D', 4]]));
  const a = (await agent.get('/api/catalog?q=A&field=titulo')).body.data[0];
  await agent.put(`/api/profiles/${profile.id}/progress/${a.id}`).send({ position: 30, duration: 60 });
  s.db.prepare("UPDATE contents SET updated_at = 'antes' WHERE url_key NOT LIKE 'demo:%'").run();
  const run = await s.publish(agent, m([['A2', 1], ['C', 3], ['D', 4]]));
  assert.deepEqual([run.stored, run.added, run.updated, run.removed], [3, 1, 1, 1]);
  assert.equal(s.db.prepare("SELECT group_concat(title) FROM contents WHERE updated_at = 'antes'").pluck().get(), 'D');
  assert.deepEqual(titles(await agent.get('/api/catalog?sort=az')), ['A2', 'C', 'D']);
  assert.deepEqual((await agent.get(`/api/profiles/${profile.id}/progress`)).body.data.map((p) => [p.item.title, p.pct]), [['A2', 0.5]]);
  // Falha na atualização preserva o que já existia.
  const bad = await s.publish(agent, '#EXTM3U\n#EXTINF:1,X\nrtmp://x');
  assert.deepEqual([bad.status, bad.error.code, bad.rejected], ['error', 'SEM_REGISTROS_VALIDOS', 1]);
  assert.equal((await agent.get('/api/catalog')).body.meta.total, 3);
  assert.equal((await agent.get(`/api/admin/sources/${listId}/imports`)).body.meta.total, 3);
});

test('fonte única: definir outro endereço troca a atual, e uma anterior volta com o que tinha', async (t) => {
  const src = await source((req, res) => res.end(`#EXTM3U\n#EXTINF:60,Filme ${req.url}\nhttp://a.com${req.url}.mp4`));
  const s = setup({ LINK_DEV_ALLOW_PRIVATE: src.host }); t.after(async () => { await s.close(); await src.close(); });
  const { agent } = await s.user('admin');
  err(await agent.put('/api/admin/source').send({ name: 'X' }), 404, 'NAO_ENCONTRADO');
  await agent.patch('/api/admin/sources/demo').send({ active: true });
  const set = async (p) => { const r = await agent.put('/api/admin/source').send({ url: src.url(p) }); await s.finish(agent, r); return r.body.data.source.id; };
  const a = await set('/a');
  assert.deepEqual(titles(await agent.get('/api/catalog')), ['Filme /a']); // a demonstração saiu do ar sozinha
  assert.equal(await set('/b'), a); // mesma fonte, endereço novo
  assert.deepEqual(titles(await agent.get('/api/catalog')), ['Filme /b']);
  await agent.patch('/api/admin/sources/demo').send({ active: true });
  assert.equal(s.db.prepare('SELECT count(*) FROM lists WHERE active = 1').pluck().get(), 1);
  assert.equal(await set('/b'), a);
  const r = await agent.put('/api/admin/source').send({ name: 'Principal', refreshIntervalHours: 24 });
  assert.deepEqual([r.status, r.body.data.source.name, r.body.data.source.refreshIntervalHours], [200, 'Principal', 24]);
});

test('fonte no .env: vale sobre o painel, não vaza e um endereço inválido não derruba o servidor', async (t) => {
  const src = await source((req, res) => res.end(M3U));
  const logs = []; const log = Object.fromEntries(['info', 'warn', 'error'].map((k) => [k, (...x) => logs.push(x)]));
  const s = setup({ LINK_DEV_ALLOW_PRIVATE: src.host, CATALOG_SOURCE_URL: src.url('/get.php?username=joao&password=segredo&type=m3u_plus&output=ts'), SYNC_INTERVAL_HOURS: '6' }, { log });
  t.after(async () => { await s.close(); await src.close(); });
  const { agent } = await s.user('admin');
  s.services.lists.applyConfig(); await s.services.lists.idle();
  s.services.lists.applyConfig(); await s.services.lists.idle(); // reiniciar não importa de novo
  const r = await agent.get('/api/admin/source');
  assert.deepEqual([r.body.data.lockedUrl, r.body.data.lockedInterval, r.body.data.source.refreshIntervalHours, r.body.data.source.itemCount], [true, true, 6, 6]);
  assert.equal((await agent.get('/api/admin/imports')).body.meta.total, 1);
  assert.equal(/segredo|joao/.test(JSON.stringify([r.body, logs, (await agent.get('/api/admin/overview')).body])), false);
  err(await agent.put('/api/admin/source').send({ url: src.url('/outra') }), 409, 'FONTE_NO_ENV');
  err(await agent.put('/api/admin/source').send({ refreshIntervalHours: 12 }), 409, 'INTERVALO_NO_ENV');
  err(await agent.delete(`/api/admin/sources/${r.body.data.source.id}`), 409, 'FONTE_NO_ENV');
  err(await agent.patch('/api/admin/sources/demo').send({ active: true }), 409, 'FONTE_NO_ENV');
  assert.equal((await agent.post('/api/admin/source/check')).body.data.ok, true);

  const bad = setup({ CATALOG_SOURCE_URL: 'http://10.0.0.1/?password=segredo' }, { log }); t.after(bad.close);
  bad.services.lists.applyConfig();
  assert.equal(logs.some(([o]) => o.event === 'source.config' && o.code === 'LINK_NAO_PERMITIDO'), true);
  assert.equal(JSON.stringify(logs).includes('segredo'), false);
  assert.throws(() => loadConfig({ SYNC_INTERVAL_HOURS: '1', REFRESH_MIN_HOURS: '6' }), /SYNC_INTERVAL_HOURS/);
});

test('verificar a fonte: responde sem importar, e explica o que falhou', async (t) => {
  const src = await source((req, res) => {
    if (req.url === '/ok') return res.end(M3U);
    if (req.url === '/gz') { res.setHeader('content-encoding', 'gzip'); return res.end(zlib.gzipSync(M3U)); }
    if (req.url === '/hls') return res.end('#EXTM3U\n#EXT-X-TARGETDURATION:5\n#EXTINF:5,\na.ts');
    if (req.url === '/infinita') { res.write(M3U); const i = setInterval(() => res.write(`#EXTINF:-1,X\nhttp://a.com/${'x'.repeat(4000)}\n`), 5); res.on('close', () => clearInterval(i)); return undefined; }
    res.statusCode = 403; return res.end();
  });
  const s = setup({ LINK_DEV_ALLOW_PRIVATE: src.host }); t.after(async () => { await s.close(); await src.close(); });
  const { agent } = await s.user('admin');
  const check = async (p) => { const { ok, code, format } = (await agent.post('/api/admin/source/check').send({ url: p.startsWith('/') ? src.url(p) : p })).body.data; return ok ? format : code; };
  assert.deepEqual([await check('/ok'), await check('/gz'), await check('/infinita'), await check('/hls'), await check('/x'), await check('http://10.0.0.1/'), await check('nada')],
    ['m3u', 'm3u', 'm3u', 'TRANSMISSAO_UNICA', 'ACESSO_NEGADO', 'LINK_NAO_PERMITIDO', 'LINK_INVALIDO']);
  assert.equal((await agent.get('/api/admin/imports')).body.meta.total, 0);
});

test('link: definição, atualização, sem alterações, falhas e agenda', async (t) => {
  let body = M3U, status = 200, etag = '"1"';
  const src = await source((req, res) => {
    if (status !== 200) { res.statusCode = status; return res.end('erro'); }
    if (req.headers['if-none-match'] === etag) { res.statusCode = 304; return res.end(); }
    res.setHeader('etag', etag); res.end(body);
  });
  const s = setup({ LINK_DEV_ALLOW_PRIVATE: src.host, REFRESH_MIN_HOURS: '6' }); t.after(async () => { await s.close(); await src.close(); });
  const { agent } = await s.user('admin');
  const url = src.url('/get.php?username=joao&password=segredo');
  const made = await agent.put('/api/admin/source').send({ url, refreshIntervalHours: 12 });
  const id = made.body.data.source.id;
  assert.equal((await s.finish(agent, made)).stored, 6);
  const list = (await agent.get(`/api/admin/sources/${id}`)).body.data;
  assert.deepEqual([list.origin, list.status, list.refreshIntervalHours, !!list.nextRefreshAt], ['link', 'ready', 12, true]);
  assert.equal(JSON.stringify(list).includes('segredo'), false);

  err(await agent.put('/api/admin/source').send({ url: 'nada' }), 400, 'LINK_INVALIDO');
  err(await agent.put('/api/admin/source').send({ url: 'http://127.0.0.1:1234/' }), 422, 'LINK_NAO_PERMITIDO');
  err(await agent.put('/api/admin/source').send({ url: 'http://a.com/x', refreshIntervalHours: 1 }), 400, 'INTERVALO_INVALIDO');
  assert.equal((await agent.get('/api/admin/sources')).body.data.filter((l) => l.id !== 'demo').length, 1);

  assert.equal((await s.finish(agent, await agent.post('/api/admin/source/sync'))).unchanged, true);
  etag = '"2"'; body = M3U.replace('Esporte Um\n', 'Esporte Renomeado\n');
  const run = await s.finish(agent, await agent.post('/api/admin/source/sync'));
  assert.deepEqual([run.unchanged, run.added, run.updated, run.removed, run.stored], [false, 0, 1, 0, 6]);
  assert.equal((await agent.get('/api/catalog?q=renomeado')).body.meta.total, 1);

  status = 500;
  const bad = await s.finish(agent, await agent.post('/api/admin/source/sync'));
  assert.deepEqual([bad.status, bad.error.code], ['error', 'FONTE_INDISPONIVEL']);
  assert.deepEqual([(await agent.get(`/api/admin/sources/${id}`)).body.data.status, (await agent.get('/api/catalog')).body.meta.total], ['error', 5]);

  // Atualização automática: só quando vence o prazo.
  status = 200; etag = '"3"';
  s.services.lists.refreshDue(); await s.services.lists.idle();
  assert.equal((await agent.get(`/api/admin/sources/${id}/imports`)).body.meta.total, 4);
  s.db.prepare("UPDATE lists SET next_refresh_at = '2020-01-01' WHERE id = ?").run(id);
  s.services.lists.refreshDue(); await s.services.lists.idle();
  assert.deepEqual([(await agent.get(`/api/admin/sources/${id}/imports`)).body.data[0].trigger, (await agent.get(`/api/admin/sources/${id}`)).body.data.status], ['scheduled', 'ready']);

  body = '<html></html>'; etag = '"4"';
  assert.equal((await s.finish(agent, await agent.post('/api/admin/source/sync'))).error.code, 'FORMATO_INCOMPATIVEL');
});

test('atualização manual respeita o intervalo mínimo', async (t) => {
  const src = await source((req, res) => res.end(M3U));
  const s = setup({ LINK_DEV_ALLOW_PRIVATE: src.host, REFRESH_COOLDOWN_SECONDS: '60' }); t.after(async () => { await s.close(); await src.close(); });
  const { agent } = await s.user('admin');
  const made = await agent.put('/api/admin/source').send({ url: src.url('/a') });
  await s.finish(agent, made);
  err(await agent.post('/api/admin/source/sync'), 429, 'AGUARDE_PARA_ATUALIZAR');
});

test('lista em processamento não aceita outra operação', async (t) => {
  let release; const gate = new Promise((r) => { release = r; });
  const src = await source(async (req, res) => { await gate; res.end(M3U); });
  const s = setup({ LINK_DEV_ALLOW_PRIVATE: src.host }); t.after(async () => { await s.close(); await src.close(); });
  const { agent } = await s.user('admin');
  const made = await agent.put('/api/admin/source').send({ url: src.url('/a') });
  const id = made.body.data.source.id;
  err(await agent.post('/api/admin/source/sync'), 409, 'LISTA_EM_PROCESSAMENTO');
  err(await agent.delete(`/api/admin/sources/${id}`), 409, 'LISTA_EM_PROCESSAMENTO');
  release(); assert.equal((await s.finish(agent, made)).status, 'success');
});

test('perfis: limite, classificação indicativa e biblioteca', async (t) => {
  const s = setup(); t.after(s.close);
  const { agent, profile } = await s.user('admin');
  await s.publish(agent, M3U);
  const kid = (await agent.post('/api/profiles').send({ name: 'Bia', color: '#22c55e', kids: true })).body.data;
  assert.equal(kid.maxRating, 'L');
  const as = (p, u) => agent.get(u).set('X-Profile-Id', p.id);
  assert.deepEqual(titles(await as(kid, '/api/catalog')), ['O Coelho Gigante (2008)']); // sem classificação = oculto
  const film = (await agent.get('/api/catalog?q=lagrimas')).body.data[0];
  err(await as(kid, `/api/catalog/${film.id}`), 403, 'CLASSIFICACAO_BLOQUEADA');
  err(await agent.put(`/api/profiles/${kid.id}/my-list/${film.id}`), 403, 'CLASSIFICACAO_BLOQUEADA');

  const base = `/api/profiles/${profile.id}`;
  assert.equal((await agent.put(`${base}/my-list/${film.id}`)).body.data[0].item.title, film.title);
  await agent.put(`${base}/my-list/${film.id}`);
  assert.equal((await agent.get(`${base}/notifications`)).body.data.filter((n) => n.title === 'Adicionado à Minha Lista').length, 1);
  assert.equal((await agent.delete(`${base}/my-list/${film.id}`)).body.data.length, 0);
  assert.equal((await agent.put(`${base}/progress/${film.id}`).send({ position: 99, duration: 100 })).status, 200);
  assert.equal((await agent.get(`${base}/progress`)).body.data[0].finished, true);
  assert.equal((await agent.get('/api/catalog/home').set('X-Profile-Id', profile.id)).status, 200);
  assert.equal((await agent.post(`${base}/progress/${film.id}/hide`)).body.data[0].hidden, true);
  assert.deepEqual((await agent.delete(`${base}/progress`)).body.data, []);
  for (const term of ['um', 'UM', 'dois']) await agent.post(`${base}/searches`).send({ term });
  assert.equal((await agent.get(`${base}/searches`)).body.data.length, 2);
  const ticket = await agent.post(`${base}/support-requests`).send({ category: 'Outros', subject: 'Oi', description: 'descrição longa', email: 'a@b.co', context: 'geral' });
  assert.match(ticket.body.data.protocol, /^TP\d{8}-/);
  for (let i = 0; i < 3; i++) await agent.post('/api/profiles').send({ name: 'P' + i, color: '#ffffff' });
  err(await agent.post('/api/profiles').send({ name: 'P6', color: '#ffffff' }), 409, 'LIMITE_DE_PERFIS');
  assert.equal((await agent.delete(`/api/profiles/${kid.id}`)).status, 200);
});

test('proteções: origem, tamanho, limite de requisições e erros internos', async (t) => {
  const s = setup({ MAX_LIST_MB: '1', RATE_LIMIT_AUTH: '3' }); t.after(s.close);
  const { agent } = await s.user('admin');
  err(await agent.patch('/api/admin/settings').set('Origin', 'https://mau.com').send({ showDemoCatalog: true }), 403, 'ORIGEM_NAO_PERMITIDA');
  err(await agent.put('/api/admin/source').send({ url: 'x'.repeat(2e5) }), 413, 'CONTEUDO_GRANDE_DEMAIS');
  assert.equal((await s.publish(agent, '#EXTM3U\n' + 'x'.repeat(2e6))).error.code, 'LISTA_GRANDE_DEMAIS');
  err(await agent.put('/api/admin/source').set('content-type', 'application/json').send('{x'), 400, 'JSON_INVALIDO');
  err(await agent.get('/api/nada'), 404, 'NAO_ENCONTRADO');
  const login = () => request(s.app).post('/api/auth/login').send({ login: 'z@z.co', password: 'x' });
  for (let i = 0; i < 3; i++) await login();
  err(await login(), 429, 'MUITAS_REQUISICOES');
  s.db.exec('ALTER TABLE lists RENAME TO x_lists');
  const r = await agent.get('/api/admin/sources');
  err(r, 500, 'ERRO_INTERNO');
  assert.equal(/sqlite|x_lists|SELECT/i.test(JSON.stringify(r.body)), false);
});

test('dados persistem após reiniciar; processamento interrompido é sinalizado', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tp-')), 'a.db');
  const a = setup({ DATABASE_FILE: file });
  const u = await a.user('admin');
  await a.publish(u.agent);
  a.db.prepare("UPDATE import_runs SET status = 'running'").run(); a.db.prepare("UPDATE lists SET status = 'processing' WHERE id <> 'demo'").run();
  await a.close();
  const b = setup({ DATABASE_FILE: file });
  const agent = request.agent(b.app);
  assert.equal((await agent.post('/api/auth/login').send({ login: u.email, password: 'senha-forte' })).status, 200);
  assert.equal((await agent.get('/api/catalog')).body.meta.total, 5);
  const l = (await agent.get('/api/admin/sources')).body.data[0];
  assert.deepEqual([l.status, l.lastRun.error.code], ['error', 'INTERROMPIDO']);
  await b.close();
});

test('health responde sem autenticação', async (t) => {
  const s = setup(); t.after(s.close);
  const r = await request(s.app).get('/api/health');
  assert.deepEqual([r.status, r.body.data.database], [200, 'ok']);
});

test('contas de teste: entram com os dados do README e ficam fechadas em produção', async (t) => {
  const s = setup(); t.after(s.close);
  const readme = fs.readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
  for (const a of [TEST_ACCOUNT, TEST_ADMIN]) assert.ok(readme.includes(`\`${a.username}\``) && readme.includes(`\`${a.password}\``), a.username);
  const start = (env) => ensureSystemAccounts({ ...s, config: loadConfig(env) });
  const enter = async (a, login = a.username) => { const agent = request.agent(s.app); return { agent, status: (await agent.post('/api/auth/login').send({ login, password: a.password })).status }; };
  const both = async () => [(await enter(TEST_ACCOUNT)).status, (await enter(TEST_ADMIN)).status];
  await start({ NODE_ENV: 'production' }); assert.deepEqual(await both(), [401, 401]);
  await start({}); assert.deepEqual(await both(), [200, 200]);
  const { agent } = await enter(TEST_ACCOUNT, TEST_ACCOUNT.email); // o e-mail continua valendo
  assert.deepEqual((await agent.get('/api/profiles')).body.data.map((p) => p.name), ['Teste', 'Infantil']);
  assert.equal((await agent.get('/api/admin/sources')).status, 403);
  await agent.put('/api/me/password').send({ current: TEST_ACCOUNT.password, next: 'trocada-123' });
  await start({}); assert.deepEqual(await both(), [200, 200]); // volta ao documentado
  // O administrador de teste tem senha pública: some fora do próprio computador e quando existe um de verdade.
  await start({ HOST: '0.0.0.0' }); assert.deepEqual(await both(), [200, 401]);
  await start({ TRUST_PROXY: '1' }); assert.deepEqual(await both(), [200, 401]);
  await start({}); await start({ ADMIN_USERNAME: 'chefe', ADMIN_PASSWORD: 'senha-do-chefe' }); assert.deepEqual(await both(), [200, 401]);
  await start({ NODE_ENV: 'production' }); assert.equal((await agent.get('/api/me')).status, 401);
});

test('administrador do .env: criado, promovido e com senha trocada só quando muda no .env', async (t) => {
  const s = setup(); t.after(s.close);
  const start = (u, p) => ensureSystemAccounts({ ...s, config: loadConfig({ NODE_ENV: 'production', ADMIN_USERNAME: u, ADMIN_PASSWORD: p }) });
  const enter = async (login, password) => { const agent = request.agent(s.app); const r = await agent.post('/api/auth/login').send({ login, password }); return { agent, status: r.status, role: r.body.data?.role }; };
  await start('Chefe', 'primeira-senha');
  const a = await enter('chefe', 'primeira-senha');
  assert.deepEqual([a.status, a.role], [200, 'admin']);
  await a.agent.put('/api/me/password').send({ current: 'primeira-senha', next: 'trocada-na-tela' });
  await start('chefe', 'primeira-senha');
  assert.equal((await enter('chefe', 'trocada-na-tela')).status, 200); // reiniciar não desfaz a troca
  await start('chefe', 'nova-no-env');
  assert.deepEqual([(await enter('chefe', 'nova-no-env')).status, (await enter('chefe', 'trocada-na-tela')).status], [200, 401]);
  const u = await s.user();
  await start(u.email, 'senha-de-admin');
  assert.equal((await enter(u.username, 'senha-de-admin')).role, 'admin');
  assert.throws(() => loadConfig({ ADMIN_USERNAME: 'chefe' }), /juntos/);
});

test('cliente: não vê, não cadastra e não altera fontes; recebe o catálogo sem fazer nada', async (t) => {
  const s = setup(); t.after(s.close);
  const adm = await s.user('admin'), a = await s.user(), b = await s.user();
  const run = await s.publish(adm.agent), list = { id: run.listId };
  for (const [m, u] of [['get', '/sources'], ['get', '/source'], ['put', '/source'], ['post', '/source/check'], ['post', '/source/sync'], ['get', `/sources/${list.id}`], ['patch', `/sources/${list.id}`], ['delete', `/sources/${list.id}`],
    ['get', `/sources/${list.id}/contents`], ['get', `/sources/${list.id}/imports`], ['get', '/imports'], ['get', `/imports/${run.id}`], ['get', '/overview'], ['get', '/settings'], ['patch', '/settings'], ['get', '/users'], ['post', '/users'], ['patch', `/users/${b.id}`], ['delete', `/users/${b.id}`]]) {
    err(await a.agent[m]('/api/admin' + u).send(m === 'get' ? undefined : { content: M3U, url: 'http://a.com/x' }), 403, 'ACESSO_RESTRITO');
    err(await request(s.app)[m]('/api/admin' + u), 401, 'NAO_AUTENTICADO');
  }
  for (const [m, u] of [['post', '/api/lists/upload'], ['post', '/api/lists/link'], ['get', '/api/lists'], ['get', '/api/stats']]) err(await a.agent[m](u), 404, 'NAO_ENCONTRADO'); // rotas antigas
  // O mesmo catálogo para todos; a biblioteca continua sendo de cada um.
  assert.deepEqual([(await a.agent.get('/api/catalog')).body.meta.total, (await b.agent.get('/api/catalog')).body.meta.total], [5, 5]);
  const item = (await a.agent.get('/api/catalog')).body.data[0];
  await a.agent.put(`/api/profiles/${a.profile.id}/my-list/${item.id}`);
  assert.equal((await b.agent.get(`/api/profiles/${b.profile.id}/my-list`)).body.data.length, 0);
  for (const [m, u] of [['get', `/api/profiles/${a.profile.id}/my-list`], ['patch', `/api/profiles/${a.profile.id}`], ['delete', `/api/profiles/${a.profile.id}`]]) assert.equal((await b.agent[m](u).send(m === 'get' ? undefined : { name: 'x' })).status, 404);
  assert.equal((await b.agent.get('/api/catalog').set('X-Profile-Id', a.profile.id)).status, 404);
});

test('clientes: criar, bloquear, trocar senha, cadastro aberto e proteção do administrador', async (t) => {
  const s = setup(); t.after(s.close);
  const { agent, id: me } = await s.user('admin');
  const enter = (login, password) => request.agent(s.app).post('/api/auth/login').send({ login, password });
  const made = (await agent.post('/api/admin/users').send({ name: 'Maria Silva', username: 'Maria', password: 'senha-maria' })).body.data;
  assert.deepEqual([made.username, made.email, made.role, made.active], ['maria', null, 'client', true]);
  err(await agent.post('/api/admin/users').send({ name: 'Outra', username: 'MARIA', password: 'senha-maria' }), 409, 'USUARIO_EM_USO');
  err(await agent.post('/api/admin/users').send({ name: 'Outra', username: 'a@b', password: 'senha-maria' }), 400, 'DADOS_INVALIDOS');
  const maria = request.agent(s.app);
  assert.equal((await maria.post('/api/auth/login').send({ login: 'maria', password: 'senha-maria' })).body.data.name, 'Maria Silva');
  assert.equal((await maria.patch('/api/me').send({ name: 'Maria S.', role: 'admin' })).body.data.role, 'client'); // não se promove
  const list = (await agent.get('/api/admin/users?q=maria')).body;
  assert.deepEqual([list.meta.total, JSON.stringify(list).includes('hash')], [1, false]);
  assert.equal((await agent.patch(`/api/admin/users/${made.id}`).send({ active: false })).body.data.active, false);
  assert.equal((await maria.get('/api/catalog/home')).status, 401); // cai na hora
  err(await enter('maria', 'senha-maria'), 403, 'CONTA_BLOQUEADA');
  err(await enter('maria', 'errada-123'), 401, 'CREDENCIAIS_INVALIDAS');
  await agent.patch(`/api/admin/users/${made.id}`).send({ active: true, password: 'senha-nova-1' });
  assert.deepEqual([(await enter('maria', 'senha-nova-1')).status, (await enter('maria', 'senha-maria')).status], [200, 401]);
  for (const body of [{ active: false }, { role: 'client' }]) err(await agent.patch(`/api/admin/users/${me}`).send(body), 409, 'PROPRIA_CONTA');
  err(await agent.delete(`/api/admin/users/${me}`), 409, 'PROPRIA_CONTA');
  err(await agent.delete('/api/admin/users/system'), 404, 'NAO_ENCONTRADO');
  assert.equal((await agent.delete(`/api/admin/users/${made.id}`)).status, 200);
  assert.equal((await enter('maria', 'senha-nova-1')).status, 401);

  const signup = { name: 'Zé', username: 'ze.1', email: 'ze@b.co', password: '12345678', role: 'admin' };
  assert.equal((await request(s.app).get('/api/auth/options')).body.data.registration, false);
  err(await request(s.app).post('/api/auth/register').send(signup), 403, 'CADASTRO_FECHADO');
  await agent.patch('/api/admin/settings').send({ openRegistration: true });
  assert.equal((await request(s.app).get('/api/auth/options')).body.data.registration, true);
  assert.equal((await request(s.app).post('/api/auth/register').send(signup)).body.data.role, 'client');
  err(await request(s.app).post('/api/auth/register').send({ ...signup, username: 'ze.2', email: 'ZE@b.co' }), 409, 'EMAIL_EM_USO');
});

test('catálogo de demonstração é uma fonte desligada, que o administrador pode ativar', async (t) => {
  const s = setup(); t.after(s.close);
  const { agent } = await s.user('admin'), c = await s.user();
  assert.equal((await c.agent.get('/api/catalog')).body.meta.total, 0);
  await agent.patch('/api/admin/sources/demo').send({ active: true });
  assert.equal((await c.agent.get('/api/catalog')).body.meta.total, 13);
  assert.equal((await c.agent.get('/api/catalog/home')).body.data.featured.length, 4);
  assert.deepEqual((await c.agent.get('/api/search/suggestions?q=ian hu')).body.data, ['Ian Hubert']);
  assert.equal((await c.agent.get('/api/catalog?category=ficcao')).body.meta.total, 2);
});

test('fonte fora do ar: catálogo mantido, novas tentativas, aviso e indicação no painel', async (t) => {
  let down = false;
  const src = await source((req, res) => { if (down) res.statusCode = 503; res.end(M3U); });
  const s = setup({ LINK_DEV_ALLOW_PRIVATE: src.host }); t.after(async () => { await s.close(); await src.close(); });
  const { agent, profile } = await s.user('admin'), c = await s.user();
  const made = await agent.put('/api/admin/source').send({ url: src.url('/a'), name: 'Fonte A' }); await s.finish(agent, made);
  const id = made.body.data.source.id;
  const get = async () => (await agent.get(`/api/admin/sources/${id}`)).body.data;
  assert.equal((await get()).refreshIntervalHours, 12); // intervalo padrão do sistema
  const version = async () => (await c.agent.get('/api/catalog/version')).body.data.version;
  const auto = async () => { s.db.prepare("UPDATE lists SET next_refresh_at = '2020-01-01' WHERE id = ?").run(id); s.services.lists.refreshDue(); await s.services.lists.idle(); return get(); };
  const minutes = (l) => Math.round((Date.parse(l.nextRefreshAt) - Date.now()) / 60000);
  down = true;
  assert.deepEqual([minutes(await auto()), minutes(await auto())], [15, 30]);
  for (let i = 0; i < 8; i++) await auto();
  const l = await get();
  assert.deepEqual([l.status, l.failures, minutes(l), l.itemCount], ['error', 10, 720, 6]); // não passa do intervalo da fonte
  assert.equal((await c.agent.get('/api/catalog')).body.meta.total, 5);
  assert.equal((await agent.get('/api/admin/overview')).body.data.source.status, 'error');
  const notes = (p, ag) => ag.get(`/api/profiles/${p.id}/notifications`).then((r) => r.body.data.map((n) => n.title));
  assert.deepEqual(await notes(profile, agent), ['Falha ao atualizar fonte', 'Fonte atualizada']); // uma vez, não dez
  assert.deepEqual(await notes(c.profile, c.agent), []);
  const before = await version(); down = false;
  assert.deepEqual([(await auto()).failures, (await get()).status], [0, 'ready']);
  assert.notEqual(await version(), before);
  assert.equal((await notes(profile, agent))[0], 'Fonte voltou a responder');
});

test('título que sai e volta à fonte mantém Minha Lista e progresso', async (t) => {
  const s = setup(); t.after(s.close);
  const { agent } = await s.user('admin'), c = await s.user();
  await s.publish(agent);
  const film = (await c.agent.get('/api/catalog?q=lagrimas')).body.data[0];
  const lib = `/api/profiles/${c.profile.id}`;
  await c.agent.put(`${lib}/my-list/${film.id}`); await c.agent.put(`${lib}/progress/${film.id}`).send({ position: 30, duration: 60 });
  const count = async () => [(await c.agent.get(`${lib}/my-list`)).body.data.length, (await c.agent.get(`${lib}/progress`)).body.data.length];
  await s.publish(agent, '#EXTM3U\n#EXTINF:-1,Só este\nhttp://a.com/1');
  assert.deepEqual(await count(), [0, 0]);
  assert.equal((await c.agent.get(`/api/catalog/${film.id}`)).status, 404);
  await s.publish(agent);
  assert.deepEqual(await count(), [1, 1]);
});

test('trocar usuário e senha da fonte não troca a identidade dos títulos', async (t) => {
  const list = (u, p) => `#EXTM3U\n#EXTINF:-1,Canal\nhttp://tv.com/live/${u}/${p}/1.ts\n#EXTINF:60,Filme\nhttp://tv.com/movie/${u}/${p}/2.mp4\n#EXTINF:60,Outro\nhttp://livre.com/3.mp4`;
  const src = await source((req, res) => { const q = new URL(req.url, 'http://x').searchParams; res.end(list(q.get('username'), q.get('password'))); });
  const s = setup({ LINK_DEV_ALLOW_PRIVATE: src.host }); t.after(async () => { await s.close(); await src.close(); });
  const { agent } = await s.user('admin');
  await s.finish(agent, await agent.put('/api/admin/source').send({ url: src.url('/get.php?username=joao&password=velha1') }));
  const ids = () => s.db.prepare("SELECT id FROM contents WHERE url_key NOT LIKE 'demo:%' ORDER BY title").pluck().all();
  const before = ids();
  // Banco da versão anterior: a credencial fazia parte da identidade.
  s.db.exec("UPDATE contents SET url_key = url WHERE url_key NOT LIKE 'demo:%'");
  assert.deepEqual((({ added, removed }) => [added, removed])(await s.finish(agent, await agent.post('/api/admin/source/sync'))), [0, 0]);
  const run = await s.finish(agent, await agent.put('/api/admin/source').send({ url: src.url('/get.php?username=joao&amp;password=nova22') }));
  assert.deepEqual([run.added, run.removed, ids()], [0, 0, before]);
  assert.equal(s.db.prepare("SELECT count(*) FROM contents WHERE url LIKE '%nova22%'").pluck().get(), 2);
});
