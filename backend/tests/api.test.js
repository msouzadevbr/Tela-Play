import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { loadConfig } from '../src/config/env.js';
import { TEST_ACCOUNT } from '../../database/seeds/test-account.js';
import { ensureTestAccount } from '../src/services/testAccount.js';
import { M3U, setup, source } from './helpers.js';

const titles = (r) => r.body.data.map((c) => c.title);
const err = (r, status, code) => assert.deepEqual([r.status, r.body.success, r.body.error?.code], [status, false, code], JSON.stringify(r.body));

test('contas: cadastro, login, sessões e senha', async (t) => {
  const s = setup(); t.after(s.close);
  const u = await s.user();
  assert.equal(JSON.stringify((await u.agent.get('/api/me')).body).includes('hash'), false);
  err(await request(s.app).post('/api/auth/register').send({ name: 'X', email: u.email.toUpperCase(), password: '12345678' }), 409, 'EMAIL_EM_USO');
  err(await request(s.app).post('/api/auth/register').send({ name: 'X', email: 'a@b.co', password: '123' }), 400, 'DADOS_INVALIDOS');
  err(await request(s.app).post('/api/auth/login').send({ email: u.email, password: 'errada-123' }), 401, 'CREDENCIAIS_INVALIDAS');
  err(await request(s.app).post('/api/auth/login').send({ email: 'system@invalid', password: '!' }), 400, 'DADOS_INVALIDOS');
  err(await request(s.app).get('/api/lists'), 401, 'NAO_AUTENTICADO');
  const other = request.agent(s.app);
  const login = await other.post('/api/auth/login').send({ email: u.email, password: 'senha-forte' });
  assert.match(login.headers['set-cookie'][0], /HttpOnly.*SameSite=Lax/i);
  assert.equal((await u.agent.get('/api/me/sessions')).body.data.length, 2);
  err(await u.agent.put('/api/me/password').send({ current: 'nao-e-essa', next: 'nova-senha-1' }), 400, 'SENHA_INCORRETA');
  assert.equal((await u.agent.put('/api/me/password').send({ current: 'senha-forte', next: 'nova-senha-1' })).status, 200);
  assert.equal((await other.get('/api/me')).status, 401); // trocar a senha derruba as outras sessões
  assert.equal((await u.agent.get('/api/me')).status, 200);
  await u.agent.post('/api/auth/logout');
  assert.equal((await u.agent.get('/api/me')).status, 401);
});

