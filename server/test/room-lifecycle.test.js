import test from 'node:test';
import assert from 'node:assert/strict';
import { initDb } from '../src/db.js';
import { createRoomStore } from '../src/roomStore.js';

function table(t, players = 'ABC', options = {}) {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const db = initDb(':memory:');
  const store = createRoomStore(db);
  t.after(() => {
    store.disposeAll();
    db.close();
  });
  const users = Object.fromEntries([...players].map(uid => [uid, db.upsertGuestUser({ uid, userName: uid })]));
  const { roomId: id, roomCode } = store.createRoom(users.A, { roundCount: 4, ...options });
  for (const uid of players.slice(1)) assert.ok(store.joinRoomByCode(users[uid], roomCode).room);
  const events = [];
  store.setBroadcaster({
    toRoom: (_, msg) => events.push(msg),
    toUser: (_, uid, msg) => events.push({ ...msg, uid }),
    isUserOnline: () => true
  });
  const room = () => store.getRoomInfo(id, 'A');
  const game = (uid = 'A') => store.buildStateSyncPayload(store.getRawRoom(id), uid);
  const relay = (uid = 'A') => store.buildRelayStatePayload(store.getRawRoom(id), uid);
  const start = () => assert.ok(store.startGameForHost(id, 'A').room);
  return { id, roomCode, store, db, users, events, room, game, relay, start };
}

for (const stage of ['DRAW', 'SHOW']) {
  test('A leaving during ' + stage + ' advances exactly once to B after the reveal', t => {
    const { id, store, start, events, room, game } = table(t);
    start();
    assert.ok(store.selectWord(id, 'A', 0).ok);
    if (stage === 'SHOW') assert.ok(store.finishRoundByDrawer(id, 'A').ok);
    store.leaveRoom('A', id);
    assert.equal(room().creatorId, 'B');
    assert.equal(events.filter(m => m.type === 'DRAW_ROUND_END').length, 1);
    t.mock.timers.tick(5000);
    const next = game('B');
    assert.deepEqual([next.round, next.stage, next.drawerId], [2, 'SELECT', 'B']);
  });
}

for (const gameMode of ['classic', 'relay']) {
  test(gameMode + ' accepts reconnects, but prevents new players joining mid-round', t => {
    const { id, users, roomCode, store, start, room } = table(t, 'AB', { gameMode });
    start();
    assert.match(store.joinRoomByCode({ uid: 'C' }, roomCode).error, /游戏已开始/);
    assert.ok(store.joinRoomById(users.B, id).room);
    assert.deepEqual(room().players.map(p => p.uid), ['A', 'B']);
  });
}

test('a disconnected waiting host cannot prevent a remaining player from starting', t => {
  const { store, id, room } = table(t);
  store.markOffline(id, 'A');
  assert.equal(room().creatorId, 'B');
  assert.ok(store.toggleReady(id, 'B').ok);
  assert.deepEqual(room().players.map(p => p.uid), ['B', 'C']);
  assert.equal(store.startGameForHost(id, 'B').room.status, 'PLAYING');
});

test('active ready requests cannot clear a disconnected player or their score and turn', t => {
  const { store, id, start, users, game } = table(t);
  start();
  store.selectWord(id, 'A', 0);
  const word = game().myWord;
  assert.ok(store.handleGuess(id, 'B', { word }).correct);
  store.markOffline(id, 'B');
  assert.ok(store.toggleReady(id, 'C').error);
  assert.equal(store.joinRoomById(users.B, id).room.currentPlayers, 3);
  const state = game('B');
  assert.equal(state.iGuessed, true);
  assert.equal(state.players.find(p => p.uid === 'B').score, 10);
  assert.ok(store.handleGuess(id, 'B', { word }).error);
  assert.ok(store.handleGuess(id, 'C', { word }).correct);
  t.mock.timers.tick(5000);
  assert.equal(game().drawerId, 'B');
});

test('a participant absent for one turn can resume the original rotation', t => {
  const { store, id, start, users, game } = table(t, 'AB');
  start();
  store.selectWord(id, 'A', 0);
  assert.ok(store.handleGuess(id, 'B', { word: game().myWord }).correct);
  store.markOffline(id, 'B');
  t.mock.timers.tick(5000);
  assert.equal(game().drawerId, 'A');
  store.joinRoomById(users.B, id);
  assert.equal(game('B').players[1].score, 10);
  store.selectWord(id, 'A', 0);
  assert.ok(store.handleGuess(id, 'B', { word: game().myWord }).correct);
  t.mock.timers.tick(5000);
  assert.equal(game().drawerId, 'B');
});


