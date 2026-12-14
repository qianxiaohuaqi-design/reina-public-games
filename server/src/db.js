import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { generateCuteNickname, pickRandomAvatar } from './auth.js';
import { SEED_WORDS, WORD_CATEGORIES, WORD_TAXONOMY, WORD_BANK_VERSION, RELAY_PROMPT_SEEDS } from './wordBank.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCHEMA_PATH = path.resolve(__dirname, '../schema.sql');
const SHARED_PAINTING = `(p.owner_uid = ? OR instr(p.owner_uid, ',' || ? || ',') > 0)`;
// 历史库中的非玩家内容保留原记录，只读过滤，避免通过收藏或详情再次公开。
const PLAYER_PAINTING = `(p.is_ai = 0 AND p.painter_uid NOT GLOB 'bot_*'
  AND p.painter_uid NOT GLOB 'agent_*' AND p.painter_uid != 'system'
  AND COALESCE(p.room_id, '') != 'seed_room')`;
const PUBLIC_PAINTING = `(
  ${PLAYER_PAINTING} AND (r.is_public = 1 OR COALESCE(p.room_id, '') = '')
)`;
const VISIBLE_PAINTING = `(${PLAYER_PAINTING} AND (p.painter_uid = ? OR ${SHARED_PAINTING} OR ${PUBLIC_PAINTING}))`;
const WITH_FAVORITE = `p.*, EXISTS(
  SELECT 1 FROM painting_favorites f WHERE f.uid = ? AND f.paint_id = p.paint_id
) AS my_favorite`;
const USER_FAVORITES = `
  FROM painting_favorites f JOIN paintings p ON p.paint_id = f.paint_id
  LEFT JOIN rooms r ON r.room_id = p.room_id
  WHERE f.uid = ? AND ${VISIBLE_PAINTING}`;

