// Shared database schema definitions.
// SQLite is the local/default driver. PostgreSQL is used when DATABASE_URL is set (Neon in production).

export const SQLITE_SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  artist_name TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  avatar_path TEXT,
  role TEXT NOT NULL DEFAULT 'artist' CHECK(role IN ('artist','judge','moderator','admin')),
  can_judge INTEGER NOT NULL DEFAULT 0,
  discord_id TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS rounds(
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  theme TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK(status IN ('upcoming','open','judging','completed')),
  deadline TEXT,
  rules TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS submissions(
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  round_id INTEGER NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  audio_path TEXT,
  audio_mime TEXT,
  audio_url TEXT,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id,round_id),
  CHECK(audio_path IS NOT NULL OR audio_url IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS matchups(
  id INTEGER PRIMARY KEY,
  round_id INTEGER NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  submission_a_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  submission_b_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','live','judging','completed')),
  scheduled_at TEXT,
  winner_submission_id INTEGER REFERENCES submissions(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  CHECK(submission_a_id <> submission_b_id)
);

CREATE TABLE IF NOT EXISTS scores(
  id INTEGER PRIMARY KEY,
  matchup_id INTEGER NOT NULL REFERENCES matchups(id) ON DELETE CASCADE,
  judge_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  lyrics INTEGER NOT NULL CHECK(lyrics BETWEEN 0 AND 10),
  flow INTEGER NOT NULL CHECK(flow BETWEEN 0 AND 10),
  production INTEGER NOT NULL CHECK(production BETWEEN 0 AND 10),
  originality INTEGER NOT NULL CHECK(originality BETWEEN 0 AND 10),
  impact INTEGER NOT NULL CHECK(impact BETWEEN 0 AND 10),
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(matchup_id,judge_id,submission_id)
);

CREATE TABLE IF NOT EXISTS reviews(
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  artist_name TEXT NOT NULL,
  audio_path TEXT,
  audio_mime TEXT,
  audio_url TEXT,
  genre TEXT NOT NULL DEFAULT '',
  feedback_request TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','open','closed','rejected')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(audio_path IS NOT NULL OR audio_url IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS review_feedback(
  id INTEGER PRIMARY KEY,
  review_id INTEGER NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS discord_links(
  code TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS notifications(
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT
);

CREATE TABLE IF NOT EXISTS app_meta(
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sub_round ON submissions(round_id,status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_artist_name ON users(artist_name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_match_round ON matchups(round_id,status);
CREATE INDEX IF NOT EXISTS idx_scores_match ON scores(matchup_id);
CREATE INDEX IF NOT EXISTS idx_reviews_status ON reviews(status);
CREATE INDEX IF NOT EXISTS idx_notifications_unsent ON notifications(sent_at);
`;

export const POSTGRES_SCHEMA = `
CREATE TABLE IF NOT EXISTS users(
  id BIGSERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  artist_name TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  avatar_path TEXT,
  role TEXT NOT NULL DEFAULT 'artist' CHECK(role IN ('artist','judge','moderator','admin')),
  can_judge INTEGER NOT NULL DEFAULT 0,
  discord_id TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS rounds(
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  theme TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK(status IN ('upcoming','open','judging','completed')),
  deadline TIMESTAMPTZ,
  rules TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS submissions(
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  round_id BIGINT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  audio_path TEXT,
  audio_mime TEXT,
  audio_url TEXT,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id,round_id),
  CHECK(audio_path IS NOT NULL OR audio_url IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS matchups(
  id BIGSERIAL PRIMARY KEY,
  round_id BIGINT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  submission_a_id BIGINT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  submission_b_id BIGINT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','live','judging','completed')),
  scheduled_at TIMESTAMPTZ,
  winner_submission_id BIGINT REFERENCES submissions(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMPTZ,
  CHECK(submission_a_id <> submission_b_id)
);

CREATE TABLE IF NOT EXISTS scores(
  id BIGSERIAL PRIMARY KEY,
  matchup_id BIGINT NOT NULL REFERENCES matchups(id) ON DELETE CASCADE,
  judge_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  submission_id BIGINT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  lyrics INTEGER NOT NULL CHECK(lyrics BETWEEN 0 AND 10),
  flow INTEGER NOT NULL CHECK(flow BETWEEN 0 AND 10),
  production INTEGER NOT NULL CHECK(production BETWEEN 0 AND 10),
  originality INTEGER NOT NULL CHECK(originality BETWEEN 0 AND 10),
  impact INTEGER NOT NULL CHECK(impact BETWEEN 0 AND 10),
  comment TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(matchup_id,judge_id,submission_id)
);

CREATE TABLE IF NOT EXISTS reviews(
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  artist_name TEXT NOT NULL,
  audio_path TEXT,
  audio_mime TEXT,
  audio_url TEXT,
  genre TEXT NOT NULL DEFAULT '',
  feedback_request TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','open','closed','rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(audio_path IS NOT NULL OR audio_url IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS review_feedback(
  id BIGSERIAL PRIMARY KEY,
  review_id BIGINT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS discord_links(
  code TEXT PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS notifications(
  id BIGSERIAL PRIMARY KEY,
  type TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS app_meta(
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sub_round ON submissions(round_id,status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_artist_name ON users(LOWER(artist_name));
CREATE INDEX IF NOT EXISTS idx_match_round ON matchups(round_id,status);
CREATE INDEX IF NOT EXISTS idx_scores_match ON scores(matchup_id);
CREATE INDEX IF NOT EXISTS idx_reviews_status ON reviews(status);
CREATE INDEX IF NOT EXISTS idx_notifications_unsent ON notifications(sent_at);
`;

// Ordered for foreign-key-safe inserts during migration.
export const MIGRATION_TABLES = [
  {name:'users',primaryKey:'id',serial:true,columns:['id','email','password_hash','artist_name','bio','avatar_path','role','can_judge','discord_id','created_at']},
  {name:'rounds',primaryKey:'id',serial:true,columns:['id','name','theme','status','deadline','rules','created_at']},
  {name:'submissions',primaryKey:'id',serial:true,columns:['id','user_id','round_id','title','audio_path','audio_mime','audio_url','notes','status','created_at']},
  {name:'matchups',primaryKey:'id',serial:true,columns:['id','round_id','submission_a_id','submission_b_id','status','scheduled_at','winner_submission_id','created_at','completed_at']},
  {name:'scores',primaryKey:'id',serial:true,columns:['id','matchup_id','judge_id','submission_id','lyrics','flow','production','originality','impact','comment','created_at','updated_at']},
  {name:'reviews',primaryKey:'id',serial:true,columns:['id','user_id','artist_name','audio_path','audio_mime','audio_url','genre','feedback_request','status','created_at']},
  {name:'review_feedback',primaryKey:'id',serial:true,columns:['id','review_id','user_id','body','created_at']},
  {name:'discord_links',primaryKey:'code',serial:false,columns:['code','user_id','expires_at','used_at','created_at']},
  {name:'notifications',primaryKey:'id',serial:true,columns:['id','type','payload','created_at','sent_at']},
  {name:'app_meta',primaryKey:'key',serial:false,columns:['key','value']}
];

export const ID_TABLES = new Set(MIGRATION_TABLES.filter(t=>t.serial).map(t=>t.name));