test('the final unsolved player leaving reveals the word once and keeps earned scores', t => {
  const { store, id, start, game, events } = table(t);
  start();
  store.selectWord(id, 'A', 0);
  assert.ok(store.handleGuess(id, 'B', { word: game().myWord }).correct);
  store.leaveRoom('C', id);
  store.leaveRoom('C', id);
  assert.equal(game().stage, 'SHOW');
  assert.equal(events.filter(m => m.type === 'DRAW_ROUND_END').length, 1);
  assert.deepEqual(game().roundEnd.scores.map(p => p.score), [4, 10]);
});

for (const stage of ['SELECT', 'DRAW', 'SHOW']) {
  test('the sole guesser leaving in ' + stage + ' ends the game without a solo round', t => {
    const { store, id, start, game, events, room } = table(t, 'AB');
    start();
    if (stage !== 'SELECT') store.selectWord(id, 'A', 0);
    if (stage === 'SHOW') store.finishRoundByDrawer(id, 'A');
    store.leaveRoom('B', id);
    t.mock.timers.tick(5000);
    assert.equal(room().status, 'WAITING');
    assert.equal(game().stage, 'GAME_END');
    assert.equal(events.filter(m => m.type === 'GAME_END').length, 1);
    assert.equal(events.some(m => m.type === 'GAME_STATE' && m.data.round > 1), false);
    assert.equal(room().players[0].ready, false);
  });
}


const line = (x = 0.1) => [{ tool: 'pen', width: 0.01, paths: [{ x, y: 0.4 }, { x: 0.5, y: 0.5 }] }];

test('relay advances after the last unsent player leaves, preserving books and valid progress', t => {
  const { store, id, start, relay, room, events } = table(t, 'ABC', { gameMode: 'relay' });
  start();
  for (const uid of 'AB') assert.ok(store.handleRelayDraw(id, uid, line()).ok);
  store.leaveRoom('C', id);
  const second = relay();
  assert.equal(second.stepIndex, 2);
  assert.equal(second.totalPlayers, 2);
  assert.equal(second.players.length, 2);
  assert.deepEqual(second.myTask.prevStrokes, []);
  assert.match(second.myTask.prevAuthorName, /离席/);
  assert.ok(store.handleRelayGuess(id, 'A', '杯子').ok);
  assert.equal(events.findLast(m => m.type === 'RELAY_PROGRESS').data.totalPlayers, 2);
  store.handleRelayGuess(id, 'B', '碗');
  for (const uid of 'AB') store.handleRelayDraw(id, uid, line());
  for (const uid of 'AB') store.handleRelayGuess(id, uid, '花瓶');
  assert.equal(room().status, 'WAITING');
  assert.equal(relay().books.length, 3);
  assert.ok(relay().books.every(b => b.pages.length === 5));
  store.leaveRoom('A', id);
  assert.equal(relay('B').creatorId, 'B');
  assert.ok(store.handleRelayRevealNav(id, 'B', { bookIdx: 1 }).ok);
});

test('a relay departure leaving one player opens partial review without solo steps or completion bonus', t => {
  const { store, id, start, relay, room, events, db } = table(t, 'AB', { gameMode: 'relay' });
  start();
  store.handleRelayDraw(id, 'A', line());
  store.leaveRoom('B', id);
  assert.equal(room().status, 'WAITING');
  assert.equal(relay().stage, 'RELAY_REVEAL');
  assert.equal(relay().books[0].pages[1].authorUid, 'A');
  assert.equal(db.getUserById('A').totalScore, 0);
  t.mock.timers.tick(61000);
  assert.equal(events.filter(m => m.type === 'RELAY_STATE' && m.data.stage === 'RELAY_REVEAL').length, 1);
});


test('relay pages are sealed, with identical retries safe for both drawing and guessing', t => {
  const { store, id, start, relay } = table(t, 'AB', { gameMode: 'relay' });
  start();
  assert.ok(store.handleRelayDraw(id, 'A', line(0.13)).ok);
  assert.ok(store.handleRelayDraw(id, 'A', line(0.13)).ok);
  assert.ok(store.handleRelayDraw(id, 'A', line(0.39)).error);
  store.handleRelayDraw(id, 'B', line());
  assert.equal(relay('B').myTask.prevStrokes[0].paths[0].x, 0.13);
  assert.ok(store.handleRelayGuess(id, 'B', '笑脸').ok);
  assert.ok(store.handleRelayGuess(id, 'B', '笑脸').ok);
  assert.ok(store.handleRelayGuess(id, 'B', '太阳').error);
  store.handleRelayGuess(id, 'A', '兔子');
  assert.equal(relay().myTask.promptText, '笑脸');
});