export function initDb(dbPath = ':memory:') {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schemaSql);

  // 兼容线上已有 draw_guess.db 的平滑幂等迁移（保留全部历史画作与战绩）
  const paintCols = new Set(db.prepare('PRAGMA table_info(paintings)').all().map(c => c.name));
  if (!paintCols.has('is_ai')) {
    db.exec(`ALTER TABLE paintings ADD COLUMN is_ai INTEGER NOT NULL DEFAULT 0`);
  }
  if (!paintCols.has('owner_uid')) {
    db.exec(`ALTER TABLE paintings ADD COLUMN owner_uid TEXT NOT NULL DEFAULT ''`);
  }

  if (!db.prepare('PRAGMA table_info(reports)').all().some(c => c.name === 'room_id')) {
    db.exec("ALTER TABLE reports ADD COLUMN room_id TEXT NOT NULL DEFAULT ''");
  }

  const roomCols = new Set(db.prepare('PRAGMA table_info(rooms)').all().map(c => c.name));
  if (!roomCols.has('game_mode')) {
    db.exec(`ALTER TABLE rooms ADD COLUMN game_mode TEXT NOT NULL DEFAULT 'classic'`);
  }

  // 升级 words 表支持二级分类，并在题库版本变更时全量同步 2,750 题
  const wordCols = new Set(db.prepare('PRAGMA table_info(words)').all().map(c => c.name));
  if (!wordCols.has('sub_category')) {
    db.exec(`ALTER TABLE words ADD COLUMN sub_category TEXT NOT NULL DEFAULT ''`);
  }
  db.exec(`CREATE INDEX IF NOT EXISTS idx_words_sub ON words(category, sub_category)`);
  db.exec(`CREATE TABLE IF NOT EXISTS meta_kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)`);

  const curWbVer = db.prepare(`SELECT v FROM meta_kv WHERE k = 'word_bank_version'`).get()?.v || '';
  const curWordCount = db.prepare('SELECT COUNT(*) AS cnt FROM words').get()?.cnt || 0;
  if (curWbVer !== WORD_BANK_VERSION || curWordCount < SEED_WORDS.length) {
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM words').run();
      const stmt = db.prepare(
        'INSERT OR IGNORE INTO words (word, category, sub_category, hint, difficulty) VALUES (?, ?, ?, ?, ?)'
      );
      for (const row of SEED_WORDS) {
        stmt.run(row[0], row[1], row[2] || '', row[3] || row[2] || '', row[4] || 1);
      }
      db.prepare(`INSERT OR REPLACE INTO meta_kv (k, v) VALUES ('word_bank_version', ?)`).run(WORD_BANK_VERSION);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function formatUser(row) {
    if (!row) return null;
    return {
      id: row.uid,
      uid: row.uid,
      userId: row.uid,
      userName: row.user_name,
      avatarUrl: row.avatar_url,
      gameCode: row.game_code,
      level: row.level,
      exp: row.exp,
      coin: row.coin,
      diamond: row.diamond,
      totalGames: row.total_games,
      totalWins: row.total_wins,
      totalScore: row.total_score,
      bestScore: row.best_score,
      bestRank: row.best_rank,
      drawCount: row.draw_count,
      guessCorrectCount: row.guess_correct_count,
      totalLikes: row.total_likes,
      fastestGuessMs: row.fastest_guess_ms,
      banStatus: row.ban_status,
      createTime: row.created_at,
      updateTime: row.updated_at
    };
  }

  function upsertGuestUser({ uid, userName, avatarUrl } = {}) {
    const cleanUid = (uid && String(uid).trim().slice(0, 48)) || `u_${crypto.randomBytes(6).toString('hex')}`;
    const existing = db.prepare('SELECT * FROM users WHERE uid = ?').get(cleanUid);
    if (existing) {
      if (userName || avatarUrl) {
        const nextName = userName ? String(userName).trim().slice(0, 16) : existing.user_name;
        const nextAvatar = avatarUrl ? String(avatarUrl).trim() : existing.avatar_url;
        db.prepare(`UPDATE users SET user_name = ?, avatar_url = ?, updated_at = datetime('now') WHERE uid = ?`)
          .run(nextName, nextAvatar, cleanUid);
      }
      return formatUser(db.prepare('SELECT * FROM users WHERE uid = ?').get(cleanUid));
    }

    const name = (userName && String(userName).trim().slice(0, 16)) || generateCuteNickname();
    const avatar = avatarUrl || pickRandomAvatar();
    db.prepare(`
      INSERT INTO users (uid, user_name, avatar_url, level, coin, diamond)
      VALUES (?, ?, ?, 1, 500, 20)
    `).run(cleanUid, name, avatar);

    return formatUser(db.prepare('SELECT * FROM users WHERE uid = ?').get(cleanUid));
  }

  function getUserById(uid) {
    const row = db.prepare('SELECT * FROM users WHERE uid = ?').get(uid);
    return formatUser(row);
  }

  function updateUserProfile(uid, { userName, avatarUrl }) {
    const existing = db.prepare('SELECT * FROM users WHERE uid = ?').get(uid);
    if (!existing) return null;
    const nextName = userName ? String(userName).trim().slice(0, 16) : existing.user_name;
    const nextAvatar = avatarUrl ? String(avatarUrl).trim() : existing.avatar_url;
    db.prepare(`UPDATE users SET user_name = ?, avatar_url = ?, updated_at = datetime('now') WHERE uid = ?`)
      .run(nextName || existing.user_name, nextAvatar, uid);
    return formatUser(db.prepare('SELECT * FROM users WHERE uid = ?').get(uid));
  }

  function getWordCategories() {
    const existing = new Set(db.prepare('SELECT DISTINCT category FROM words').all().map(r => r.category));
    const ordered = WORD_CATEGORIES.map(c => c.id).filter(id => id !== '随机' && existing.has(id));
    for (const c of existing) {
      if (!ordered.includes(c)) ordered.push(c);
    }
    return ordered;
  }

  function getWordTaxonomy() {
    return {
      version: WORD_BANK_VERSION,
      totalWords: SEED_WORDS.length,
      taxonomy: WORD_TAXONOMY
    };
  }

  const legacyWordCategories = new Map([
    ['成语', '语言与文化/四字成语'],
    ['脑洞接龙', '趣味绘画接龙']
  ]);

  function parseCategoryTokens(categoryInput) {
    const rawList = Array.isArray(categoryInput)
      ? categoryInput
      : String(categoryInput || '').split(/[,，|]+/);
    const tokens = [];
    for (const item of rawList) {
      const clean = String(item || '')
        .replace(/[^\u4e00-\u9fa5a-zA-Z0-9/]/g, '')
        .trim();
      if (!clean) continue;
      if (['随机', '全随机', '全词库随机', '全部', '简单', '普通'].includes(clean)) continue;
      tokens.push(legacyWordCategories.get(clean) || clean);
    }
    return [...new Set(tokens)].slice(0, 30);
  }

  function mapWordRow(r) {
    return {
      word: r.word,
      category: r.category,
      subCategory: r.sub_category || r.hint || r.category,
      hint: r.hint || r.sub_category || ''
    };
  }

  function getRandomWords(count = 4, category = '', options = {}) {
    const safeCount = Math.max(1, Math.min(20, Number(count) || 4));
    const mode = options.mode === 'relay' ? 'relay' : 'classic';
    const tokens = parseCategoryTokens(category);
    let rows = [];

    if (tokens.length > 0) {
      const clauses = [];
      const params = [];
      for (const tok of tokens) {
        if (tok.includes('/')) {
          const [pCat, sCat] = tok.split('/', 2);
          if (pCat && sCat) {
            clauses.push('(category = ? AND sub_category = ?)');
            params.push(pCat, sCat);
          } else if (pCat) {
            clauses.push('category = ?');
            params.push(pCat);
          }
        } else {
          clauses.push('(category = ? OR sub_category = ?)');
          params.push(tok, tok);
        }
      }
      if (clauses.length > 0) {
        const sql = `SELECT word, category, sub_category, hint FROM words WHERE ${clauses.join(' OR ')} ORDER BY RANDOM() LIMIT ?`;
        rows = db.prepare(sql).all(...params, safeCount);
      }
    } else if (mode === 'relay') {
      rows = db.prepare(`SELECT word, category, sub_category, hint FROM words WHERE category = '趣味绘画接龙' ORDER BY RANDOM() LIMIT ?`)
        .all(safeCount);
    } else {
      // 经典你画我猜全随机默认排除超长接龙短句，保持猜词爽感
      rows = db.prepare(`SELECT word, category, sub_category, hint FROM words WHERE category != '趣味绘画接龙' ORDER BY RANDOM() LIMIT ?`)
        .all(safeCount);
    }

    if (rows.length < safeCount) {
      const fallback = mode === "relay"
        ? db.prepare("SELECT word, category, sub_category, hint FROM words WHERE category = '趣味绘画接龙' ORDER BY RANDOM() LIMIT ?").all(safeCount + rows.length)
        : db.prepare("SELECT word, category, sub_category, hint FROM words WHERE category != '趣味绘画接龙' ORDER BY RANDOM() LIMIT ?").all(safeCount + rows.length);
      const seen = new Set(rows.map(r => r.word));
      for (const r of fallback) {
        if (!seen.has(r.word)) {
          rows.push(r);
          seen.add(r.word);
        }
        if (rows.length >= safeCount) break;
      }
    }
    return rows.map(mapWordRow);
  }

  function getRandomRelayPrompts(count = 4) {
    const safeCount = Math.max(1, Math.min(20, Number(count) || 4));
    let rows = db.prepare(`SELECT word, category, sub_category, hint FROM words WHERE category = '趣味绘画接龙' ORDER BY RANDOM() LIMIT ?`)
      .all(safeCount);
    if (rows.length < safeCount) {
      const extra = db.prepare(`SELECT word, category, sub_category, hint FROM words WHERE category != '趣味绘画接龙' ORDER BY RANDOM() LIMIT ?`)
        .all(safeCount - rows.length);
      rows = rows.concat(extra);
    }
    if (rows.length === 0 && RELAY_PROMPT_SEEDS.length) {
      return RELAY_PROMPT_SEEDS.slice(0, safeCount).map(word => ({ word, category: '趣味绘画接龙', subCategory: '趣味绘画接龙', hint: '趣味绘画接龙' }));
    }
    return rows.map(mapWordRow);
  }

  function upsertRoomMeta(room) {
    db.prepare(`
      INSERT INTO rooms (room_id, room_code, room_name, game_code, creator_id, max_players, round_count, round_time, difficulty, game_mode, is_public, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(room_id) DO UPDATE SET
        status = excluded.status,
        creator_id = excluded.creator_id,
        room_name = excluded.room_name,
        game_mode = excluded.game_mode
    `).run(
      room.roomId,
      room.roomCode,
      room.roomName,
      room.gameCode || 'draw',
      room.creatorId,
      room.maxPlayers || 6,
      room.roundCount || 3,
      room.roundTime || 60,
      room.difficulty || '普通',
      room.gameMode === 'relay' ? 'relay' : 'classic',
      room.isPublic === false ? 0 : 1,
      room.status || 'WAITING'
    );
  }

  function formatPainting(row) {
    let strokes = [];
    try {
      strokes = JSON.parse(row.strokes_json || '[]');
    } catch {
      strokes = [];
    }
    return {
      id: row.paint_id,
      paintId: row.paint_id,
      roomId: row.room_id,
      painterUid: row.painter_uid,
      painterName: row.painter_name,
      word: row.word_name,
      wordName: row.word_name,
      strokes,
      likes: row.likes_count,
      likesCount: row.likes_count,
      isFavorite: Boolean(row.my_favorite),
      date: (row.created_at || '').slice(0, 10),
      createdAt: row.created_at
    };
  }

  function savePainting({ roomId, painterUid, painterName, wordName, strokes, isFavorite = false, ownerUid = '' }) {
    const paintId = `paint_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const safeStrokes = Array.isArray(strokes) ? strokes : [];
    db.prepare(`
      INSERT INTO paintings (paint_id, room_id, painter_uid, painter_name, word_name, strokes_json, likes_count, is_favorite, is_ai, owner_uid)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?, 0, ?)
    `).run(
      paintId,
      roomId || '',
      painterUid,
      painterName || '神秘画手',
      wordName || '随手涂鸦',
      JSON.stringify(safeStrokes),
      isFavorite ? 1 : 0,
      String(ownerUid || '')
    );

    db.prepare(`
      UPDATE users SET draw_count = draw_count + 1, exp = exp + 15, updated_at = datetime('now')
      WHERE uid = ?
    `).run(painterUid);

    const row = db.prepare('SELECT * FROM paintings WHERE paint_id = ?').get(paintId);
    return formatPainting(row);
  }

  const hasFavorite = db.prepare('SELECT 1 FROM painting_favorites WHERE uid = ? AND paint_id = ?');
  function isPaintingFavorite(paintId, uid) {
    return Boolean(hasFavorite.get(uid, paintId));
  }

  function setPaintingFavorite(paintId, uid, favorite) {
    const painting = db.prepare(`
      SELECT 1 FROM paintings p LEFT JOIN rooms r ON r.room_id = p.room_id
      WHERE p.paint_id = ? AND ${VISIBLE_PAINTING}
    `).get(paintId, uid, uid, uid);
    if (!painting) return null;
    const sql = favorite
      ? 'INSERT INTO painting_favorites(uid, paint_id) VALUES (?, ?) ON CONFLICT DO NOTHING'
      : 'DELETE FROM painting_favorites WHERE uid = ? AND paint_id = ?';
    const { changes } = db.prepare(sql).run(uid, paintId);
    return { paintId, isFavorite: favorite, changed: changes > 0, favoriteTotal: favoriteCount(uid) };
  }

  // 仅由接龙引擎在验证开局资格后调用，补上首次归档时暂离的原参赛者。
  function shareRelayArchive(paintId, roomId, uid) {
    db.prepare(`
      UPDATE paintings SET owner_uid = owner_uid || ? || ','
      WHERE paint_id = ? AND room_id = ? AND owner_uid LIKE ',%,'
        AND instr(owner_uid, ',' || ? || ',') = 0
    `).run(uid, paintId, roomId, uid);
  }

  // 先归档原画再收藏。任一步失败时一并回滚画手经验与创作计数。
  function archiveAndFavorite(artwork, uid) {
    db.exec('BEGIN');
    try {
      const painting = savePainting(artwork);
      const saved = setPaintingFavorite(painting.paintId, uid, true);
      if (!saved) throw new Error('画作不可见');
      db.exec('COMMIT');
      return saved;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function favoriteCount(uid) {
    return db.prepare(`SELECT COUNT(*) AS n ${USER_FAVORITES}`).get(uid, uid, uid, uid).n;
  }

  function listFavorites(uid, { page = 1, size = 30 } = {}) {
    const limit = Math.max(1, Math.min(100, Math.trunc(Number(size)) || 30));
    const offset = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, (Math.trunc(Number(page) || 1) - 1) * limit));
    const rows = db.prepare(`
      SELECT p.*, 1 AS my_favorite ${USER_FAVORITES}
      ORDER BY f.rowid DESC LIMIT ? OFFSET ?
    `).all(uid, uid, uid, uid, limit, offset);
    return { total: favoriteCount(uid), records: rows.map(row => ({ ...formatPainting(row), category: 3 })) };
  }

  function listPaintingsForUser(uid, { page = 1, size = 30 } = {}) {
    const safeLimit = Math.max(1, Math.min(100, Number(size) || 30));
    const safeOffset = Math.max(0, ((Number(page) || 1) - 1) * safeLimit);

    // 1. 玩家本人的创作画作（category: 0）
    const myRows = db.prepare(`
      SELECT ${WITH_FAVORITE} FROM paintings p
      WHERE painter_uid = ? AND ${PLAYER_PAINTING}
      ORDER BY p.created_at DESC, p.rowid DESC
      LIMIT ? OFFSET ?
    `).all(uid, uid, safeLimit, safeOffset);

    const featuredRows = db.prepare(`
      SELECT ${WITH_FAVORITE} FROM paintings p LEFT JOIN rooms r ON r.room_id = p.room_id
      WHERE p.painter_uid != ? AND ${PUBLIC_PAINTING}
      ORDER BY p.likes_count DESC, p.created_at DESC
      LIMIT 12
    `).all(uid, uid);

    const myPaintings = myRows.map(r => ({ ...formatPainting(r), category: 0 }));
    const featuredPaintings = featuredRows.map(r => ({ ...formatPainting(r), category: 2 }));

    return {
      favoriteTotal: favoriteCount(uid),
      myLikes: db.prepare(`SELECT COALESCE(SUM(likes_count), 0) AS n FROM paintings p WHERE painter_uid = ? AND ${PLAYER_PAINTING}`).get(uid).n,
      records: [...myPaintings, ...featuredPaintings],
      myPaintings,
      featuredPaintings,
      total: myPaintings.length + featuredPaintings.length
    };
  }

  function readPainting(paintId, viewerUid) {
    if (viewerUid === undefined) {
      return db.prepare(`SELECT * FROM paintings p WHERE paint_id = ? AND ${PLAYER_PAINTING}`).get(paintId);
    }
    return db.prepare(`
      SELECT ${WITH_FAVORITE} FROM paintings p LEFT JOIN rooms r ON r.room_id = p.room_id
      WHERE p.paint_id = ? AND ${VISIBLE_PAINTING}
    `).get(viewerUid, paintId, viewerUid, viewerUid, viewerUid);
  }

  function getPaintingById(paintId, viewerUid) {
    const row = readPainting(paintId, viewerUid);
    return row ? formatPainting(row) : null;
  }

  function likePainting(paintId, viewerUid) {
    const row = readPainting(paintId, viewerUid);
    if (!row) return null;
    db.prepare('UPDATE paintings SET likes_count = likes_count + 1 WHERE paint_id = ?').run(paintId);
    db.prepare(`UPDATE users SET total_likes = total_likes + 1, updated_at = datetime('now') WHERE uid = ?`)
      .run(row.painter_uid);
    return formatPainting({ ...row, likes_count: row.likes_count + 1 });
  }

  function deletePainting(paintId, uid) {
    const row = readPainting(paintId, uid);
    if (!row) return { deleted: false, reason: 'NOT_FOUND' };
    if (row.painter_uid !== uid) return { deleted: false, reason: 'FORBIDDEN' };
    db.prepare('DELETE FROM paintings WHERE paint_id = ?').run(paintId);
    return { deleted: true };
  }

  function addScoreAndStats(uid, { scoreDelta = 0, guessCorrectDelta = 0, guessMs = 0, won = false, played = false }) {
    const row = db.prepare('SELECT * FROM users WHERE uid = ?').get(uid);
    if (!row) return null;

    const nextTotalScore = row.total_score + scoreDelta;
    const nextBest = Math.max(row.best_score, scoreDelta);
    const nextFastest = guessMs > 0
      ? (row.fastest_guess_ms > 0 ? Math.min(row.fastest_guess_ms, guessMs) : guessMs)
      : row.fastest_guess_ms;
    const nextExp = row.exp + Math.max(5, scoreDelta);
    const nextLevel = Math.max(row.level, 1 + Math.floor(nextExp / 100));

    db.prepare(`
      UPDATE users SET
        total_score = ?,
        best_score = ?,
        total_games = total_games + ?,
        total_wins = total_wins + ?,
        guess_correct_count = guess_correct_count + ?,
        fastest_guess_ms = ?,
        coin = coin + ?,
        exp = ?,
        level = ?,
        updated_at = datetime('now')
      WHERE uid = ?
    `).run(
      nextTotalScore,
      nextBest,
      played ? 1 : 0,
      won ? 1 : 0,
      guessCorrectDelta,
      nextFastest,
      Math.max(0, scoreDelta * 2),
      nextExp,
      nextLevel,
      uid
    );
    return getUserById(uid);
  }

  function recordGameResult({ userId, userName, avatarUrl, roomId, score, rankNum, playTime }) {
    const id = `rec_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    db.prepare(`
      INSERT INTO game_records (id, user_id, user_name, avatar_url, game_code, room_id, score, rank_num, play_time, status)
      VALUES (?, ?, ?, ?, 'draw', ?, ?, ?, ?, 2)
    `).run(id, userId, userName, avatarUrl, roomId || '', score || 0, rankNum || 1, playTime || 60);
    return { id, userId, roomId, score, rankNum };
  }

  function getTopRanking(type = 'score', limit = 20) {
    const safeLimit = Math.max(1, Math.min(50, Number(limit) || 20));
    let orderCol = 'total_score DESC, total_wins DESC';
    if (type === 'draw') orderCol = 'draw_count DESC, total_likes DESC';
    else if (type === 'guess') orderCol = 'guess_correct_count DESC, total_score DESC';

    const rows = db.prepare(`SELECT * FROM users
      WHERE uid NOT GLOB 'seed_u[0-9]*' AND uid NOT GLOB 'bot_*' AND uid NOT GLOB 'agent_*'
      ORDER BY ${orderCol}, created_at ASC LIMIT ?`).all(safeLimit);
    return rows.map((r, idx) => ({
      rank: idx + 1,
      userId: r.uid,
      uid: r.uid,
      userName: r.user_name,
      avatarUrl: r.avatar_url,
      totalScore: r.total_score,
      bestScore: r.best_score,
      gameCount: r.total_games,
      winCount: r.total_wins,
      drawCount: r.draw_count,
      totalLikes: r.total_likes,
      guessCorrectCount: r.guess_correct_count,
      fastestGuessMs: r.fastest_guess_ms
    }));
  }

  function getMyRanking(uid, type = 'score') {
    const all = getTopRanking(type, 500);
    const found = all.find(item => item.userId === uid);
    if (found) return found;
    const u = getUserById(uid);
    return {
      rank: all.length + 1,
      userId: uid,
      userName: u ? u.userName : '游客画手',
      avatarUrl: u ? u.avatarUrl : '/static/avatars/av_1.png',
      totalScore: u ? u.totalScore : 0,
      bestScore: u ? u.bestScore : 0,
      gameCount: u ? u.totalGames : 0,
      winCount: u ? u.totalWins : 0,
      drawCount: u ? u.drawCount : 0,
      totalLikes: u ? u.totalLikes : 0,
      guessCorrectCount: u ? u.guessCorrectCount : 0,
      fastestGuessMs: u ? u.fastestGuessMs : 0
    };
  }

  function createReport({ roomId = '', paintId, painterUid, reporterUid, reasonType, reasonText }) {
    const id = `rep_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    db.prepare(`
      INSERT INTO reports (id, room_id, paint_id, painter_uid, reporter_uid, reason_type, reason_text, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0)
    `).run(id, roomId, paintId || '', painterUid || '', reporterUid, Number(reasonType) || 1, String(reasonText || '').slice(0, 300));
    return { id, roomId, paintId, painterUid, reporterUid, reasonType: Number(reasonType) || 1, reasonText: reasonText || '', status: 0 };
  }

  function listReports(status = 0, limit = 20) {
    return db.prepare('SELECT * FROM reports WHERE status = ? ORDER BY created_at DESC LIMIT ?').all(Number(status) || 0, limit);
  }

  return {
    raw: db,
    close: () => db.close(),
    upsertGuestUser,
    getUserById,
    updateUserProfile,
    getWordCategories,
    getWordTaxonomy,
    getRandomWords,
    getRandomRelayPrompts,
    upsertRoomMeta,
    savePainting,
    archiveAndFavorite,
    shareRelayArchive,
    setPaintingFavorite,
    isPaintingFavorite,
    listFavorites,
    listPaintingsForUser,
    getPaintingById,
    likePainting,
    deletePainting,
    addScoreAndStats,
    recordGameResult,
    getTopRanking,
    getMyRanking,
    createReport,
    listReports
  };
}
