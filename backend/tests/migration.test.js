// Banco da versão anterior (listas por conta) atualizado para o catálogo central.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { openDatabase } from '../../database/connection.js';
import { hashPassword } from '../src/utils/password.js';
import { setup, source } from './helpers.js';

test('migração: listas viram fontes desativadas, repetidos se juntam, Minha Lista e progresso ficam', async (t) => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tp-mig-')), 'a.db');
  const db = openDatabase(file);
  db.exec('CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  db.exec(fs.readFileSync(new URL('../../database/migrations/001_initial.sql', import.meta.url), 'utf8'));
  db.prepare("INSERT INTO schema_migrations VALUES ('001_initial.sql', 'x')").run();
  const hash = await hashPassword('senha-forte');
  const T = '2026-12-22T00:00:00.000Z';
  for (const u of ['ana', 'bia']) {
    db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)').run(u, u, `${u}@x.com`, hash, T);
    db.prepare("INSERT INTO profiles VALUES (?, ?, 'P', '#ffffff', 0, '18', 1, ?)").run('p-' + u, u, T);
    db.prepare('INSERT INTO user_settings VALUES (?, 0, 0)').run(u);
    // A mesma lista nas duas contas, mais uma lista só da Ana.
    db.prepare("INSERT INTO lists (id, user_id, name, origin, source_url, status, last_processed_at, created_at, updated_at) VALUES (?, ?, 'Link', 'link', 'http://a.com/l?password=segredo', 'ready', ?, ?, ?)").run('l-' + u, u, u === 'bia' ? '2026-12-23' : '2026-12-22', T, T);
    db.prepare("INSERT INTO categories (owner_id, slug, name) VALUES (?, 'drama', 'Drama')").run(u);
    db.prepare("INSERT INTO import_runs (id, list_id, user_id, trigger, status, created_at) VALUES (?, ?, ?, 'initial', 'success', ?)").run('r-' + u, 'l-' + u, u, T);
  }
  db.prepare("INSERT INTO lists (id, user_id, name, origin, content_hash, status, created_at, updated_at) VALUES ('l-so-ana', 'ana', 'Só Ana', 'upload', 'h', 'ready', ?, ?)").run(T, T);
  const add = (id, owner, key, list) => {
    const seq = db.prepare("INSERT INTO contents (id, owner_id, url_key, url, title, type, search_title, added_at, updated_at) VALUES (?, ?, ?, ?, ?, 'filme', ?, ?, ?) RETURNING seq").pluck().get(id, owner, key, key, key.slice(-1), key.slice(-1), T, owner === 'bia' ? '2026-12-23' : T);
    db.prepare('INSERT INTO list_contents VALUES (?, ?, 0, ?)').run(list, seq, 'x');
    db.prepare("INSERT INTO content_categories SELECT ?, id, 0 FROM categories WHERE owner_id = ?").run(seq, owner);
    return seq;
  };
  const a1 = add('a1', 'ana', 'http://m/1', 'l-ana'), a2 = add('a2', 'ana', 'http://m/2', 'l-so-ana'), b1 = add('b1', 'bia', 'http://m/1', 'l-bia');
  db.prepare('INSERT INTO my_list VALUES (?, ?, 1)').run('p-ana', a1); db.prepare('INSERT INTO my_list VALUES (?, ?, 1)').run('p-ana', a2); db.prepare('INSERT INTO my_list VALUES (?, ?, 1)').run('p-bia', b1);
  db.prepare('INSERT INTO watch_progress VALUES (?, ?, 30, 60, 0, 5)').run('p-ana', a1);
  db.close();

  const s = setup({ DATABASE_FILE: file }); t.after(s.close);
  assert.ok(fs.existsSync(`${file}.antes-da-002`)); // cópia do banco antigo
  assert.deepEqual(s.db.pragma('foreign_key_check'), []);
  const one = (sql) => s.db.prepare(sql).pluck().get();
  assert.deepEqual([one("SELECT count(*) FROM contents WHERE url_key LIKE 'http%'"), one("SELECT count(*) FROM categories WHERE slug = 'drama'"), one('SELECT count(*) FROM import_runs'), one("SELECT count(*) FROM lists WHERE user_id <> 'system'")], [2, 1, 2, 0]);

  const adm = await s.user('admin');
  const sources = (await adm.agent.get('/api/admin/sources')).body.data.filter((l) => l.id !== 'demo');
  assert.deepEqual(sources.map((l) => [l.name, l.active, l.importedFrom, l.itemCount]).sort(), [['Link', false, 'bia@x.com', 1], ['Só Ana', false, 'ana@x.com', 1]]);
  assert.equal(JSON.stringify(sources).includes('segredo'), false);
  const ana = request.agent(s.app);
  assert.equal((await ana.post('/api/auth/login').send({ login: 'ana@x.com', password: 'senha-forte' })).status, 200);
  assert.equal((await ana.get('/api/catalog')).body.meta.total, 0); // nada é publicado sem o administrador
  // Uma fonte por vez: ligar a segunda desliga a primeira.
  sources.sort((a, b) => a.name.localeCompare(b.name));
  const saved = [];
  for (const l of [...sources, sources[0]]) {
    await adm.agent.patch(`/api/admin/sources/${l.id}`).send({ active: true });
    saved.push((await ana.get('/api/profiles/p-ana/my-list')).body.data.map((x) => x.id));
  }
  assert.deepEqual(saved, [['b1'], ['a2'], ['b1']]);
  assert.equal((await ana.get('/api/profiles/p-ana/progress')).body.data[0].pct, 0.5);
});