test('likes during drawing and reveal persist exactly once and are visible after reconnect', t => {
  const { store, id, start, db, game } = table(t);
  start();
  store.selectWord(id, 'A', 0);
  store.handleDrawPath(id, 'A', line()[0]);
  assert.ok(store.handleLike(id, 'B').ok);
  assert.ok(store.handleLike(id, 'B').error);
  store.finishRoundByDrawer(id, 'A');
  assert.equal(db.listPaintingsForUser('A').myPaintings[0].likes, 1);
  assert.ok(store.handleLike(id, 'C').ok);
  assert.equal(game('B').roundEnd.likeCount, 2);
  assert.equal(db.listPaintingsForUser('A').myPaintings[0].likes, 2);
  assert.equal(db.getUserById('A').totalLikes, 2);
});


test('a new arrival in the waiting room cannot recover the previous classic drawing', t => {
  const { store, id, start, roomCode, game } = table(t, 'AB');
  start();
  store.selectWord(id, 'A', 0);
  store.handleDrawPath(id, 'A', line()[0]);
  store.leaveRoom('B', id);
  t.mock.timers.tick(5000);
  assert.ok(store.joinRoomByCode({ uid: 'visitor' }, roomCode).room);
  assert.equal(game('visitor'), null);
  assert.equal(game().finalScores.A, 0);
});

test('new waiting visitors cannot see, save or react to a completed relay and mode changes clear replay', t => {
  const { store, id, start, roomCode, relay } = table(t, 'AB', { gameMode: 'relay' });
  start();
  store.handleRelayDraw(id, 'A', line());
  store.leaveRoom('B', id);
  assert.ok(store.joinRoomByCode({ uid: 'visitor' }, roomCode).room);
  assert.equal(relay('visitor'), null);
  const payload = { bookId: 'book_0', stepIndex: 1 };
  assert.ok(store.handleRelaySavePage(id, 'visitor', payload).error);
  assert.ok(store.handleRelayReactPage(id, 'visitor', payload).error);
  assert.ok(store.handleRelayVoteBook(id, 'visitor', payload).error);
  assert.ok(store.changeRoomMode(id, 'A', 'classic').ok);
  assert.equal(relay(), null);
});


function finishRelay(store, id, uids) {
  for (let pair = 0; pair < 2; pair++) {
    for (const uid of uids) assert.ok(store.handleRelayDraw(id, uid, line()).ok);
    for (const uid of uids) assert.ok(store.handleRelayGuess(id, uid, '灯笼').ok);
  }
}

test('saving a private relay page after a waiting visitor joins never shares it with that visitor', t => {
  const { store, id, db, roomCode, start } = table(t, 'AB', { gameMode: 'relay', isPublic: false });
  start();
  finishRelay(store, id, ['A', 'B']);
  const c = db.upsertGuestUser({ uid: 'C', userName: 'C' });
  assert.ok(store.joinRoomByCode(c, roomCode).room);
  const saved = store.handleRelaySavePage(id, 'A', { bookId: 'book_1', stepIndex: 1 });
  assert.ok(saved.ok);
  assert.equal(db.getPaintingById(saved.paintId, 'A').painterUid, 'B');
  assert.equal(db.getPaintingById(saved.paintId, 'B').painterUid, 'B');
  assert.equal(db.getPaintingById(saved.paintId, 'C'), null);
});

test('a returning reviewer can lead without granting a new waiting host access to the old books', t => {
  const { store, id, db, roomCode, users, start, relay } = table(t, 'AB', { gameMode: 'relay', isPublic: false });
  start();
  finishRelay(store, id, ['A', 'B']);
  const c = db.upsertGuestUser({ uid: 'C', userName: 'C' });
  assert.ok(store.joinRoomByCode(c, roomCode).room);
  store.markOffline(id, 'B');
  store.leaveRoom('A', id);
  assert.equal(store.getRoomInfo(id, 'C').creatorId, 'C');
  const joined = store.joinRoomByCode(users.B, roomCode);
  assert.equal(joined.room.creatorId, 'C');
  assert.equal(joined.room.relayLeaderId, 'B');
  assert.equal(relay('B').relayLeaderId, 'B');
  assert.equal(relay('C'), null);
  assert.ok(store.handleRelayRevealNav(id, 'C', { bookIdx: 1 }).error);
  assert.ok(store.handleRelayRevealNav(id, 'B', { bookIdx: 1 }).ok);
  assert.equal(relay('B').revealCursor.bookIdx, 1);
  assert.equal(store.startGameForHost(id, 'B').status, 403);
  assert.ok(store.startGameForHost(id, 'C').room);
  assert.equal(store.getRoomInfo(id, 'C').relayLeaderId, '');
});


test('classic room chat masks an unrevealed word, including after reconnect', t => {
  const { store, id, start, game } = table(t, 'AB');
  start();
  assert.ok(store.selectWord(id, 'A', 0).ok);
  const secret = game().myWord;
  assert.ok(secret);
  const { chat } = store.handleChat(id, 'A', '我画的' + secret);
  assert.equal(chat.message, '我画的***');
  assert.deepEqual(game('B').recentChats, [chat]);
});
