-- 《你画我猜》全栈关系型数据库 Schema (SQLite 3 / Node native node:sqlite)
-- 规范对齐 game-api-for-frontend.md 第 8 节数据模型

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- 1. 游戏用户表 (GameUser)
CREATE TABLE IF NOT EXISTS users (
  uid TEXT PRIMARY KEY,
  user_name TEXT NOT NULL,
  avatar_url TEXT NOT NULL DEFAULT '/static/avatars/av_1.png',
  game_code TEXT NOT NULL DEFAULT 'draw',
  level INTEGER NOT NULL DEFAULT 1,
  exp INTEGER NOT NULL DEFAULT 0,
  coin INTEGER NOT NULL DEFAULT 500,
  diamond INTEGER NOT NULL DEFAULT 20,
  total_games INTEGER NOT NULL DEFAULT 0,
  total_wins INTEGER NOT NULL DEFAULT 0,
  total_score INTEGER NOT NULL DEFAULT 0,
  best_score INTEGER NOT NULL DEFAULT 0,
  best_rank INTEGER NOT NULL DEFAULT 0,
  draw_count INTEGER NOT NULL DEFAULT 0,
  guess_correct_count INTEGER NOT NULL DEFAULT 0,
  total_likes INTEGER NOT NULL DEFAULT 0,
  fastest_guess_ms INTEGER NOT NULL DEFAULT 0,
  ban_status INTEGER NOT NULL DEFAULT 0,
  ban_expire_time TEXT,
  ban_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_users_score ON users(game_code, total_score DESC);
CREATE INDEX IF NOT EXISTS idx_users_draw ON users(game_code, draw_count DESC);
CREATE INDEX IF NOT EXISTS idx_users_guess ON users(game_code, guess_correct_count DESC);

-- 2. 画猜题库表
CREATE TABLE IF NOT EXISTS words (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  word TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT '普通',
  hint TEXT NOT NULL DEFAULT '',
  difficulty INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_words_category ON words(category);

-- 3. 房间持久化元数据表
CREATE TABLE IF NOT EXISTS rooms (
  room_id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL UNIQUE,
  room_name TEXT NOT NULL,
  game_code TEXT NOT NULL DEFAULT 'draw',
  creator_id TEXT NOT NULL,
  max_players INTEGER NOT NULL DEFAULT 6,
  round_count INTEGER NOT NULL DEFAULT 3,
  round_time INTEGER NOT NULL DEFAULT 60,
  difficulty TEXT NOT NULL DEFAULT '普通',
  game_mode TEXT NOT NULL DEFAULT 'classic',
  is_public INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'WAITING',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_rooms_public_status ON rooms(game_code, is_public, status);

-- 4. 画作与笔迹矢量轨迹表 (支持毫秒级笔迹回放)
CREATE TABLE IF NOT EXISTS paintings (
  paint_id TEXT PRIMARY KEY,
  room_id TEXT,
  painter_uid TEXT NOT NULL,
  painter_name TEXT NOT NULL DEFAULT '',
  word_name TEXT NOT NULL,
  strokes_json TEXT NOT NULL,
  likes_count INTEGER NOT NULL DEFAULT 0,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  is_ai INTEGER NOT NULL DEFAULT 0,
  owner_uid TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_paintings_painter ON paintings(painter_uid, created_at DESC);

-- 旧版 is_favorite 没有对应用户，不推断历史收藏。个人收藏只引用原画。
CREATE TABLE IF NOT EXISTS painting_favorites (
  uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  paint_id TEXT NOT NULL REFERENCES paintings(paint_id) ON DELETE CASCADE,
  PRIMARY KEY (uid, paint_id)
);
CREATE INDEX IF NOT EXISTS idx_favorites_paint ON painting_favorites(paint_id);
CREATE INDEX IF NOT EXISTS idx_favorites_uid ON painting_favorites(uid);

-- 5. 游戏对局战绩记录表 (GameRecord)
CREATE TABLE IF NOT EXISTS game_records (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  avatar_url TEXT NOT NULL,
  game_code TEXT NOT NULL DEFAULT 'draw',
  room_id TEXT,
  score INTEGER NOT NULL DEFAULT 0,
  rank_num INTEGER NOT NULL DEFAULT 1,
  play_time INTEGER NOT NULL DEFAULT 0,
  status INTEGER NOT NULL DEFAULT 2,
  extra_data TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_records_user ON game_records(user_id, created_at DESC);

-- 6. 违规画作/玩家举报记录表 (GameReport)
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL DEFAULT '',
  paint_id TEXT,
  painter_uid TEXT NOT NULL,
  reporter_uid TEXT NOT NULL,
  reason_type INTEGER NOT NULL DEFAULT 1,
  reason_text TEXT DEFAULT '',
  status INTEGER NOT NULL DEFAULT 0,
  handle_result TEXT DEFAULT '',
  handle_time TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at DESC);
