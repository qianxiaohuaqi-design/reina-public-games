import test from 'node:test';
import assert from 'node:assert/strict';

import { createAppServer } from '../src/index.js';

async function jsonReq(baseUrl, path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  return { status: res.status, json: data };
}

test('REST API full lifecycle: auth, rooms, words, paintings, ranking, report', async () => {
  const app = createAppServer({ dbPath: ':memory:', staticDir: '' });
  const addr = await app.listen(0, '127.0.0.1');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Health endpoint open
    const health = await jsonReq(baseUrl, '/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.status, 'ok');

    // 2. Unauthenticated request blocked with 401
    const unauth = await jsonReq(baseUrl, '/room/public?gameCode=draw');
    assert.equal(unauth.status, 401);

    // 3. Guest login issues JWT & persists user
    const loginA = await jsonReq(baseUrl, '/auth/guest', {
      method: 'POST',
      body: { userName: '青柠画师A' }
    });
    assert.equal(loginA.status, 200);
    const tokenA = loginA.json.data.accessToken;
    const userA = loginA.json.data.user;
    assert.ok(tokenA);
    assert.equal(userA.userName, '青柠画师A');

    // 4. Profile update
    const prof = await jsonReq(baseUrl, '/game-user/profile', {
      method: 'PUT',
      token: tokenA,
      body: { userName: '超级画师A' }
    });
    assert.equal(prof.json.data.userName, '超级画师A');

    // 5. Create room & query public list + join by code as Guest B
    const created = await jsonReq(baseUrl, '/room/create', {
      method: 'POST',
      token: tokenA,
      body: { gameCode: 'draw', roomName: '集成测试房', maxPlayers: 6, roundTime: 45 }
    });
    assert.equal(created.status, 200);
    const room = created.json.data;
    assert.match(room.roomCode, /^\d{6}$/);

    const pubList = await jsonReq(baseUrl, '/room/public?gameCode=draw', { token: tokenA });
    assert.equal(pubList.json.data.length, 1);
    assert.equal(pubList.json.data[0].roomCode, room.roomCode);

    const loginB = await jsonReq(baseUrl, '/auth/guest', { method: 'POST', body: { userName: '果冻猜手B' } });
    const tokenB = loginB.json.data.accessToken;

    const joined = await jsonReq(baseUrl, '/room/join', {
      method: 'POST',
      token: tokenB,
      body: { roomCode: room.roomCode }
    });
    assert.equal(joined.status, 200);
    assert.equal(joined.json.data.currentPlayers, 2);

    // 6. Random words & categories
    const words = await jsonReq(baseUrl, '/draw/words/random?count=4', { token: tokenA });
    assert.equal(words.json.data.length, 4);
    const taxonomy = await jsonReq(baseUrl, '/draw/words/taxonomy', { token: tokenA });
    assert.equal(taxonomy.status, 200);
    assert.equal(taxonomy.json.data.totalWords, 2750);

    // 7. Save painting -> retrieve in gallery -> like -> delete
    const saved = await jsonReq(baseUrl, '/draw/paintings', {
      method: 'POST',
      token: tokenA,
      body: {
        roomId: room.roomId,
        wordName: '西瓜',
        strokes: [{ tool: 'pen', color: '#22c55e', width: 0.02, paths: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.8 }] }]
      }
    });
    assert.equal(saved.status, 200);
    const paintId = saved.json.data.paintId;

    const myGallery = await jsonReq(baseUrl, '/draw/paintings/my', { token: tokenA });
    assert.ok(myGallery.json.data.myPaintings.some(p => p.paintId === paintId));

    const liked = await jsonReq(baseUrl, `/draw/paintings/${paintId}/like`, { method: 'POST', token: tokenB });
    assert.equal(liked.json.data.likes, 1);
    assert.equal((await jsonReq(baseUrl, '/draw/paintings/my', { token: tokenA })).json.data.myLikes, 1);
    assert.equal((await jsonReq(baseUrl, '/draw/paintings/my', { token: tokenB })).json.data.myLikes, 0);

    // Non-owner delete rejected 403
    const badDel = await jsonReq(baseUrl, `/draw/paintings/${paintId}`, { method: 'DELETE', token: tokenB });
    assert.equal(badDel.status, 403);

    // Owner delete succeeds
    const okDel = await jsonReq(baseUrl, `/draw/paintings/${paintId}`, { method: 'DELETE', token: tokenA });
    assert.equal(okDel.status, 200);

    // 8. Ranking & Report
    const topScore = await jsonReq(baseUrl, '/ranking/top?type=score&limit=10', { token: tokenA });
    assert.equal(topScore.json.data.length, 2);
    assert.equal(topScore.json.data[0].rank, 1);

    const myRank = await jsonReq(baseUrl, '/ranking/my?type=score', { token: tokenA });
    assert.equal(myRank.json.data.userId, userA.uid);

    const rep = await jsonReq(baseUrl, '/report/paint', {
      method: 'POST',
      token: tokenB,
      body: { roomId: room.roomId, painterUid: userA.uid, reasonType: 2, reasonText: 'API 测试举报' }
    });
    assert.equal(rep.status, 200);
    assert.ok(rep.json.data.id.startsWith('rep_'));
  } finally {
    await app.close();
  }
});

test('private-room artwork stays with the author and fellow players', async (t) => {
  const app = createAppServer({ dbPath: ':memory:', staticDir: '' });
  const { port } = await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const baseUrl = `http://127.0.0.1:${port}`;

  const sessions = await Promise.all(['作者', '同局玩家', '其他玩家'].map(async userName => {
    const result = await jsonReq(baseUrl, '/auth/guest', { method: 'POST', body: { userName } });
    assert.equal(result.status, 200);
    return result.json.data.accessToken;
  }));
  const [author, fellowPlayer, outsider] = sessions;
  const created = await jsonReq(baseUrl, '/room/create', {
    method: 'POST', token: author, body: { roomName: '私密画室', isPublic: false }
  });
  assert.equal(created.status, 200);
  const { roomId, roomCode } = created.json.data;
  assert.equal((await jsonReq(baseUrl, '/room/join', {
    method: 'POST', token: fellowPlayer, body: { roomCode }
  })).status, 200);

  const saved = await jsonReq(baseUrl, '/draw/paintings', {
    method: 'POST', token: author, body: { roomId, wordName: '茶杯', strokes: [] }
  });
  assert.equal(saved.status, 200);
  const { paintId } = saved.json.data;
  const detail = `/draw/paintings/${paintId}`;
  const mine = await jsonReq(baseUrl, '/draw/paintings/my', { token: author });
  assert.ok(mine.json.data.myPaintings.some(item => item.paintId === paintId));
  const others = await jsonReq(baseUrl, '/draw/paintings/my', { token: outsider });
  assert.ok(!others.json.data.records.some(item => item.paintId === paintId));
  assert.equal((await jsonReq(baseUrl, detail, { token: fellowPlayer })).status, 200);
  assert.equal((await jsonReq(baseUrl, detail + '/like', { method: 'POST', token: fellowPlayer })).status, 200);
  assert.equal((await jsonReq(baseUrl, detail, { token: outsider })).status, 404);
  assert.equal((await jsonReq(baseUrl, detail + '/like', { method: 'POST', token: outsider })).status, 404);
  assert.equal((await jsonReq(baseUrl, detail, { method: 'DELETE', token: outsider })).status, 404);
});
