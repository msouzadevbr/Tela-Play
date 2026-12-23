-- Catálogo central: as listas deixam de ser de cada cliente e passam a ser fontes do sistema, cuidadas pelo administrador.
-- O dono do catálogo é o usuário interno "system" (criado na 001).

-- Contas ---------------------------------------------------------------
ALTER TABLE users ADD COLUMN username TEXT;
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'client' CHECK (role IN ('client', 'admin'));
ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)); -- 0 = sem acesso ao catálogo
CREATE UNIQUE INDEX idx_users_username ON users(username COLLATE NOCASE) WHERE username IS NOT NULL;

-- Configurações do sistema (valem para todos).
CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;

-- Fontes ---------------------------------------------------------------
ALTER TABLE lists ADD COLUMN failures INTEGER NOT NULL DEFAULT 0; -- falhas seguidas; zera quando a fonte responde
ALTER TABLE lists ADD COLUMN imported_from TEXT;                  -- conta de onde a lista veio nesta migration
ALTER TABLE import_runs ADD COLUMN by_type TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(by_type));

-- Listas que já existiam ------------------------------------------------
-- Viram fontes centrais DESATIVADAS: podem ter links particulares, então só aparecem para todos se o administrador ativar.
-- A mesma lista em duas contas vira uma só; o mesmo vale para títulos e categorias. Minha Lista e progresso são mantidos.
CREATE TEMP TABLE list_map AS
  SELECT id AS old_id, first_value(id) OVER (
    PARTITION BY CASE WHEN source_url IS NOT NULL THEN 'l' || source_url WHEN content_hash IS NOT NULL THEN 'u' || content_hash ELSE 'i' || id END
    ORDER BY last_processed_at IS NULL, last_processed_at DESC, rowid) AS new_id
  FROM lists WHERE user_id <> 'system';
CREATE INDEX temp.idx_list_map ON list_map(old_id);
CREATE TEMP TABLE content_map AS
  SELECT seq AS old_seq, first_value(seq) OVER (PARTITION BY url_key ORDER BY updated_at DESC, seq) AS new_seq
  FROM contents WHERE owner_id <> 'system';
CREATE INDEX temp.idx_content_map ON content_map(old_seq);
CREATE TEMP TABLE category_map AS
  SELECT id AS old_id, min(id) OVER (PARTITION BY slug) AS new_id FROM categories WHERE owner_id <> 'system';
CREATE INDEX temp.idx_category_map ON category_map(old_id);

INSERT OR IGNORE INTO list_contents (list_id, content_seq, position, run_id)
  SELECT lm.new_id, cm.new_seq, lc.position, lc.run_id FROM list_contents lc
  JOIN list_map lm ON lm.old_id = lc.list_id JOIN content_map cm ON cm.old_seq = lc.content_seq
  WHERE lm.new_id <> lm.old_id OR cm.new_seq <> cm.old_seq;
INSERT OR IGNORE INTO my_list (profile_id, content_seq, added_at)
  SELECT m.profile_id, cm.new_seq, m.added_at FROM my_list m JOIN content_map cm ON cm.old_seq = m.content_seq WHERE cm.new_seq <> cm.old_seq;
INSERT INTO watch_progress (profile_id, content_seq, position, duration, hidden, updated_at)
  SELECT w.profile_id, cm.new_seq, w.position, w.duration, w.hidden, w.updated_at FROM watch_progress w JOIN content_map cm ON cm.old_seq = w.content_seq
  WHERE cm.new_seq <> cm.old_seq
  ON CONFLICT (profile_id, content_seq) DO UPDATE SET position = excluded.position, duration = excluded.duration, hidden = excluded.hidden, updated_at = excluded.updated_at
  WHERE excluded.updated_at > watch_progress.updated_at;
INSERT OR IGNORE INTO content_categories (content_seq, category_id, position)
  SELECT cc.content_seq, km.new_id, cc.position FROM content_categories cc JOIN category_map km ON km.old_id = cc.category_id WHERE km.new_id <> km.old_id;

UPDATE import_runs SET list_id = (SELECT new_id FROM list_map WHERE old_id = list_id), user_id = 'system' WHERE user_id <> 'system';
DELETE FROM contents WHERE seq IN (SELECT old_seq FROM content_map WHERE new_seq <> old_seq);
DELETE FROM categories WHERE id IN (SELECT old_id FROM category_map WHERE new_id <> old_id);
DELETE FROM lists WHERE id IN (SELECT old_id FROM list_map WHERE new_id <> old_id);
UPDATE contents SET owner_id = 'system' WHERE owner_id <> 'system';
-- Uma categoria pode já existir no catálogo de demonstração com o mesmo nome.
INSERT OR IGNORE INTO content_categories (content_seq, category_id, position)
  SELECT cc.content_seq, s.id, cc.position FROM content_categories cc JOIN categories k ON k.id = cc.category_id AND k.owner_id <> 'system'
  JOIN categories s ON s.owner_id = 'system' AND s.slug = k.slug;
DELETE FROM categories WHERE owner_id <> 'system' AND slug IN (SELECT slug FROM categories WHERE owner_id = 'system');
UPDATE categories SET owner_id = 'system' WHERE owner_id <> 'system';
UPDATE lists SET active = 0, imported_from = (SELECT email FROM users WHERE id = user_id), user_id = 'system' WHERE user_id <> 'system';

DROP TABLE list_map; DROP TABLE content_map; DROP TABLE category_map;

-- O catálogo de demonstração passa a ser mais uma fonte, desligada até o administrador ativar.
UPDATE lists SET active = 0 WHERE id = 'demo';
-- As opções por conta (intervalo padrão e demonstração) agora são do sistema.
DROP TABLE user_settings;
