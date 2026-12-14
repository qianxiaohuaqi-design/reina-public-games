import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

import { createAppServer } from '../src/index.js';

function createWsClient(url, protocols) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, protocols);
    const queue = [];
    const waiters = [];

    ws.on('message', (buf) => {
      const msg = JSON.parse(buf.toString('utf8'));
      const idx = waiters.findIndex(w => w.predicate(msg));
      if (idx >= 0) {
        const w = waiters.splice(idx, 1)[0];
        clearTimeout(w.timer);
        w.resolve(msg);
      } else {
        queue.push(msg);
      }
    });

    ws.on('open', () => {
      resolve({
        ws,
        send(obj) {
          ws.send(JSON.stringify(obj));
        },
        waitFor(typeOrFn, timeoutMs = 3000) {
          const predicate = typeof typeOrFn === 'function' ? typeOrFn : (m => m.type === typeOrFn);
          const existingIdx = queue.findIndex(predicate);
          if (existingIdx >= 0) {
            return Promise.resolve(queue.splice(existingIdx, 1)[0]);
          }
          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              rej(new Error(`Timeout waiting for WS message (${typeof typeOrFn === 'string' ? typeOrFn : 'predicate'}). Queued: ${JSON.stringify(queue.map(m => m.type))}`));
            }, timeoutMs);
            waiters.push({ predicate, resolve: res, timer });
          });
        },
        close() {
          return new Promise(res => {
            if (ws.readyState === WebSocket.CLOSED) return res();
            ws.once('close', () => res());
            ws.close();
          });
        }
      });
    });
    ws.on('error', reject);
  });
}