test('lista enviada: processamento, consultas, filtros e exclusão', async (t) => {
  const s = setup(); t.after(s.close);
  const { agent, profile } = await s.user();
  const up = await agent.post('/api/lists/upload').set('X-Profile-Id', profile.id).send({ name: 'Minha', fileName: 'l.m3u', content: M3U });
  const run = await s.finish(agent, up);
  assert.deepEqual([run.status, run.total, run.processed, run.duplicated, run.rejected, run.stored], ['success', 10, 6, 1, 3, 6]);
  assert.equal(run.issues.length, 4);
  const id = up.body.data.list.id;
  const list = (await agent.get(`/api/lists/${id}`)).body.data;
  assert.deepEqual([list.origin, list.status, list.itemCount, list.categories.length], ['upload', 'ready', 6, 5]);
  assert.match((await agent.get(`/api/profiles/${profile.id}/notifications`)).body.data[0].title, /processada/);

  err(await agent.post('/api/lists/upload').send({ content: M3U }), 409, 'LISTA_JA_ENVIADA');
  err(await agent.post('/api/lists/upload').send({ content: '<html>' }), 422, 'FORMATO_INCOMPATIVEL');
  err(await agent.post('/api/lists/upload').send({ content: '' }), 400, 'DADOS_INVALIDOS');
  assert.equal((await agent.get('/api/lists')).body.data.length, 1);

  const get = (q) => agent.get('/api/contents').query(q);
  assert.deepEqual(titles(await get({ q: 'lagrimas' })), ['Aço e Lágrimas (2012) 4K']);
  assert.equal((await get({ q: '%' })).body.meta.total, 0); // curinga do SQL é texto comum
  assert.equal((await get({ q: "' OR 1=1 --" })).body.meta.total, 0);
  assert.equal((await get({ q: 'esportes', field: 'genero' })).body.meta.total, 1);
  assert.equal((await get({ q: '2008', field: 'ano' })).body.meta.total, 1);
  assert.equal((await get({ q: 'x', field: 'ator' })).body.meta.total, 0);
  assert.equal((await get({ q: '!!', field: 'genero' })).body.meta.total, 0);
  assert.equal((await get({ type: 'canal' })).body.meta.total, 2);
  assert.equal((await get({ category: 'series' })).body.meta.total, 2);
  assert.equal((await get({ category: 'esportes' })).body.meta.total, 1);
  assert.equal((await get({ category: 'canais-educacao' })).body.meta.total, 1);
  assert.equal((await get({ category: 'nada' })).body.meta.total, 0);
  const pg = await get({ limit: 4, page: 2, sort: 'az' });
  assert.deepEqual([pg.body.data.length, pg.body.meta.pages], [2, 2]);
  err(await get({ limit: 1000 }), 400, 'DADOS_INVALIDOS');
  assert.equal(JSON.stringify(pg.body).includes('exemplo.com/live'), false); // listagem não expõe o endereço do vídeo

  const ep = (await get({ q: 'S01E01' })).body.data[0];
  assert.match((await agent.get(`/api/contents/${ep.id}`)).body.data.src, /vila-101/);
  assert.equal((await agent.get(`/api/contents/${ep.id}/next`)).body.data.title, 'Vila Nova S01E02');
  assert.equal((await agent.get(`/api/contents/${ep.id}/similar`)).body.data[0].title, 'Vila Nova S01E02');
  err(await agent.get('/api/contents/nao-existe'), 404, 'NAO_ENCONTRADO');
  assert.deepEqual((await agent.get('/api/contents/suggestions').query({ q: 'vila' })).body.data.length, 2);
  const cats = (await agent.get('/api/categories')).body.data;
  assert.equal(cats.find((c) => c.id === 'filmes').count, 2);
  assert.equal(cats.filter((c) => c.label === 'Séries').length, 1);
  assert.equal((await agent.get('/api/categories/canais-educacao')).body.data.label, 'Canais | Educação');
  const home = (await agent.get('/api/home')).body.data;
  assert.deepEqual([home.channels.length, home.films.length, home.series.length, home.featured.length], [2, 2, 2, 0]);
  assert.deepEqual((await agent.get('/api/stats')).body.data.contents, { total: 6, channels: 2, films: 2, series: 2, shorts: 0 });
  assert.deepEqual(titles(await agent.get(`/api/lists/${id}/contents`).query({ q: 'esporte' })), ['Esporte Um']);

  // Lista inativa some do catálogo, mas continua gerenciável.
  assert.equal((await agent.patch(`/api/lists/${id}`).send({ active: false, name: 'Nova' })).body.data.name, 'Nova');
  assert.equal((await get({})).body.meta.total, 0);
  assert.equal((await agent.get(`/api/lists/${id}/contents`)).body.meta.total, 6);
  err(await agent.patch(`/api/lists/${id}`).send({}), 400, 'DADOS_INVALIDOS');
  err(await agent.patch(`/api/lists/${id}`).send({ refreshIntervalHours: 12 }), 400, 'OPERACAO_INVALIDA');

  assert.equal((await agent.delete(`/api/lists/${id}`)).status, 200);
  err(await agent.get(`/api/lists/${id}`), 404, 'NAO_ENCONTRADO');
  assert.deepEqual(s.db.prepare("SELECT (SELECT count(*) FROM contents WHERE owner_id <> 'system') a, (SELECT count(*) FROM categories WHERE owner_id <> 'system') b, (SELECT count(*) FROM import_runs) c").get(), { a: 0, b: 0, c: 0 });
});

