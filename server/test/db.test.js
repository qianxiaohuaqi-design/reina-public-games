import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { initDb } from '../src/db.js';
import { signToken, verifyToken } from '../src/auth.js';

test('JWT signToken and verifyToken validate signature and expiry', () => {
  const token = signToken({ uid: 'u_test_1', userName: '测试画手' }, 60, 'secret-a');
  const decoded = verifyToken(token, 'secret-a');
  assert.equal(decoded.uid, 'u_test_1');
  assert.equal(decoded.userName, '测试画手');

  // Wrong secret rejected
  assert.equal(verifyToken(token, 'secret-b'), null);

  // Expired token rejected
  const expired = signToken({ uid: 'u_test_1' }, -10, 'secret-a');
  assert.equal(verifyToken(expired, 'secret-a'), null);
});

test('SQLite initializes only words and excludes demo profiles from rankings', () => {
  const store = initDb(':memory:');
  try {
    const taxonomy = store.getWordTaxonomy();
    assert.equal(taxonomy.totalWords, 2750);
    assert.equal(taxonomy.taxonomy.length, 5);
    assert.equal(taxonomy.taxonomy.reduce((count, group) => count + group.children.length, 0), 24);

    const selected = ['基础事物/动物', '语言与文化/四字成语'];
    const words = store.getRandomWords(20, selected, { mode: 'classic' });
    assert.equal(words.length, 20);
    assert.ok(words.every(w => selected.includes(w.category + '/' + w.subCategory)));
    assert.ok(store.getRandomWords(4, '成语').every(w => w.subCategory === '四字成语'));

    assert.deepEqual(store.getTopRanking('score'), []);
    for (const uid of ['seed_u1','regular_player']) store.upsertGuestUser({uid, userName: '画画小天才'});
    assert.deepEqual(store.getTopRanking('score').map(r => r.uid), ['regular_player']);
  } finally {
    store.close();
  }
});

test('SQLite user, painting, score ranking, and report CRUD flow', () => {
  const store = initDb(':memory:');
  try {
    const user = store.upsertGuestUser({ uid: 'u_alice', userName: '薄荷汤圆' });
    assert.equal(user.uid, 'u_alice');
    assert.equal(user.userName, '薄荷汤圆');

    const updated = store.updateUserProfile('u_alice', { userName: '灵魂小画师' });
    assert.equal(updated.userName, '灵魂小画师');

    // Save painting -> increments draw_count and appears in user's gallery
    const saved = store.savePainting({
      roomId: 'room_1',
      painterUid: 'u_alice',
      painterName: '灵魂小画师',
      wordName: '草船借箭',
      strokes: [{ tool: 'pen', color: '#ef4444', width: 0.02, paths: [{ x: 0.1, y: 0.2 }, { x: 0.8, y: 0.7 }] }]
    });
    assert.ok(saved.paintId.startsWith('paint_'));
    assert.equal(saved.wordName, '草船借箭');
    assert.equal(saved.strokes.length, 1);

    const gallery = store.listPaintingsForUser('u_alice');
    assert.equal(gallery.myPaintings.length, 1);
    assert.equal(gallery.myPaintings[0].paintId, saved.paintId);
    assert.deepEqual(gallery.featuredPaintings, []);

    // Like painting -> increments painting likes & painter totalLikes
    const liked = store.likePainting(saved.paintId);
    assert.equal(liked.likes, 1);
    assert.equal(store.getUserById('u_alice').totalLikes, 1);

    // Add high score -> jumps to #1 on leaderboard
    store.addScoreAndStats('u_alice', { scoreDelta: 5000, guessCorrectDelta: 5, guessMs: 1350, played: true, won: true });
    const myRank = store.getMyRanking('u_alice', 'score');
    assert.equal(myRank.rank, 1);
    assert.equal(myRank.totalScore, 5000);

    // Delete own painting succeeds; non-owner delete rejected
    assert.equal(store.deletePainting(saved.paintId, 'u_other').deleted, false);
    assert.equal(store.deletePainting(saved.paintId, 'u_alice').deleted, true);
    assert.equal(store.getPaintingById(saved.paintId), null);

    // Report persists
    const rep = store.createReport({
      paintId: 'sample_cat',
      painterUid: 'seed_u1',
      reporterUid: 'u_alice',
      reasonType: 2,
      reasonText: '测试举报说明'
    });
    assert.ok(rep.id.startsWith('rep_'));
    assert.equal(store.listReports(0).length, 1);
  } finally {
    store.close();
  }
});