async function guestLogin(baseUrl, userName) {
  const res = await fetch(`${baseUrl}/auth/guest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName })
  });
  const j = await res.json();
  return j.data;
}

test('Two-player WebSocket E2E: draw sync, clear/undo, idempotent guess without leak, reconnect sync, invalid frame protection', async () => {
  const app = createAppServer({
    dbPath: ':memory:',
    staticDir: '',
    roomOptions: { selectTimeoutSec: 20, showDurationSec: 2, defaultRoundTime: 30 }
  });
  const addr = await app.listen(0, '127.0.0.1');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsBase = `ws://127.0.0.1:${addr.port}/ws`;

  let clientA;
  let clientB;
  let clientBReconnected;

  try {
    const authA = await guestLogin(baseUrl, '画手小绿');
    const authB = await guestLogin(baseUrl, '猜手小橙');

    // A creates room
    const createRes = await fetch(`${baseUrl}/room/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authA.accessToken}` },
      body: JSON.stringify({ gameCode: 'draw', roomName: '双人联机房', maxPlayers: 6, roundCount: 2, roundTime: 30 })
    });
    const room = (await createRes.json()).data;

    // Both connect WS
    clientA = await createWsClient(`${wsBase}/draw/${room.roomId}?token=${authA.accessToken}`);
    await clientA.waitFor('PLAYER_JOIN');

    clientB = await createWsClient(`${wsBase}/draw/${room.roomId}?token=${authB.accessToken}`);
    await clientB.waitFor('PLAYER_JOIN');

    // Heartbeat & QoS ACK check
    clientA.send({ type: 'HEARTBEAT', data: null, msgId: 'hb-1', qos: 1, ack: true });
    const ack = await clientA.waitFor('ACK');
    assert.equal(ack.data.msgId, 'hb-1');
    const pong = await clientA.waitFor('HEARTBEAT');
    assert.equal(pong.data, 'pong');

    // Both toggle ready -> auto-starts round 1 with A as drawer
    clientA.send({ type: 'PLAYER_READY', data: null });
    clientB.send({ type: 'PLAYER_READY', data: null });

    const wordListMsg = await clientA.waitFor('DRAW_WORD_LIST');
    assert.equal(wordListMsg.data.words.length, 4);
    const chosenWord = wordListMsg.data.words[0];

    // A selects word 0 -> both enter DRAW
    clientA.send({ type: 'DRAW_SELECT_WORD', data: { wordIndex: 0 } });
    const stateB = await clientB.waitFor(m => m.type === 'GAME_STATE' && m.data.stage === 'DRAW');
    assert.equal(stateB.data.drawerId, authA.user.uid);
    assert.equal(stateB.data.characterNum, chosenWord.length);

    // Review Focus #4: out-of-range coordinate & oversized frame rejected safely with ERROR
    clientA.send({
      type: 'DRAW_PATH',
      data: { tool: 'pen', strokeId: 'bad-1', paths: [{ x: 1.5, y: -0.2 }], color: '#000', width: 0.02, isEnd: true }
    });
    const coordErr = await clientA.waitFor('ERROR');
    assert.match(coordErr.data, /归一化/);

    // Oversized > 256KiB payload rejected with ERROR (must not crash server)
    clientA.ws.send(JSON.stringify({ type: 'CHAT', data: 'x'.repeat(270 * 1024) }));
    const sizeErr = await clientA.waitFor('ERROR');
    assert.match(sizeErr.data, /256 KiB/);

    // Valid stroke 1 -> clear -> valid stroke 2 -> B receives broadcasts
    clientA.send({
      type: 'DRAW_PATH',
      data: { tool: 'pen', strokeId: 's-old', paths: [{ x: 0.1, y: 0.1 }, { x: 0.4, y: 0.4 }], color: '#ef4444', width: 0.02, isEnd: true }
    });
    const bStroke1 = await clientB.waitFor(m => m.type === 'DRAW_BROADCAST' && m.data.strokeId === 's-old');
    assert.equal(bStroke1.data.color, '#ef4444');

    clientA.send({ type: 'DRAW_PATH', data: { tool: 'clear' } });
    await clientB.waitFor(m => m.type === 'DRAW_BROADCAST' && m.data.tool === 'clear');

    clientA.send({
      type: 'DRAW_PATH',
      data: { tool: 'pen', strokeId: 's-new', paths: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.8 }], color: '#22c55e', width: 0.03, isEnd: true }
    });
    await clientB.waitFor(m => m.type === 'DRAW_BROADCAST' && m.data.strokeId === 's-new');

    // Review Focus #3: Client B disconnects and reconnects mid-round -> receives DRAW_STATE_SYNC with ONLY s-new (not cleared s-old!)
    await clientB.close();
    clientBReconnected = await createWsClient(`${wsBase}/draw/${room.roomId}?token=${authB.accessToken}`);
    const syncMsg = await clientBReconnected.waitFor('DRAW_STATE_SYNC');
    assert.equal(syncMsg.data.stage, 'DRAW');
    assert.equal(syncMsg.data.strokes.length, 1);
    assert.equal(syncMsg.data.strokes[0].strokeId, 's-new');
    assert.equal(syncMsg.data.myWord, ''); // non-drawer must NOT receive answer

    // Review Focus #2: Drawer cannot guess
    clientA.send({ type: 'DRAW_GUESS', data: { word: chosenWord } });
    const drawerGuessErr = await clientA.waitFor('ERROR');
    assert.match(drawerGuessErr.data, /画手不能/);

    // B submits wrong guess -> broadcasted as CHAT with isGuess=true
    clientBReconnected.send({ type: 'DRAW_GUESS', data: { word: '肯定不是这个词' } });
    const wrongChat = await clientA.waitFor(m => m.type === 'CHAT' && m.data.isGuess === true);
    assert.equal(wrongChat.data.message, '肯定不是这个词');

    // B submits correct answer -> receives DRAW_GUESS_RESULT, A gets DRAW_CORRECT (no word leaked), round ends and painting saved to SQLite!
    clientBReconnected.send({ type: 'DRAW_GUESS', data: { word: chosenWord } });
    const guessRes = await clientBReconnected.waitFor('DRAW_GUESS_RESULT');
    assert.equal(guessRes.data.word, chosenWord);
    assert.equal(guessRes.data.score, 10);

    const correctBroadcast = await clientA.waitFor('DRAW_CORRECT');
    assert.equal(correctBroadcast.data.userName, '猜手小橙');
    assert.equal(correctBroadcast.data.word, undefined); // Must not leak answer in room broadcast

    const roundEnd = await clientA.waitFor('DRAW_ROUND_END');
    assert.equal(roundEnd.data.word, chosenWord);
    assert.ok(roundEnd.data.paintId.startsWith('paint_'));

    // Verify painting was automatically persisted into SQLite gallery!
    const galleryRes = await fetch(`${baseUrl}/draw/paintings/my`, {
      headers: { Authorization: `Bearer ${authA.accessToken}` }
    });
    const galleryData = (await galleryRes.json()).data;
    assert.ok(galleryData.myPaintings.some(p => p.paintId === roundEnd.data.paintId && p.wordName === chosenWord));

    // Verify B's score persisted into SQLite leaderboard!
    const myRankB = await fetch(`${baseUrl}/ranking/my?type=score`, {
      headers: { Authorization: `Bearer ${authB.accessToken}` }
    });
    const rankBData = (await myRankB.json()).data;
    assert.equal(rankBData.totalScore, 10);
    assert.equal(rankBData.guessCorrectCount, 1);
  } finally {
    if (clientA) await clientA.close();
    if (clientB) await clientB.close();
    if (clientBReconnected) await clientBReconnected.close();
    await app.close();
  }
});