test('atualização de lista enviada: não duplica, atualiza, remove e preserva o progresso', async (t) => {
  const s = setup(); t.after(s.close);
  const { agent, profile } = await s.user();
  const m = (items) => '#EXTM3U\n' + items.map(([n, u]) => `#EXTINF:60 group-title="G",${n}\nhttp://a.com/${u}.mp4`).join('\n');
  const up = await agent.post('/api/lists/upload').send({ content: m([['A', 1], ['B', 2]]) });
  await s.finish(agent, up);
  const id = up.body.data.list.id;
  const a = (await agent.get('/api/contents?q=A&field=titulo')).body.data[0];
  await agent.put(`/api/profiles/${profile.id}/progress/${a.id}`).send({ position: 30, duration: 60 });
  err(await agent.post(`/api/lists/${id}/process`), 400, 'CONTEUDO_OBRIGATORIO');
  const run = await s.finish(agent, await agent.post(`/api/lists/${id}/process`).send({ content: m([['A2', 1], ['C', 3]]) }));
  assert.deepEqual([run.stored, run.added, run.removed], [2, 1, 1]);
  assert.deepEqual(titles(await agent.get('/api/contents?sort=az')), ['A2', 'C']);
  assert.deepEqual((await agent.get(`/api/profiles/${profile.id}/progress`)).body.data.map((p) => [p.item.title, p.pct]), [['A2', 0.5]]);
  // Falha na atualização preserva o que já existia.
  const bad = await s.finish(agent, await agent.post(`/api/lists/${id}/process`).send({ content: '#EXTM3U\n#EXTINF:1,X\nrtmp://x' }));
  assert.deepEqual([bad.status, bad.error.code, bad.rejected], ['error', 'SEM_REGISTROS_VALIDOS', 1]);
  assert.equal((await agent.get('/api/contents')).body.meta.total, 2);
  assert.equal((await agent.get(`/api/lists/${id}/imports`)).body.meta.total, 3);
});

test('mesmo conteúdo em duas listas existe uma vez e sobrevive à exclusão de uma delas', async (t) => {
  const s = setup(); t.after(s.close);
  const { agent } = await s.user();
  const a = await agent.post('/api/lists/upload').send({ content: M3U }); await s.finish(agent, a);
  await s.finish(agent, await agent.post('/api/lists/upload').send({ content: M3U + '#EXTINF:-1,Extra\nhttp://a.com/z' }));
  assert.equal((await agent.get('/api/contents')).body.meta.total, 7);
  await agent.delete(`/api/lists/${a.body.data.list.id}`);
  assert.equal((await agent.get('/api/contents')).body.meta.total, 7);
});

