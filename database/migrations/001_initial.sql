-- Contas ---------------------------------------------------------------
CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

-- Dona do catálogo de demonstração. O hash inválido impede qualquer login.
INSERT INTO users VALUES ('system', 'TelaPlay+', 'system@invalid', '!', '2026-01-01T00:00:00.000Z');

CREATE TABLE sessions (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  device     TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE user_settings (
  user_id               TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  show_demo_catalog     INTEGER NOT NULL DEFAULT 0 CHECK (show_demo_catalog IN (0, 1)),
  default_refresh_hours INTEGER NOT NULL DEFAULT 0 CHECK (default_refresh_hours >= 0)
);

CREATE TABLE profiles (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  color      TEXT NOT NULL,
  kids       INTEGER NOT NULL DEFAULT 0 CHECK (kids IN (0, 1)),
  max_rating TEXT NOT NULL DEFAULT '18' CHECK (max_rating IN ('L', '10', '12', '14', '16', '18')),
  autoplay   INTEGER NOT NULL DEFAULT 1 CHECK (autoplay IN (0, 1)),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_profiles_user ON profiles(user_id);

-- Listas e conteúdos ----------------------------------------------------
CREATE TABLE lists (
  id                     TEXT PRIMARY KEY,
  user_id                TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name                   TEXT NOT NULL,
  origin                 TEXT NOT NULL CHECK (origin IN ('upload', 'link')),
  file_name              TEXT,
  source_url             TEXT,
  content_hash           TEXT,
  etag                   TEXT,
  last_modified          TEXT,
  format                 TEXT,
  active                 INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  status                 TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'ready', 'error')),
  refresh_interval_hours INTEGER NOT NULL DEFAULT 0 CHECK (refresh_interval_hours >= 0),
  next_refresh_at        TEXT,
  last_processed_at      TEXT,
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL,
  CHECK ((origin = 'link') = (source_url IS NOT NULL))
);
CREATE UNIQUE INDEX idx_lists_user_url ON lists(user_id, source_url) WHERE source_url IS NOT NULL;
CREATE UNIQUE INDEX idx_lists_user_hash ON lists(user_id, content_hash) WHERE origin = 'upload' AND content_hash IS NOT NULL;
CREATE INDEX idx_lists_refresh ON lists(next_refresh_at) WHERE next_refresh_at IS NOT NULL;

-- Um conteúdo existe uma vez por conta (url_key), mesmo que apareça em várias listas.
CREATE TABLE contents (
  seq             INTEGER PRIMARY KEY,
  id              TEXT NOT NULL UNIQUE,
  owner_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  url_key         TEXT NOT NULL,
  url             TEXT NOT NULL,
  title           TEXT NOT NULL,
  type            TEXT NOT NULL CHECK (type IN ('canal', 'filme', 'serie', 'curta')),
  image           TEXT,
  year            INTEGER,
  duration        INTEGER,
  rating          TEXT CHECK (rating IN ('L', '10', '12', '14', '16', '18')),
  synopsis        TEXT,
  external_id     TEXT,
  series_title    TEXT,
  season          INTEGER,
  episode         INTEGER,
  featured        INTEGER NOT NULL DEFAULT 0,
  metadata        TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata)),
  search_title    TEXT NOT NULL,
  search_cast     TEXT NOT NULL DEFAULT '',
  search_director TEXT NOT NULL DEFAULT '',
  added_at        TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  UNIQUE (owner_id, url_key)
);
CREATE INDEX idx_contents_recent ON contents(owner_id, added_at DESC, seq);
CREATE INDEX idx_contents_type ON contents(owner_id, type, added_at DESC, seq);
CREATE INDEX idx_contents_series ON contents(owner_id, series_title, season, episode) WHERE series_title IS NOT NULL;

CREATE TABLE categories (
  id       INTEGER PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug     TEXT NOT NULL,
  name     TEXT NOT NULL,
  section  TEXT,
  UNIQUE (owner_id, slug)
);
CREATE INDEX idx_categories_section ON categories(section, owner_id);