test('Three-player idempotent guess check: duplicate correct guess rejected without extra points (Review Focus #2)', async () => {
  const app = createAppServer({
    dbPath: ':memory:',
    staticDir: '',
    roomOptions: { selectTimeoutSec: 20, showDurationSec: 2, defaultRoundTime: 30 }
  });
  const addr = await app.listen(0, '127.0.0.1');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsBase = `ws://127.0.0.1:${addr.port}/ws`;

  let cA, cB, cC;
  try {
    const authA = await guestLogin(baseUrl, '画手A');
    const authB = await guestLogin(baseUrl, '猜手B');
    const authC = await guestLogin(baseUrl, '猜手C');

    const createRes = await fetch(`${baseUrl}/room/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authA.accessToken}` },
      body: JSON.stringify({ gameCode: 'draw', roomName: '三人幂等房', maxPlayers: 6, roundCount: 3 })
    });
    const room = (await createRes.json()).data;

    cA = await createWsClient(`${wsBase}/draw/${room.roomId}?token=${authA.accessToken}`);
    cB = await createWsClient(`${wsBase}/draw/${room.roomId}?token=${authB.accessToken}`);
    cC = await createWsClient(`${wsBase}/draw/${room.roomId}?token=${authC.accessToken}`);
    await cC.waitFor('PLAYER_JOIN');

    cA.send({ type: 'PLAYER_READY' });
    cB.send({ type: 'PLAYER_READY' });
    cC.send({ type: 'PLAYER_READY' });

    const words = await cA.waitFor('DRAW_WORD_LIST');
    const answer = words.data.words[0];
    cA.send({ type: 'DRAW_SELECT_WORD', data: { wordIndex: 0 } });
    await cB.waitFor(m => m.type === 'GAME_STATE' && m.data.stage === 'DRAW');

    // First correct guess by B -> +10
    cB.send({ type: 'DRAW_GUESS', data: { word: answer } });
    const first = await cB.waitFor('DRAW_GUESS_RESULT');
    assert.equal(first.data.score, 10);

    // Second duplicate correct guess by B -> must be rejected with ERROR, score stays 10
    cB.send({ type: 'DRAW_GUESS', data: { word: answer } });
    const dupErr = await cB.waitFor('ERROR');
    assert.match(dupErr.data, /已经猜对/);

    const rankRes = await fetch(`${baseUrl}/ranking/my?type=score`, {
      headers: { Authorization: `Bearer ${authB.accessToken}` }
    });
    assert.equal((await rankRes.json()).data.totalScore, 10);
  } finally {
    if (cA) await cA.close();
    if (cB) await cB.close();
    if (cC) await cC.close();
    await app.close();
  }
});

