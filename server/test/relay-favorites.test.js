import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { initDb } from '../src/db.js';
import { createAppServer } from '../src/index.js';

const page = { bookId: 'book_1', stepIndex: 1 };
const ink = [{ tool: 'pen', width: 0.01, bgColor: '#ffffdd', paths: [{ x: 0.2, y: 0.4 }, { x: 0.5, y: 0.5 }] }];

async function privateRelay(t, extraPlayer = false) {
  const app = createAppServer({ dbPath: ':memory:', staticDir: '' });
  t.after(() => app.close());
  const addr = await app.listen(0, '127.0.0.1');
  const request = async (path, { token, method = 'GET', body } = {}) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`http://127.0.0.1:${addr.port}${path}`, {
      headers, method, body: body && JSON.stringify(body)
    });
    return { status: response.status, data: (await response.json()).data };
  };
  async function guest(userName) {
    const { data } = await request('/auth/guest', { method: 'POST', body: { userName } });
    return {
      ...data.user,
      get: (path, method) => request(path, { token: data.accessToken, method }),
      collect: (favorite = true) => store.handleRelaySavePage(roomId, data.user.uid, { ...page, favorite }),
      review: () => store.buildRelayStatePayload(store.getRawRoom(roomId), data.user.uid)
    };
  }
  const store = app.roomStore;
  const a = await guest('收藏者');
  const b = await guest('原画手');
  const { roomId, roomCode } = store.createRoom(a, { gameMode: 'relay', isPublic: false, roundCount: 4 });
  assert.ok(store.joinRoomByCode(b, roomCode).room);
  const c = extraPlayer ? await guest('归来的玩家') : null;
  if (c) assert.ok(store.joinRoomByCode(c, roomCode).room);
  const players = c ? [a, b, c] : [a, b];
  assert.ok(store.startGameForHost(roomId, a.uid).room);
  for (let round = 0; round < 2; round++) {
    for (const { uid } of players) assert.ok(store.handleRelayDraw(roomId, uid, ink).ok);
    for (const { uid } of players) assert.ok(store.handleRelayGuess(roomId, uid, '灯笼').ok);
  }
  assert.equal(a.review().stage, 'RELAY_REVEAL');
  return { a, b, c, guest, request, store, roomId, roomCode, db: app.db };
}

test('a relay viewer collects a drawing under its original author, once even after retries', async t => {
  const { a, b } = await privateRelay(t);
  const { paintId } = a.collect();
  assert.ok(paintId);
  assert.equal(a.collect().paintId, paintId);
  const favs = await a.get('/draw/favorites');
  assert.equal(favs.status, 200);
  assert.equal(favs.data.total, 1);
  const [work] = favs.data.records;
  assert.equal(work.paintId, paintId);
  assert.equal(work.painterName, '原画手');
  assert.equal(work.painterUid, b.uid);
  assert.deepEqual(work.strokes, a.review().books[1].pages[1].strokes);
  assert.equal(work.isFavorite, true);
  assert.equal((await a.get('/draw/paintings/my')).data.myPaintings.length, 0);
  assert.equal((await b.get('/draw/paintings/my')).data.myPaintings.length, 1);
  assert.equal((await b.get('/draw/favorites')).data.total, 0);
  assert.equal(a.review().books[1].pages[1].savedPaintId, paintId);
  assert.equal(b.review().books[1].pages[1].savedPaintId, '');
});

test('each player can add, remove and restore an independent bookmark while private artwork stays private', async t => {
  const { a, b, request, guest, store, roomCode } = await privateRelay(t);
  const visitor = await guest('新来的玩家');
  assert.ok(store.joinRoomByCode(visitor, roomCode).room);
  const { paintId } = a.collect();
  const work = '/draw/paintings/' + paintId;
  const favorite = work + '/favorite';
  assert.equal((await request('/draw/favorites')).status, 401);
  assert.equal((await request(favorite, { method: 'POST' })).status, 401);
  assert.ok(visitor.collect().error);
  assert.equal((await visitor.get(favorite, 'POST')).status, 404);
  assert.equal((await visitor.get(favorite, 'DELETE')).status, 404);
  assert.equal((await visitor.get(work)).status, 404);
  assert.equal((await visitor.get('/draw/favorites')).data.total, 0);
  assert.equal((await a.get(work, 'DELETE')).status, 403);
  assert.equal((await a.get(work)).data.isFavorite, true);
  assert.equal((await b.get(work)).data.isFavorite, false);
  assert.equal((await b.get(favorite, 'POST')).data.isFavorite, true);
  assert.equal((await b.get(favorite, 'POST')).data.changed, false);
  const my = (await b.get('/draw/paintings/my')).data;
  assert.equal(my.favoriteTotal, 1);
  assert.equal(my.myPaintings[0].isFavorite, true);
  assert.ok(my.featuredPaintings.every(item => !item.isFavorite));
  assert.equal((await a.get(favorite, 'DELETE')).data.isFavorite, false);
  assert.equal((await a.get(favorite, 'DELETE')).data.changed, false);
  assert.equal(a.review().books[1].pages[1].savedPaintId, '');
  assert.equal(b.review().books[1].pages[1].savedPaintId, paintId);
  assert.equal(a.collect().paintId, paintId);
  assert.ok(b.collect(false).ok);
  assert.equal((await b.get('/draw/favorites')).data.total, 0);
  assert.equal((await a.get('/draw/favorites')).data.total, 1);
  assert.equal((await b.get('/draw/paintings/my')).data.myPaintings.length, 1);
  assert.equal((await b.get(work, 'DELETE')).status, 200);
  assert.equal((await a.get('/draw/favorites')).data.total, 0);
  assert.equal(a.review().books[1].pages[1].savedPaintId, '');
  assert.ok(a.collect().error, 'never revive an original removed by the author');
});