test('link: cadastro, atualização, sem alterações, falhas e agenda', async (t) => {
  let body = M3U, status = 200, etag = '"1"';
  const src = await source((req, res) => {
    if (status !== 200) { res.statusCode = status; return res.end('erro'); }
    if (req.headers['if-none-match'] === etag) { res.statusCode = 304; return res.end(); }
    res.setHeader('etag', etag); res.end(body);
  });
  const s = setup({ LINK_DEV_ALLOW_PRIVATE: src.host }); t.after(async () => { s.close(); await src.close(); });
  const { agent } = await s.user();
  const url = src.url('/get.php?username=joao&password=segredo');
  const made = await agent.post('/api/lists/link').send({ url, refreshIntervalHours: 12 });
  const id = made.body.data.list.id;
  assert.equal((await s.finish(agent, made)).stored, 6);
  const list = (await agent.get(`/api/lists/${id}`)).body.data;
  assert.deepEqual([list.origin, list.status, list.refreshIntervalHours, !!list.nextRefreshAt], ['link', 'ready', 12, true]);
  assert.equal(JSON.stringify(list).includes('segredo'), false);

  err(await agent.post('/api/lists/link').send({ url }), 409, 'LINK_JA_CADASTRADO');
  err(await agent.post('/api/lists/link').send({ url: 'nada' }), 400, 'LINK_INVALIDO');
  err(await agent.post('/api/lists/link').send({ url: 'http://127.0.0.1:1234/' }), 422, 'LINK_NAO_PERMITIDO');
  err(await agent.post('/api/lists/link').send({ url: 'http://a.com/x', refreshIntervalHours: 1 }), 400, 'INTERVALO_INVALIDO');
  assert.equal((await agent.get('/api/lists')).body.data.length, 1);

  assert.equal((await s.finish(agent, await agent.post(`/api/lists/${id}/process`))).unchanged, true);
  etag = '"2"'; body = M3U.replace('Esporte Um\n', 'Esporte Renomeado\n');
  const run = await s.finish(agent, await agent.post(`/api/lists/${id}/process`));
  assert.deepEqual([run.unchanged, run.added, run.removed, run.stored], [false, 0, 0, 6]);
  assert.equal((await agent.get('/api/contents?q=renomeado')).body.meta.total, 1);

  status = 500;
  const bad = await s.finish(agent, await agent.post(`/api/lists/${id}/process`));
  assert.deepEqual([bad.status, bad.error.code], ['error', 'FONTE_INDISPONIVEL']);
  assert.deepEqual([(await agent.get(`/api/lists/${id}`)).body.data.status, (await agent.get('/api/contents')).body.meta.total], ['error', 6]);

  // Atualização automática: só quando vence o prazo.
  status = 200; etag = '"3"';
  s.services.lists.refreshDue(); await s.services.lists.idle();
  assert.equal((await agent.get(`/api/lists/${id}/imports`)).body.meta.total, 4);
  s.db.prepare("UPDATE lists SET next_refresh_at = '2020-01-01' WHERE id = ?").run(id);
  s.services.lists.refreshDue(); await s.services.lists.idle();
  assert.deepEqual([(await agent.get(`/api/lists/${id}/imports`)).body.data[0].trigger, (await agent.get(`/api/lists/${id}`)).body.data.status], ['scheduled', 'ready']);

  body = '<html></html>'; etag = '"4"';
  assert.equal((await s.finish(agent, await agent.post(`/api/lists/${id}/process`))).error.code, 'FORMATO_INCOMPATIVEL');
});

test('atualização manual respeita o intervalo mínimo', async (t) => {
  const src = await source((req, res) => res.end(M3U));
  const s = setup({ LINK_DEV_ALLOW_PRIVATE: src.host, REFRESH_COOLDOWN_SECONDS: '60' }); t.after(async () => { s.close(); await src.close(); });
  const { agent } = await s.user();
  const made = await agent.post('/api/lists/link').send({ url: src.url('/a') });
  await s.finish(agent, made);
  err(await agent.post(`/api/lists/${made.body.data.list.id}/process`), 429, 'AGUARDE_PARA_ATUALIZAR');
});

test('lista em processamento não aceita outra operação', async (t) => {
  let release; const gate = new Promise((r) => { release = r; });
  const src = await source(async (req, res) => { await gate; res.end(M3U); });
  const s = setup({ LINK_DEV_ALLOW_PRIVATE: src.host }); t.after(async () => { s.close(); await src.close(); });
  const { agent } = await s.user();
  const made = await agent.post('/api/lists/link').send({ url: src.url('/a') });
  const id = made.body.data.list.id;
  err(await agent.post(`/api/lists/${id}/process`), 409, 'LISTA_EM_PROCESSAMENTO');
  err(await agent.delete(`/api/lists/${id}`), 409, 'LISTA_EM_PROCESSAMENTO');
  release(); assert.equal((await s.finish(agent, made)).status, 'success');
});