test('Drawer can finish round early via DRAW_FINISH_ROUND and idle zombie rooms are pruned safely', async () => {
  const app = createAppServer({
    dbPath: ':memory:',
    staticDir: '',
    roomOptions: { selectTimeoutSec: 20, showDurationSec: 2, defaultRoundTime: 60, idleRoomTtlMs: 100 }
  });
  const addr = await app.listen(0, '127.0.0.1');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsBase = `ws://127.0.0.1:${addr.port}/ws`;

  let cA;
  try {
    const authA = await guestLogin(baseUrl, '独行画师');
    const createRes = await fetch(`${baseUrl}/room/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authA.accessToken}` },
      body: JSON.stringify({ gameCode: 'draw', roomName: '双人速画房', maxPlayers: 6, roundCount: 1 })
    });
    const room = (await createRes.json()).data;

    cA = await createWsClient(`${wsBase}/draw/${room.roomId}?token=${authA.accessToken}`);
    await cA.waitFor('PLAYER_JOIN');
    const second = app.db.upsertGuestUser({ userName: '猜手' });
    assert.ok(app.roomStore.joinRoomByCode(second, room.roomCode).room);
    assert.equal(app.roomStore.toggleReady(room.roomId, second.uid).started, false);
    cA.send({ type: 'PLAYER_READY' });

    const words = await cA.waitFor('DRAW_WORD_LIST');
    cA.send({ type: 'DRAW_SELECT_WORD', data: { wordIndex: 0 } });
    await cA.waitFor(m => m.type === 'GAME_STATE' && m.data.stage === 'DRAW');

    cA.send({
      type: 'DRAW_PATH',
      data: { tool: 'pen', strokeId: 's-early', paths: [{ x: 0.2, y: 0.2 }, { x: 0.7, y: 0.7 }], color: '#3b82f6', width: 0.02, isEnd: true }
    });
    cA.send({ type: 'DRAW_FINISH_ROUND', data: null });

    const roundEnd = await cA.waitFor('DRAW_ROUND_END');
    assert.equal(roundEnd.data.word, words.data.words[0]);
    assert.ok(roundEnd.data.paintId.startsWith('paint_'));

    // While drawer is still connected, pruneIdleRooms MUST NOT prune active room
    assert.equal(app.roomStore.pruneIdleRooms(Date.now() + 5000), 0);

    // Disconnect and wait a brief tick for server close handler, then zombie room pruned cleanly
    await cA.close();
    cA = null;
    await new Promise(r => setTimeout(r, 40));
    const pruned = app.roomStore.pruneIdleRooms(Date.now() + 5000);
    assert.equal(pruned, 1);
    assert.equal(app.roomStore.getRoomInfo(room.roomId), null);
  } finally {
    if (cA) await cA.close();
    await app.close();
  }
});

test('the last online player can invite another after an offline host leaves', async () => {
  const app = createAppServer({
    dbPath: ':memory:',
    staticDir: '',
    roomOptions: { selectTimeoutSec: 20, showDurationSec: 2, defaultRoundTime: 60 }
  });
  const addr = await app.listen(0, '127.0.0.1');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsBase = `ws://127.0.0.1:${addr.port}/ws`;

  let cGhost, cActive;
  try {
    const authGhost = await guestLogin(baseUrl, '离线老玩家');
    const authActive = await guestLogin(baseUrl, '在线新玩家');

    const createRes = await fetch(`${baseUrl}/room/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authGhost.accessToken}` },
      body: JSON.stringify({ gameCode: 'draw', roomName: '防卡死验证房', maxPlayers: 6, roundCount: 2 })
    });
    const room = (await createRes.json()).data;

    // Ghost connects and immediately disconnects (becomes OFFLINE, unready)
    cGhost = await createWsClient(`${wsBase}/draw/${room.roomId}?token=${authGhost.accessToken}`);
    await cGhost.waitFor('PLAYER_JOIN');
    await cGhost.close();
    cGhost = null;
    await new Promise(r => setTimeout(r, 40));

    // One player stays ready until another joins without blocking on the departed host.
    cActive = await createWsClient(`${wsBase}/draw/${room.roomId}?token=${authActive.accessToken}`);
    await cActive.waitFor('PLAYER_JOIN');
    cActive.send({ type: 'PLAYER_READY' });
    await cActive.waitFor('PLAYER_READY');
    const other = app.db.upsertGuestUser({userName: '新玩家'});
    assert.ok(app.roomStore.joinRoomByCode(other, room.roomCode).room);
    assert.equal(app.roomStore.toggleReady(room.roomId, other.uid).started, true);
    const wordList = await cActive.waitFor('DRAW_WORD_LIST');
    assert.equal(wordList.data.words.length, 4);
  } finally {
    if (cGhost) await cGhost.close();
    if (cActive) await cActive.close();
    await app.close();
  }
});