test('migração 003: de várias fontes ativas sobra uma, e a próxima sincronização agrupa os episódios antigos', async (t) => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tp-mig3-')), 'a.db');
  const src = await source((req, res) => { res.setHeader('etag', '"1"'); if (req.headers['if-none-match']) { res.statusCode = 304; return res.end(); } return res.end('#EXTM3U\n#EXTINF:-1 group-title="Séries",Vila S01E01\nhttp://m/series/1.mp4'); });
  const db = openDatabase(file);
  db.exec('CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  for (const f of ['001_initial.sql', '002_central_catalog.sql']) { db.exec(fs.readFileSync(new URL(`../../database/migrations/${f}`, import.meta.url), 'utf8')); db.prepare("INSERT INTO schema_migrations VALUES (?, 'x')").run(f); }
  const T = '2026-12-22T00:00:00.000Z';
  const list = db.prepare("INSERT INTO lists (id, user_id, name, origin, source_url, etag, status, active, refresh_interval_hours, next_refresh_at, created_at, updated_at) VALUES (?, 'system', ?, ?, ?, '\"1\"', 'ready', 1, ?, ?, ?, ?)");
  list.run('l-up', 'Arquivo', 'upload', null, 0, null, T, T); list.run('l-vazia', 'Vazia', 'link', 'http://b.com/l', 12, '2099-01-01', T, T); list.run('l-link', 'Link', 'link', src.url('/l'), 12, '2099-01-01', T, T);
  const seq = db.prepare("INSERT INTO contents (id, owner_id, url_key, url, title, type, search_title, added_at, updated_at) VALUES ('e1', 'system', 'http://m/series/1.mp4', 'http://m/series/1.mp4', 'Vila S01E01', 'serie', 'vila s01e01', ?, ?) RETURNING seq").pluck().get(T, T);
  for (const l of ['l-up', 'l-link']) db.prepare("INSERT INTO list_contents VALUES (?, ?, 0, 'x')").run(l, seq);
  db.close();
  const s = setup({ DATABASE_FILE: file, LINK_DEV_ALLOW_PRIVATE: src.host }); t.after(async () => { await s.close(); await src.close(); });
  assert.deepEqual(s.db.prepare('SELECT id FROM lists WHERE active = 1').pluck().all(), ['l-link']);
  s.services.lists.refreshDue(); await s.services.lists.idle();
  const { agent } = await s.user();
  const [serie] = (await agent.get('/api/catalog')).body.data;
  assert.deepEqual([serie.title, serie.kind], ['Vila', 'series']);
  assert.equal((await agent.get(`/api/catalog/series/${serie.id}/episodes`)).body.data[0].id, 'e1'); // mesmo título de antes: progresso preservado
});