test('isolamento: uma conta não acessa dados de outra', async (t) => {
  const s = setup(); t.after(s.close);
  const a = await s.user(), b = await s.user();
  const up = await a.agent.post('/api/lists/upload').send({ content: M3U }); await s.finish(a.agent, up);
  const { list, run } = up.body.data;
  const item = (await a.agent.get('/api/contents')).body.data[0];
  assert.equal((await b.agent.get('/api/contents')).body.meta.total, 0);
  for (const [m, u] of [['get', `/api/lists/${list.id}`], ['patch', `/api/lists/${list.id}`], ['delete', `/api/lists/${list.id}`], ['get', `/api/lists/${list.id}/contents`], ['get', `/api/lists/${list.id}/imports`], ['post', `/api/lists/${list.id}/process`],
    ['get', `/api/imports/${run.id}`], ['get', `/api/contents/${item.id}`], ['get', `/api/profiles/${a.profile.id}/my-list`], ['patch', `/api/profiles/${a.profile.id}`], ['delete', `/api/profiles/${a.profile.id}`], ['get', '/api/lists/demo']]) {
    const r = await b.agent[m](u).send(m === 'get' ? undefined : { name: 'x' });
    assert.equal(r.status, 404, `${m} ${u} -> ${r.status}`);
  }
  assert.equal((await b.agent.put(`/api/profiles/${b.profile.id}/my-list/${item.id}`)).status, 404);
  assert.equal((await b.agent.get('/api/contents').set('X-Profile-Id', a.profile.id)).status, 404);
  assert.equal((await b.agent.post('/api/lists/upload').send({ content: M3U })).status, 202); // mesma lista em outra conta é permitida
  await s.services.lists.idle();
});