CREATE TABLE content_categories (
  content_seq INTEGER NOT NULL REFERENCES contents(seq) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (content_seq, category_id)
) WITHOUT ROWID;
CREATE INDEX idx_content_categories_category ON content_categories(category_id, content_seq);

-- Relação N:N entre listas e conteúdos. run_id marca a última execução que viu o item.
CREATE TABLE list_contents (
  list_id     TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  content_seq INTEGER NOT NULL REFERENCES contents(seq) ON DELETE CASCADE,
  position    INTEGER NOT NULL,
  run_id      TEXT NOT NULL,
  PRIMARY KEY (list_id, content_seq)
) WITHOUT ROWID;
CREATE INDEX idx_list_contents_content ON list_contents(content_seq, list_id);

CREATE TABLE import_runs (
  id            TEXT PRIMARY KEY,
  list_id       TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  trigger       TEXT NOT NULL CHECK (trigger IN ('initial', 'manual', 'scheduled')),
  status        TEXT NOT NULL CHECK (status IN ('pending', 'running', 'success', 'error')),
  phase         TEXT,
  progress      INTEGER NOT NULL DEFAULT 0,
  format        TEXT,
  total         INTEGER NOT NULL DEFAULT 0,
  processed     INTEGER NOT NULL DEFAULT 0,
  duplicated    INTEGER NOT NULL DEFAULT 0,
  rejected      INTEGER NOT NULL DEFAULT 0,
  stored        INTEGER NOT NULL DEFAULT 0,
  added         INTEGER NOT NULL DEFAULT 0,
  removed       INTEGER NOT NULL DEFAULT 0,
  unchanged     INTEGER NOT NULL DEFAULT 0 CHECK (unchanged IN (0, 1)),
  issues        TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(issues)),
  error_code    TEXT,
  error_message TEXT,
  created_at    TEXT NOT NULL,
  started_at    TEXT,
  finished_at   TEXT
);
CREATE INDEX idx_runs_list ON import_runs(list_id, created_at DESC);
CREATE INDEX idx_runs_user ON import_runs(user_id, created_at DESC);

-- Biblioteca por perfil --------------------------------------------------
CREATE TABLE my_list (
  profile_id  TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  content_seq INTEGER NOT NULL REFERENCES contents(seq) ON DELETE CASCADE,
  added_at    INTEGER NOT NULL,
  PRIMARY KEY (profile_id, content_seq)
) WITHOUT ROWID;
CREATE INDEX idx_my_list_content ON my_list(content_seq);

CREATE TABLE watch_progress (
  profile_id  TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  content_seq INTEGER NOT NULL REFERENCES contents(seq) ON DELETE CASCADE,
  position    REAL NOT NULL,
  duration    REAL NOT NULL,
  hidden      INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (profile_id, content_seq)
) WITHOUT ROWID;
CREATE INDEX idx_progress_content ON watch_progress(content_seq);

CREATE TABLE search_history (
  profile_id  TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  term_key    TEXT NOT NULL,
  term        TEXT NOT NULL,
  searched_at INTEGER NOT NULL,
  PRIMARY KEY (profile_id, term_key)
) WITHOUT ROWID;

CREATE TABLE notifications (
  id         TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  kind       TEXT NOT NULL DEFAULT 'info',
  read       INTEGER NOT NULL DEFAULT 0 CHECK (read IN (0, 1)),
  at         INTEGER NOT NULL
);
CREATE INDEX idx_notifications_profile ON notifications(profile_id, at DESC);

CREATE TABLE support_requests (
  protocol    TEXT PRIMARY KEY,
  profile_id  TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  category    TEXT NOT NULL,
  subject     TEXT NOT NULL,
  description TEXT NOT NULL,
  email       TEXT NOT NULL,
  context     TEXT NOT NULL,
  at          INTEGER NOT NULL
);
CREATE INDEX idx_support_profile ON support_requests(profile_id, at DESC);
