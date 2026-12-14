import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import WebSocket from 'ws';
import test from 'node:test';

import { createAppServer } from '../src/index.js';

test('guest sign-in assigns an identity and renews it using a separate credential', async (t) => {
  const app = createAppServer({ dbPath: ':memory:', staticDir: '' });
  const { port } = await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const base = 'http://127.0.0.1:' + port;

  const first = await fetch(base + '/auth/guest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: '青柚', uid: 'unused-client-label' })
  });
  assert.equal(first.status, 200);
  const original = (await first.json()).data;
  assert.notEqual(original.user.uid, 'unused-client-label');
  assert.ok(original.refreshToken);

  const profile = await fetch(base + '/game-user/info', {
    headers: { Authorization: 'Bearer ' + original.refreshToken }
  });
  assert.equal(profile.status, 401);
  const queryProfile = await fetch(base + '/game-user/info?token=' + encodeURIComponent(original.accessToken));
  assert.equal(queryProfile.status, 401);
  const guestReports = await fetch(base + '/report/list', {
    headers: { Authorization: 'Bearer ' + original.accessToken }
  });
  assert.equal(guestReports.status, 403);

  const renewed = await fetch(base + '/auth/guest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: original.refreshToken })
  });
  assert.equal(renewed.status, 200);
  const active = (await renewed.json()).data;
  assert.equal(active.user.uid, original.user.uid);
  assert.equal(active.user.userName, '青柚');
  assert.ok(active.accessToken);
});

test('verified hall sessions open the existing game profile for that hall account', async (t) => {
  const hub = http.createServer((req, res) => {
    if (req.url !== '/api/auth/me' || req.headers.authorization !== 'Bearer hall-session-fixture') {
      res.writeHead(401);
      res.end();
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: true, role: 'owner', username: 'release_fixture', nickname: '游园玩家' }));
  });
  await new Promise(resolve => hub.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => hub.close(resolve)));

  const app = createAppServer({
    dbPath: ':memory:',
    staticDir: '',
    hubAuthUrl: 'http://127.0.0.1:' + hub.address().port + '/api/auth/me'
  });
  const { port } = await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const endpoint = 'http://127.0.0.1:' + port + '/auth/hub';
  app.db.upsertGuestUser({ uid: 'hub_release_fixture', userName: '旧昵称' });

  const rejected = await fetch(endpoint, { method: 'POST', headers: { Authorization: 'Bearer rejected-fixture' } });
  assert.equal(rejected.status, 401);

  const verified = await fetch(endpoint, { method: 'POST', headers: { Authorization: 'Bearer hall-session-fixture' } });
  assert.equal(verified.status, 200);
  const { user, accessToken } = (await verified.json()).data;
  assert.equal(user.uid, 'hub_release_fixture');
  assert.equal(user.userName, '游园玩家');
  assert.ok(accessToken);
  const ownerReports = await fetch('http://127.0.0.1:' + port + '/report/list', {
    headers: { Authorization: 'Bearer ' + accessToken }
  });
  assert.equal(ownerReports.status, 200);
});

test('hall preview lists public rooms without creating a player session', async (t) => {
  const app = createAppServer({ dbPath: ':memory:', staticDir: '' });
  const { port } = await app.listen(0, '127.0.0.1');
  t.after(() => app.close());

  const host = app.db.upsertGuestUser({ userName: '预览测试房主' });
  const listed = app.roomStore.createRoom(host, { gameCode: 'draw', isPublic: true });
  const unlisted = app.roomStore.createRoom(host, { gameCode: 'draw', isPublic: false });

  const response = await fetch('http://127.0.0.1:' + port + '/api/room/preview');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.status, 200);
  const data = (await response.json()).data;
  assert.ok(data.count >= 1);
  assert.ok(data.rooms.some(room => room.roomCode === listed.roomCode));
  assert.ok(!data.rooms.some(room => room.roomCode === unlisted.roomCode));
  for (const room of data.rooms) assert.deepEqual(Object.keys(room).sort(), ['gameMode', 'roomCode']);
});