test('perfis: limite, classificação indicativa e biblioteca', async (t) => {
  const s = setup(); t.after(s.close);
  const { agent, profile } = await s.user();
  await s.finish(agent, await agent.post('/api/lists/upload').send({ content: M3U }));
  const kid = (await agent.post('/api/profiles').send({ name: 'Bia', color: '#22c55e', kids: true })).body.data;
  assert.equal(kid.maxRating, 'L');
  const as = (p, u) => agent.get(u).set('X-Profile-Id', p.id);
  assert.deepEqual(titles(await as(kid, '/api/contents')), ['O Coelho Gigante (2008)']); // sem classificação = oculto
  const film = (await agent.get('/api/contents?q=lagrimas')).body.data[0];
  err(await as(kid, `/api/contents/${film.id}`), 403, 'CLASSIFICACAO_BLOQUEADA');
  err(await agent.put(`/api/profiles/${kid.id}/my-list/${film.id}`), 403, 'CLASSIFICACAO_BLOQUEADA');

  const base = `/api/profiles/${profile.id}`;
  assert.equal((await agent.put(`${base}/my-list/${film.id}`)).body.data[0].item.title, film.title);
  await agent.put(`${base}/my-list/${film.id}`);
  assert.equal((await agent.get(`${base}/notifications`)).body.data.length, 1);
  assert.equal((await agent.delete(`${base}/my-list/${film.id}`)).body.data.length, 0);
  assert.equal((await agent.put(`${base}/progress/${film.id}`).send({ position: 99, duration: 100 })).status, 200);
  assert.equal((await agent.get(`${base}/progress`)).body.data[0].finished, true);
  assert.equal((await agent.get('/api/home').set('X-Profile-Id', profile.id)).status, 200);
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

test('catálogo de demonstração: desligado por padrão, ligado por configuração', async (t) => {
  const s = setup(); t.after(s.close);
  const { agent } = await s.user();
  assert.equal((await agent.get('/api/contents')).body.meta.total, 0);
  await agent.patch('/api/settings').send({ showDemoCatalog: true });
  assert.equal((await agent.get('/api/contents')).body.meta.total, 13);
  assert.equal((await agent.get('/api/home')).body.data.featured.length, 4);
  assert.deepEqual((await agent.get('/api/contents/suggestions?q=ian hu')).body.data, ['Ian Hubert']);
  assert.equal((await agent.get('/api/contents?category=ficcao')).body.meta.total, 2);
  assert.equal((await agent.get('/api/stats')).body.data.contents.total, 0);
});

test('proteções: origem, tamanho, limite de requisições e erros internos', async (t) => {
  const s = setup({ MAX_LIST_MB: '1', RATE_LIMIT_AUTH: '3' }); t.after(s.close);
  const { agent } = await s.user();
  err(await agent.patch('/api/settings').set('Origin', 'https://mau.com').send({ showDemoCatalog: true }), 403, 'ORIGEM_NAO_PERMITIDA');
  err(await agent.post('/api/lists/upload').send({ content: '#EXTM3U\n' + 'x'.repeat(2e6) }), 413, 'CONTEUDO_GRANDE_DEMAIS');
  err(await agent.post('/api/lists/link').set('content-type', 'application/json').send('{x'), 400, 'JSON_INVALIDO');
  err(await agent.get('/api/nada'), 404, 'NAO_ENCONTRADO');
  const login = () => request(s.app).post('/api/auth/login').send({ email: 'z@z.co', password: 'x' });
  for (let i = 0; i < 3; i++) await login();
  err(await login(), 429, 'MUITAS_REQUISICOES');
  s.db.exec('ALTER TABLE lists RENAME TO x_lists');
  const r = await agent.get('/api/lists');
  err(r, 500, 'ERRO_INTERNO');
  assert.equal(/sqlite|x_lists|SELECT/i.test(JSON.stringify(r.body)), false);
});

test('dados persistem após reiniciar; processamento interrompido é sinalizado', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tp-')), 'a.db');
  const a = setup({ DATABASE_FILE: file });
  const u = await a.user();
  const up = await u.agent.post('/api/lists/upload').send({ content: M3U }); await a.finish(u.agent, up);
  a.db.prepare("UPDATE import_runs SET status = 'running'").run(); a.db.prepare("UPDATE lists SET status = 'processing' WHERE id <> 'demo'").run();
  a.close();
  const b = setup({ DATABASE_FILE: file });
  const agent = request.agent(b.app);
  assert.equal((await agent.post('/api/auth/login').send({ email: u.email, password: 'senha-forte' })).status, 200);
  assert.equal((await agent.get('/api/contents')).body.meta.total, 6);
  const l = (await agent.get('/api/lists')).body.data[0];
  assert.deepEqual([l.status, l.lastRun.error.code], ['error', 'INTERROMPIDO']);
  b.close();
});

test('conta de teste: entra com os dados do README e fica fechada em produção', async (t) => {
  const s = setup(); t.after(s.close);
  const { accounts } = s.repos;
  const seed = (env) => ensureTestAccount({ accounts, enabled: loadConfig(env).testAccount, log: s.log });
  const { email, password } = TEST_ACCOUNT;
  const readme = fs.readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
  assert.ok(readme.includes(`\`${email}\``) && readme.includes(`\`${password}\``));
  const agent = request.agent(s.app);
  const login = () => agent.post('/api/auth/login').send({ email, password });
  await seed({ NODE_ENV: 'production' }); assert.equal((await login()).status, 401); // nem chega a ser criada
  await seed({}); assert.equal((await login()).status, 200);
  assert.deepEqual((await agent.get('/api/profiles')).body.data.map((p) => p.name), ['Teste', 'Infantil']);
  await agent.put('/api/me/password').send({ current: password, next: 'trocada-123' });
  await seed({}); assert.equal((await login()).status, 200); // volta ao documentado
  assert.equal((await agent.get('/api/profiles')).body.data.length, 2);
  await seed({ NODE_ENV: 'production' });
  assert.equal((await agent.get('/api/me')).status, 401); assert.equal((await login()).status, 401);
  await seed({ NODE_ENV: 'production', TEST_ACCOUNT: 'true' }); assert.equal((await login()).status, 200);
});

test('health responde sem autenticação', async (t) => {
  const s = setup(); t.after(s.close);
  const r = await request(s.app).get('/api/health');
  assert.deepEqual([r.status, r.body.data.database], [200, 'ok']);
});
