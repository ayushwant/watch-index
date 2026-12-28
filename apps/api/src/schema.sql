-- WatchIndex v Final · Single Turso (libSQL / SQLite) Schema
-- Keeps full ~450k-550k titles including is_adult = 1 (off by default),
-- capped top-12 cast + core crew, precomputed facet_counts, and household state.

CREATE TABLE IF NOT EXISTS titles (
  uid INTEGER PRIMARY KEY,
  imdb_id TEXT UNIQUE,
  tmdb_id INTEGER,
  anilist_id INTEGER,
  mal_id INTEGER,
  kind TEXT NOT NULL,
  category_tags_json TEXT NOT NULL DEFAULT '[]',
  is_adult INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Released',
  title TEXT NOT NULL,
  original_title TEXT,
  synopsis TEXT,
  release_date TEXT,
  release_year INTEGER,
  end_year INTEGER,
  runtime_min INTEGER,
  season_count INTEGER,
  episode_count INTEGER,
  total_binge_min INTEGER,
  imdb_rating REAL,
  imdb_votes INTEGER NOT NULL DEFAULT 0,
  tmdb_score REAL,
  anilist_score REAL,
  anilist_favourites INTEGER NOT NULL DEFAULT 0,
  mal_score REAL,
  rt_score INTEGER,
  metacritic_score INTEGER,
  weighted_score REAL,
  hidden_gem_score REAL,
  pacing_score INTEGER,
  tone_score INTEGER,
  original_language TEXT,
  origin_countries_json TEXT NOT NULL DEFAULT '[]',
  genres_json TEXT NOT NULL DEFAULT '[]',
  subgenres_json TEXT NOT NULL DEFAULT '[]',
  movements_json TEXT NOT NULL DEFAULT '[]',
  anime_season TEXT,
  demographic TEXT,
  source_material TEXT,
  budget_usd INTEGER,
  revenue_usd INTEGER,
  roi_ratio REAL,
  is_bw INTEGER NOT NULL DEFAULT 0,
  collection_id INTEGER,
  collection_name TEXT,
  poster_path TEXT,
  backdrop_path TEXT,
  anilist_cover_url TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE VIRTUAL TABLE IF NOT EXISTS titles_fts USING fts5(
  title,
  original_title,
  synopsis,
  content='titles',
  content_rowid='uid'
);

CREATE TRIGGER IF NOT EXISTS titles_ai AFTER INSERT ON titles BEGIN
  INSERT INTO titles_fts(rowid, title, original_title, synopsis)
  VALUES (new.uid, new.title, COALESCE(new.original_title, ''), COALESCE(new.synopsis, ''));
END;

CREATE TRIGGER IF NOT EXISTS titles_ad AFTER DELETE ON titles BEGIN
  INSERT INTO titles_fts(titles_fts, rowid, title, original_title, synopsis)
  VALUES ('delete', old.uid, old.title, COALESCE(old.original_title, ''), COALESCE(old.synopsis, ''));
END;

CREATE TRIGGER IF NOT EXISTS titles_au AFTER UPDATE ON titles BEGIN
  INSERT INTO titles_fts(titles_fts, rowid, title, original_title, synopsis)
  VALUES ('delete', old.uid, old.title, COALESCE(old.original_title, ''), COALESCE(old.synopsis, ''));
  INSERT INTO titles_fts(rowid, title, original_title, synopsis)
  VALUES (new.uid, new.title, COALESCE(new.original_title, ''), COALESCE(new.synopsis, ''));
END;

CREATE TABLE IF NOT EXISTS people (
  person_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  imdb_nconst TEXT,
  tmdb_person_id INTEGER
);

CREATE TABLE IF NOT EXISTS title_credits (
  uid INTEGER NOT NULL,
  person_id INTEGER NOT NULL,
  role TEXT NOT NULL,
  character_name TEXT,
  billing_order INTEGER NOT NULL DEFAULT 99,
  PRIMARY KEY (uid, person_id, role),
  FOREIGN KEY (uid) REFERENCES titles(uid) ON DELETE CASCADE,
  FOREIGN KEY (person_id) REFERENCES people(person_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tags (
  tag_id INTEGER PRIMARY KEY,
  label TEXT NOT NULL,
  tag_type TEXT NOT NULL,
  UNIQUE (label, tag_type)
);

CREATE TABLE IF NOT EXISTS title_tags (
  uid INTEGER NOT NULL,
  tag_id INTEGER NOT NULL,
  rank INTEGER,
  is_spoiler INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (uid, tag_id),
  FOREIGN KEY (uid) REFERENCES titles(uid) ON DELETE CASCADE,
  FOREIGN KEY (tag_id) REFERENCES tags(tag_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS companies (
  company_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  company_type TEXT NOT NULL,
  UNIQUE (name, company_type)
);

CREATE TABLE IF NOT EXISTS title_companies (
  uid INTEGER NOT NULL,
  company_id INTEGER NOT NULL,
  PRIMARY KEY (uid, company_id),
  FOREIGN KEY (uid) REFERENCES titles(uid) ON DELETE CASCADE,
  FOREIGN KEY (company_id) REFERENCES companies(company_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS title_certs (
  uid INTEGER NOT NULL,
  country TEXT NOT NULL,
  cert TEXT NOT NULL,
  PRIMARY KEY (uid, country),
  FOREIGN KEY (uid) REFERENCES titles(uid) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS title_providers (
  uid INTEGER NOT NULL,
  country TEXT NOT NULL,
  provider_name TEXT NOT NULL,
  mode TEXT NOT NULL,
  PRIMARY KEY (uid, country, provider_name, mode),
  FOREIGN KEY (uid) REFERENCES titles(uid) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS title_awards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid INTEGER NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL,
  year INTEGER,
  result TEXT NOT NULL,
  FOREIGN KEY (uid) REFERENCES titles(uid) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS title_locations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid INTEGER NOT NULL,
  loc_type TEXT NOT NULL,
  label TEXT NOT NULL,
  FOREIGN KEY (uid) REFERENCES titles(uid) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS anime_cours (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid INTEGER NOT NULL,
  title TEXT NOT NULL,
  format TEXT NOT NULL,
  season TEXT,
  season_year INTEGER,
  episodes INTEGER,
  score REAL,
  relation_order INTEGER NOT NULL DEFAULT 1,
  episodes_json TEXT NOT NULL DEFAULT '[]',
  FOREIGN KEY (uid) REFERENCES titles(uid) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS facet_counts (
  facet_key TEXT NOT NULL,
  value TEXT NOT NULL,
  include_adult INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL,
  PRIMARY KEY (facet_key, value, include_adult)
);

CREATE TABLE IF NOT EXISTS source_health (
  source TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  status TEXT NOT NULL,
  latency_ms INTEGER,
  record_count INTEGER NOT NULL DEFAULT 0,
  last_sync_at TEXT,
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS sync_runs (
  run_id INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  trigger_type TEXT NOT NULL,
  status TEXT NOT NULL,
  rows_total INTEGER NOT NULL DEFAULT 0,
  db_size_mb REAL,
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  default_country TEXT NOT NULL DEFAULT 'IN',
  theme_mode TEXT NOT NULL DEFAULT 'light',
  color_palette TEXT NOT NULL DEFAULT 'catalog-blue',
  archival_plates_only INTEGER NOT NULL DEFAULT 0,
  theme_accent TEXT NOT NULL DEFAULT '#2c5ab0',
  theme_page TEXT NOT NULL DEFAULT '#f6f8fb',
  theme_adaptive INTEGER NOT NULL DEFAULT 0,
  theme_strength INTEGER NOT NULL DEFAULT 22,
  theme_image_color TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_title_state (
  user_id TEXT NOT NULL,
  uid INTEGER NOT NULL,
  status TEXT,
  rating REAL,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  progress_ep INTEGER,
  note TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, uid),
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (uid) REFERENCES titles(uid) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS lists (
  list_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'shared',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS list_items (
  list_id TEXT NOT NULL,
  uid INTEGER NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (list_id, uid),
  FOREIGN KEY (list_id) REFERENCES lists(list_id) ON DELETE CASCADE,
  FOREIGN KEY (uid) REFERENCES titles(uid) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS saved_filters (
  filter_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  query_ast_json TEXT NOT NULL,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- Covering B-tree indexes tuned for sub-150ms filtering on 500k titles
CREATE INDEX IF NOT EXISTS idx_titles_adult_weighted ON titles(is_adult, weighted_score DESC, imdb_votes DESC);
CREATE INDEX IF NOT EXISTS idx_titles_adult_kind_year ON titles(is_adult, kind, release_year DESC, weighted_score DESC);
CREATE INDEX IF NOT EXISTS idx_titles_adult_lang_runtime ON titles(is_adult, original_language, runtime_min);
CREATE INDEX IF NOT EXISTS idx_titles_imdb_rating ON titles(is_adult, imdb_rating DESC, imdb_votes DESC);
CREATE INDEX IF NOT EXISTS idx_titles_gem ON titles(is_adult, hidden_gem_score DESC);
CREATE INDEX IF NOT EXISTS idx_titles_collection ON titles(collection_id);
CREATE INDEX IF NOT EXISTS idx_titles_tmdb ON titles(tmdb_id);
CREATE INDEX IF NOT EXISTS idx_credits_person ON title_credits(person_id, role, uid);
CREATE INDEX IF NOT EXISTS idx_credits_uid ON title_credits(uid, role, billing_order);
CREATE INDEX IF NOT EXISTS idx_title_tags_tag ON title_tags(tag_id, rank DESC, uid);
CREATE INDEX IF NOT EXISTS idx_title_companies_company ON title_companies(company_id, uid);
CREATE INDEX IF NOT EXISTS idx_providers_lookup ON title_providers(country, provider_name, mode, uid);
CREATE INDEX IF NOT EXISTS idx_certs_lookup ON title_certs(country, cert, uid);
CREATE INDEX IF NOT EXISTS idx_awards_uid ON title_awards(uid, body, result);
CREATE INDEX IF NOT EXISTS idx_locations_uid ON title_locations(uid);
CREATE INDEX IF NOT EXISTS idx_cours_uid ON anime_cours(uid, relation_order);
CREATE INDEX IF NOT EXISTS idx_user_state_uid ON user_title_state(uid, status, rating);
