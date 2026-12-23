-- Fonte única, séries com temporadas e episódios, e importação que só regrava o que mudou.

-- Séries ---------------------------------------------------------------
-- 'title': filme, canal, curta. 'series': a série em si, montada a partir dos episódios da lista. 'episode': um episódio dela.
ALTER TABLE contents ADD COLUMN kind TEXT NOT NULL DEFAULT 'title' CHECK (kind IN ('title', 'series', 'episode'));
ALTER TABLE contents ADD COLUMN parent_seq INTEGER REFERENCES contents(seq) ON DELETE CASCADE;
CREATE INDEX idx_contents_parent ON contents(parent_seq, season, episode, seq) WHERE parent_seq IS NOT NULL;

-- As telas nunca listam episódios soltos: os índices de navegação ficam só com títulos e séries.
DROP INDEX idx_contents_recent;
DROP INDEX idx_contents_type;
DROP INDEX idx_contents_series; -- trocado por idx_contents_parent
CREATE INDEX idx_contents_recent ON contents(owner_id, added_at DESC, seq) WHERE kind <> 'episode';
CREATE INDEX idx_contents_type ON contents(owner_id, type, added_at DESC, seq) WHERE kind <> 'episode';

-- Temporadas publicadas de cada série. "season" nula: a lista não informou a temporada.
CREATE VIEW seasons AS
  SELECT e.parent_seq AS series_seq, e.season, count(*) AS episodes FROM contents e
  WHERE e.kind = 'episode' AND EXISTS (SELECT 1 FROM list_contents lc JOIN lists l ON l.id = lc.list_id WHERE lc.content_seq = e.seq AND l.active = 1)
  GROUP BY e.parent_seq, e.season;

-- Importação incremental -------------------------------------------------
ALTER TABLE contents ADD COLUMN fingerprint TEXT; -- resumo do registro da lista; igual = nada a regravar
ALTER TABLE import_runs ADD COLUMN updated INTEGER NOT NULL DEFAULT 0;

-- Fonte única ------------------------------------------------------------
-- Só uma fonte fica ativa. Se havia várias, continua a que tem link e mais títulos; as outras ficam guardadas, desligadas.
UPDATE lists SET active = 0 WHERE active = 1 AND id <> (
  SELECT l.id FROM lists l WHERE l.active = 1
  ORDER BY l.origin = 'link' DESC, (SELECT count(*) FROM list_contents lc WHERE lc.list_id = l.id) DESC, l.rowid LIMIT 1);
CREATE UNIQUE INDEX idx_lists_single_active ON lists(active) WHERE active = 1;
DELETE FROM app_settings WHERE key = 'default_refresh_hours'; -- o intervalo agora é da própria fonte

-- Baixa tudo de novo na próxima atualização, para agrupar os episódios que já estavam no catálogo.
UPDATE lists SET etag = NULL, last_modified = NULL;
UPDATE lists SET next_refresh_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE active = 1 AND origin = 'link' AND refresh_interval_hours > 0;