test('browser client renews its guest before and after using a verified hall profile', async (t) => {
  const hub = http.createServer((req, res) => {
    if (req.headers.authorization !== 'Bearer browser-hall-fixture') {
      res.writeHead(401);
      res.end();
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: true, role: 'player', username: 'browser_fixture', nickname: '浏览器玩家' }));
  });
  await new Promise(resolve => hub.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => hub.close(resolve)));

  const app = createAppServer({
    dbPath: ':memory:',
    staticDir: '',
    hubAuthUrl: 'http://127.0.0.1:' + hub.address().port + '/api/auth/me'
  });
  const { port } = await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const origin = 'http://127.0.0.1:' + port;
  const session = new Map();
  let hall = null;
  const openedSockets = [];
  let holdProfile;
  const profileDispatched = new Promise(resolve => { holdProfile = resolve; });

  const globals = {
    window: {
      location: { origin, pathname: '/' },
      localStorage: { getItem: () => hall ? JSON.stringify({ auth: hall }) : null },
      sessionStorage: {
        getItem: key => session.get(key) ?? null,
        setItem: (key, value) => session.set(key, value),
        removeItem: key => session.delete(key)
      }
    },
    uni: {
      getStorageSync: () => null,
      connectSocket: () => {
        const socket = {
          onOpen(handler) { this.open = handler; },
          onMessage() {}, onError() {}, onClose() {}, send() {},
          close() { this.closed = true; }
        };
        openedSockets.push(socket);
        return socket;
      },
      request: options => {
        if (holdProfile && options.url.endsWith('/game-user/info')) {
          holdProfile(options);
          holdProfile = null;
          return;
        }
        fetch(options.url, {
          method: options.method,
          headers: options.header,
          body: JSON.stringify(options.data)
        }).then(async res => {
          options.success({ statusCode: res.status, data: await res.json() });
        }, options.fail);
      }
    }
  };
  for (const [name, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }

  const { default: request, ensureAccessToken, getCachedUser } = await import('../../draw-guess/utils/request.js');
  const first = await ensureAccessToken();
  assert.notEqual(first, 'mock_token');
  const guestUid = getCachedUser().uid;
  await ensureAccessToken(true);
  assert.equal(getCachedUser().uid, guestUid);

  const { default: gameSocket } = await import('../../draw-guess/utils/websocket.js');
  t.after(() => gameSocket.close());
  await gameSocket.connect('fixture-room');
  openedSockets[0].open();
  const delayedProfile = request({ url: '/game-user/info' });
  const oldRequest = await profileDispatched;
  const rejected = assert.rejects(delayedProfile, /账号已切换/);

  hall = { token: 'browser-hall-fixture', role: 'player', username: 'browser_fixture', nickname: '陶艺玩家' };
  await ensureAccessToken();
  oldRequest.success({ statusCode: 401, data: { msg: '旧会话失效' } });
  await rejected;
  assert.equal(getCachedUser().uid, 'hub_browser_fixture');
  assert.equal(getCachedUser().userName, '陶艺玩家');
  assert.equal(gameSocket.send({ type: 'CHAT', data: '旧会话消息' }), false);
  assert.equal(openedSockets[0].closed, true);

  hall = null;
  await ensureAccessToken();
  assert.equal(getCachedUser().uid, guestUid);
});

test('production refuses to start without a configured JWT key', (t) => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalJwtSecret = process.env.JWT_SECRET;
  t.after(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  });
  process.env.NODE_ENV = 'production';
  delete process.env.JWT_SECRET;
  assert.throws(() => createAppServer({ dbPath: ':memory:' }), /JWT_SECRET/);
});