test('a participant missing the last reveal receives the final scores on reconnect, a late guest does not', async t => {
  const app = createAppServer({
    dbPath: ':memory:', staticDir: '', hubAuthUrl: '',
    roomOptions: { showDurationSec: 1 }
  });
  const { port } = await app.listen(0, '127.0.0.1');
  const base = 'http://127.0.0.1:' + port;
  const clients = [];
  t.after(async () => {
    await Promise.all(clients.map(client => client.close()));
    await app.close();
  });
  const [a, b, c] = await Promise.all(['画手甲', '猜手乙', '候场丙'].map(name => guestLogin(base, name)));
  const res = await fetch(base + '/room/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + a.accessToken },
    body: JSON.stringify({ roundCount: 2, isPublic: true })
  });
  const { roomId } = (await res.json()).data;
  async function enter(person) {
    const client = await createWsClient('ws://127.0.0.1:' + port + '/ws/draw/' + roomId,
      ['draw-room-v2', 'draw-auth.' + person.accessToken]);
    clients.push(client);
    await client.waitFor('PLAYER_JOIN');
    return client;
  }
  const A = await enter(a);
  const B = await enter(b);
  A.send({ type: 'PLAYER_READY' });
  B.send({ type: 'PLAYER_READY' });
  for (const [drawer, guesser] of [[A, B], [B, A]]) {
    const options = await drawer.waitFor('DRAW_WORD_LIST');
    drawer.send({ type: 'DRAW_SELECT_WORD', data: { wordIndex: 0 } });
    await guesser.waitFor(msg => msg.type === 'GAME_STATE' && msg.data.stage === 'DRAW');
    guesser.send({ type: 'DRAW_GUESS', data: { word: options.data.words[0] } });
    await Promise.all([drawer.waitFor('DRAW_ROUND_END'), guesser.waitFor('DRAW_ROUND_END')]);
  }
  await B.close();
  const final = await A.waitFor('GAME_END');
  assert.deepEqual(final.data, { [a.user.uid]: 14, [b.user.uid]: 14 });
  const again = await enter(b);
  assert.deepEqual((await again.waitFor('GAME_END')).data, final.data);
  const waiting = await enter(c);
  waiting.send({ type: 'HEARTBEAT', data: null });
  const first = await waiting.waitFor(msg => ['HEARTBEAT', 'GAME_END', 'DRAW_STATE_SYNC'].includes(msg.type));
  assert.equal(first.type, 'HEARTBEAT');
});

test('three players complete relay through WebSocket, with host navigation and votes', async t => {
  const app = createAppServer({dbPath: ':memory:', staticDir: ''});
  const {port} = await app.listen(0);
  const base = 'http://127.0.0.1:' + port;
  const members = await Promise.all(['甲','乙','丙'].map(name => guestLogin(base, name)));
  const clients = [];
  t.after(async () => {
    await Promise.all(clients.map(client => client.close()));
    await app.close();
  });
  const {roomId} = app.roomStore.createRoom(members[0].user, { gameMode: 'relay' });
  for (const member of members) {
    const client = await createWsClient('ws://127.0.0.1:' + port + '/ws/draw/' + roomId,
      ['draw-room-v2', 'draw-auth.' + member.accessToken]);
    clients.push(client);
    await client.waitFor('PLAYER_JOIN');
  }
  const [host, guest] = clients;
  host.send({type: 'ADD_BOT'});
  assert.match((await host.waitFor('ERROR')).data, /未知消息类型/);
  for (const client of clients) client.send({type: 'PLAYER_READY'});
  for (let turn = 1; turn <= 4; turn++) {
    const tasks = await Promise.all(clients.map(c => c.waitFor(msg =>
      msg.type === 'RELAY_STATE' && msg.data.stepIndex === turn && !msg.data.myTask?.submitted)));
    assert.equal(new Set(tasks.map(msg => msg.data.myTask.bookId)).size, 3);
    for (const [i, client] of clients.entries()) {
      const task = tasks[i].data.myTask;
      assert.equal(tasks[i].data.books.length, 0);
      if (turn % 2 === 1) {
        assert.equal(task.taskType, 'draw');
        client.send({type:'RELAY_SUBMIT_DRAW', data:[{
          tool:'pen',strokeId:'stroke-' + i,paths:[{x:0.1,y:0.1},{x:0.9,y:0.9}]
        }]});
      } else {
        assert.equal(task.taskType, 'guess');
        assert.equal(task.prevStrokes[0].strokeId, 'stroke-' + ((i + 2) % 3));
        client.send({type:'RELAY_SUBMIT_GUESS',data:{text:'猜词' + i}});
      }
    }
  }
  const {data} = await host.waitFor(msg => msg.type === 'RELAY_STATE' && msg.data.stage === 'RELAY_REVEAL');
  assert.equal(data.books.length, 3);
  assert.ok(data.books.every(b => b.pages.length === 5));
  host.send({type:'RELAY_REVEAL_NAV',data:{bookIdx:2}});
  assert.equal((await guest.waitFor('RELAY_REVEAL_SYNC')).data.bookIdx, 2);
  guest.send({type:'RELAY_VOTE_BOOK',data:{bookId:data.books[2].bookId,vote:'happy'}});
  assert.equal((await host.waitFor('RELAY_BOOK_VOTED')).data.votes.happy, 1);
});
