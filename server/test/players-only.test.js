import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../src/index.js';
import { signToken, verifyToken } from '../src/auth.js';

test('lobby contains only actual rooms and initial results are empty', t => {
  const app = createAppServer({dbPath: ':memory:'});
  t.after(() => app.close());
  assert.equal(app.roomStore.listPublicRooms().length, 0);
  assert.deepEqual(app.db.getTopRanking(), []);
  assert.deepEqual(app.db.listPaintingsForUser('viewer').records, []);
});

for (const gameMode of ['classic', 'relay']) {
  test(gameMode + ' waits for a second player for both ready and host start', t => {
    const app = createAppServer({dbPath: ':memory:'});
    t.after(() => app.close());
    const a = app.db.upsertGuestUser({userName: 'A'});
    const b = app.db.upsertGuestUser({userName: 'B'});
    const store = app.roomStore;
    const {roomId, roomCode} = store.createRoom(a, {gameMode, isPublic: false});
    assert.equal(store.toggleReady(roomId, a.uid).started, false);
    assert.equal(store.startGameForHost(roomId, a.uid).status, 409);
    assert.equal(store.getRoomInfo(roomId, a.uid).players.length, 1);
    assert.equal(store.joinRoomByCode(b, roomCode).room.players.length, 2);
    assert.equal(store.toggleReady(roomId, b.uid).started, true);
    assert.equal(store.getRoomInfo(roomId, a.uid).status, 'PLAYING');
  });
}

test('only player sessions are valid and removed interfaces return 404', async t => {
  const app = createAppServer({dbPath: ':memory:'});
  const {port} = await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  assert.equal(verifyToken(signToken({ uid: 'old', role: 'agent' })), null);
  for (const route of ['/agent/personas', '/draw/api/agent/personas', '/mcp', '/draw/mcp/sse']) {
    const response = await fetch('http://127.0.0.1:' + port + route);
    assert.equal(response.status, 404);
  }
});