test('a room member cannot start the round on behalf of the room host', async (t) => {
  const app = createAppServer({ dbPath: ':memory:', staticDir: '' });
  const { port } = await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const base = 'http://127.0.0.1:' + port;
  const post = async (path, body, token) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    return fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) });
  };
  const host = (await (await post('/auth/guest', { userName: '房主' })).json()).data;
  const member = (await (await post('/auth/guest', { userName: '玩家' })).json()).data;
  const room = (await (await post('/room/create', { gameCode: 'draw' }, host.accessToken)).json()).data;
  const joined = await post('/room/join', { roomCode: room.roomCode }, member.accessToken);
  assert.equal(joined.status, 200);

  const unauthorized = await post('/room/start', { roomId: room.roomId }, member.accessToken);
  assert.equal(unauthorized.status, 403);
  const authorized = await post('/room/start', { roomId: room.roomId }, host.accessToken);
  assert.equal(authorized.status, 200);
});

test('joining a private room by code enables room details and live updates', async (t) => {
  const app = createAppServer({ dbPath: ':memory:', staticDir: '' });
  const { port } = await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const base = `http://127.0.0.1:${port}`;
  const adminResponse = await fetch(base + '/auth/guest', { method: 'POST' });
  const guestResponse = await fetch(base + '/auth/guest', { method: 'POST' });
  const { user: host } = (await adminResponse.json()).data;
  const { accessToken } = (await guestResponse.json()).data;
  const room = app.roomStore.createRoom(host, { isPublic: false });
  const headers = { Authorization: 'Bearer ' + accessToken };
  const details = base + '/room/info/' + room.roomId;
  const socketUrl = `ws://127.0.0.1:${port}/ws/draw/${room.roomId}`;
  const protocols = ['draw-room-v2', 'draw-auth.' + accessToken];

  assert.equal((await fetch(details, { headers })).status, 404);
  const unjoined = new WebSocket(socketUrl, protocols);
  t.after(() => unjoined.terminate());
  const [closeCode] = await once(unjoined, 'close', { signal: AbortSignal.timeout(1500) });
  assert.equal(closeCode, 4003);

  const joined = await fetch(base + '/room/join', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ roomCode: room.roomCode })
  });
  assert.equal(joined.status, 200);
  assert.equal((await fetch(details, { headers })).status, 200);
  const socket = new WebSocket(socketUrl, protocols);
  t.after(() => socket.terminate());
  const [wire] = await once(socket, 'message', { signal: AbortSignal.timeout(1500) });
  assert.equal(JSON.parse(wire).type, 'PLAYER_JOIN');
  await new Promise(resolve => {
    socket.once('close', resolve);
    socket.close();
  });
});

test('the production game socket carries login credentials in the negotiated handshake header', async (t) => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalJwtKey = process.env.JWT_SECRET;
  t.after(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalJwtKey === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtKey;
  });
  process.env.NODE_ENV = 'production';
  process.env.JWT_SECRET = 'test-socket-signing-key';

  const app = createAppServer({ dbPath: ':memory:', staticDir: '' });
  const { port } = await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const response = await fetch('http://127.0.0.1:' + port + '/auth/guest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: '连接玩家' })
  });
  const { user, accessToken } = (await response.json()).data;
  const room = app.roomStore.createRoom(user, { gameCode: 'draw' });
  const url = 'ws://127.0.0.1:' + port + '/ws/draw/' + room.roomId;

  const socket = new WebSocket(url, ['draw-room-v2', 'draw-auth.' + accessToken]);
  t.after(() => socket.terminate());
  const [wire] = await once(socket, 'message', { signal: AbortSignal.timeout(1500) });
  assert.equal(socket.protocol, 'draw-room-v2');
  assert.equal(JSON.parse(wire).type, 'PLAYER_JOIN');

  const legacy = new WebSocket(url + '?token=' + encodeURIComponent(accessToken));
  t.after(() => legacy.terminate());
  const [code] = await once(legacy, 'close', { signal: AbortSignal.timeout(1500) });
  assert.equal(code, 4001);
});