test('a returning original player can collect an archive created while away, only after rejoining', async t => {
  const { a, c, store, roomCode, roomId } = await privateRelay(t, true);
  store.leaveRoom(c.uid, roomId);
  const { paintId } = a.collect();
  const work = '/draw/paintings/' + paintId;
  assert.equal((await c.get(work)).status, 404);
  assert.ok(c.collect().error);
  assert.ok(store.joinRoomByCode(c, roomCode).room);
  assert.equal(c.review().stage, 'RELAY_REVEAL');
  assert.equal(c.collect().paintId, paintId);
  assert.equal((await c.get(work)).status, 200);
  assert.equal((await c.get('/draw/favorites')).data.total, 1);
});

test('a transient database failure leaves no false success or duplicate archive on retry', async t => {
  const { a, b, db } = await privateRelay(t);
  db.raw.exec('PRAGMA query_only = ON');
  assert.ok(a.collect().error);
  assert.equal((await b.get('/draw/paintings/my')).data.myPaintings.length, 0);
  assert.equal(a.review().books[1].pages[1].savedPaintId, '');
  db.raw.exec('PRAGMA query_only = OFF');
  const { paintId } = a.collect();
  assert.ok(paintId);
  db.raw.exec('PRAGMA query_only = ON');
  assert.ok(a.collect(false).error);
  assert.equal(a.review().books[1].pages[1].savedPaintId, paintId);
  db.raw.exec('PRAGMA query_only = OFF');
  assert.ok(a.collect(false).ok);
  assert.equal((await b.get('/draw/paintings/my')).data.myPaintings.length, 1);
  assert.equal((await a.get('/draw/favorites')).data.total, 0);
});

test('an old database gains personal favorites without assigning legacy flags to anyone, and keeps them on restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dg-favs-'));
  const file = join(dir, 'legacy.db');
  let db;
  try {
    const legacy = new DatabaseSync(file);
    legacy.exec(`
      CREATE TABLE paintings (
        paint_id TEXT PRIMARY KEY, room_id TEXT, painter_uid TEXT NOT NULL, painter_name TEXT NOT NULL,
        word_name TEXT NOT NULL, strokes_json TEXT NOT NULL, likes_count INTEGER NOT NULL DEFAULT 0,
        is_favorite INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO paintings (paint_id, room_id, painter_uid, painter_name, word_name, strokes_json, is_favorite)
      VALUES ('old', '', 'A', '原画手', '太阳', '[]', 1);`);
    legacy.close();
    db = initDb(file);
    for (const uid of ['A', 'B']) {
      db.upsertGuestUser({ uid, userName: uid });
      assert.equal(db.listFavorites(uid).total, 0);
      assert.equal(db.getPaintingById('old', uid).isFavorite, false);
    }
    const recent = db.savePainting({ painterUid: 'A', wordName: '月亮', strokes: ink });
    db.setPaintingFavorite('old', 'B', true);
    db.setPaintingFavorite(recent.paintId, 'B', true);
    db.close();
    db = initDb(file);
    const first = db.listFavorites('B', { size: 1 });
    assert.equal(first.total, 2);
    assert.deepEqual(first.records[0].strokes, ink);
    assert.equal(db.listFavorites('B', { page: 2, size: 1 }).records[0].paintId, 'old');
    assert.equal(db.listFavorites('A').total, 0);
    assert.equal(db.listPaintingsForUser('A').myPaintings.length, 2);
  } finally {
    db?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