test('SQLite initDb smoothly migrates legacy draw_guess.db without is_ai / owner_uid columns', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dg-migrate-'));
  const dbFile = path.join(tmpDir, 'legacy.db');
  try {
    // Simulate pre-v1.1 production paintings table (no is_ai / owner_uid columns)
    const legacy = new DatabaseSync(dbFile);
    legacy.exec(`
      CREATE TABLE paintings (
        paint_id TEXT PRIMARY KEY,
        room_id TEXT,
        painter_uid TEXT NOT NULL,
        painter_name TEXT NOT NULL DEFAULT '',
        word_name TEXT NOT NULL,
        strokes_json TEXT NOT NULL,
        likes_count INTEGER NOT NULL DEFAULT 0,
        is_favorite INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO paintings (paint_id, room_id, painter_uid, painter_name, word_name, strokes_json, likes_count, is_favorite)
      VALUES ('legacy_bot_1', 'r1', 'bot_123', '旧版机器人', '小狗', '[]', 0, 0);
      INSERT INTO paintings (paint_id, room_id, painter_uid, painter_name, word_name, strokes_json, likes_count, is_favorite)
      VALUES ('legacy_human_1', 'r1', 'u_legacy', '老玩家', '太阳', '[]', 5, 0);
      INSERT INTO paintings (paint_id, room_id, painter_uid, painter_name, word_name, strokes_json, likes_count, is_favorite)
      VALUES ('legacy_human_2', 'r1', 'bottle_fan', '瓶友', '酒瓶', '[]', 1, 0);
    `);
    legacy.close();

    // Independently of legacy flags, preserve but never expose old generated works.
    const store = initDb(dbFile);
    try {
      const gallery = store.listPaintingsForUser('u_legacy');
      assert.equal(gallery.myPaintings.length, 1);
      assert.equal(gallery.myPaintings[0].paintId, 'legacy_human_1');
      // Featured gallery must NOT contain legacy bot drawing
      assert.ok(!gallery.featuredPaintings.some(p => p.paintId === 'legacy_bot_1'));
      assert.equal(store.getPaintingById('legacy_bot_1'), null);
      assert.equal(store.raw.prepare('SELECT COUNT(*) AS n FROM paintings').get().n, 3);
      assert.equal(store.getPaintingById('legacy_human_2').painterUid, 'bottle_fan');
    } finally {
      store.close();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('private archives of historical non-player work cannot be published, fetched or changed', t => {
  const db = initDb(':memory:');
  t.after(() => db.close());
  const { uid } = db.upsertGuestUser({ userName: '收藏者' });
  const saved = db.savePainting({painterUid: uid, ownerUid: ',' + uid + ',', strokes: []});
  const id = saved.paintId;
  assert.equal(db.setPaintingFavorite(id, uid, true).favoriteTotal, 1);
  db.raw.prepare('UPDATE paintings SET is_ai = 1 WHERE paint_id = ?').run(id);
  assert.deepEqual(db.listPaintingsForUser(uid).records, []);
  assert.equal(db.listFavorites(uid).total, 0);
  assert.equal(db.getPaintingById(id, uid), null);
  assert.equal(db.setPaintingFavorite(id, uid, true), null);
  assert.equal(db.likePainting(id, uid), null);
  assert.equal(db.deletePainting(id, uid).deleted, false);
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM paintings').get().n, 1);
});
