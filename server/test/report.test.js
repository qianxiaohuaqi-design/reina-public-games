import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../src/index.js';

test('reports require a real fellow player or a visible work by the specified author', async t => {
  const app = createAppServer({ dbPath: ':memory:', staticDir: '', hubAuthUrl: '' });
  const { port } = await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  async function post(path, body, user) {
    const headers = { 'Content-Type': 'application/json' };
    if (user) headers.Authorization = 'Bearer ' + user.accessToken;
    const res = await fetch('http://127.0.0.1:' + port + path, {
      method: 'POST', headers, body: JSON.stringify(body)
    });
    return { status: res.status, data: (await res.json()).data };
  }
  const guest = async userName => (await post('/auth/guest', { userName })).data;
  const a = await guest('画手甲'), b = await guest('猜手乙'), c = await guest('访客丙');
  const { roomId, roomCode } = (await post('/room/create', { isPublic: false }, a)).data;
  await post('/room/join', { roomCode }, b);
  const painterUid = a.user.uid;
  const report = (body, user = b) => post('/report/paint', { roomId, painterUid, reasonType: 2, ...body }, user);
  for (const target of ['', 'unknown-player', b.user.uid, c.user.uid]) {
    assert.equal((await report({ painterUid: target })).status, 400);
  }
  assert.equal((await report({}, c)).status, 403);
  const live = await report({});
  assert.equal(live.status, 200);
  assert.equal(live.data.painterUid, painterUid);
  assert.equal(live.data.reporterUid, b.user.uid);
  assert.equal(live.data.roomId, roomId);
  const { paintId } = (await post('/draw/paintings', { roomId, wordName: '茶杯', strokes: [] }, a)).data;
  assert.equal((await report({ paintId: 'missing' })).status, 400);
  assert.equal((await report({ paintId, painterUid: b.user.uid }, a)).status, 400);
  assert.equal((await report({ paintId, roomId: '' }, c)).status, 400);
  assert.equal((await report({ paintId, roomId: '' })).data.paintId, paintId);
  const second = (await post('/room/create', {}, a)).data;
  await post('/room/join', { roomCode: second.roomCode }, b);
  assert.equal((await report({ paintId, roomId: second.roomId })).status, 400);
});
