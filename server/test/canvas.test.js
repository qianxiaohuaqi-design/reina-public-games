import test from 'node:test';
import assert from 'node:assert/strict';
import { initDb } from '../src/db.js';
import { createRoomStore } from '../src/roomStore.js';
import { PaintReplayEngine, renderStaticArtwork } from '../../draw-guess/utils/replay.js';
import { createStrokeStack, fromNormalizedPayload, toNormalizedPayload } from '../../draw-guess/utils/strokeStack.js';

test('a wide sheet fits a portrait viewer and new strokes after rotation still align', () => {
  const stack = createStrokeStack();
  const stroke = toNormalizedPayload({
    strokeId: 'square', color: '#ffffff', tool: 'pen', width: 20,
    paths: [{ x: 300, y: 100 }, { x: 500, y: 300 }]
  }, 800, 400);
  stack.pushStroke(stroke, 0);
  stack.pushClear();
  stack.undo();
  const [wire] = stack.getVisibleStrokes();
  const phone = fromNormalizedPayload(wire, 400, 600);
  assert.deepEqual(phone.paths, [{ x: 150, y: 250 }, { x: 250, y: 350 }]);
  assert.equal(phone.width, 10);
  assert.equal(phone.tool, 'pen');
  const next = toNormalizedPayload({ ...phone, aspect: wire.aspect }, 400, 600);
  assert.deepEqual(next.paths, wire.paths);
  assert.equal(next.width, wire.width);
  assert.equal(next.aspect, 2);
  assert.equal(stack.canRedo(), true);
  stack.redo();
  assert.equal(stack.getVisibleStrokes().length, 0);
});

const sample = {
  tool: 'pen', strokeId: 'paper', color: '#ffffff', bgColor: '#fef9c3', aspect: 2,
  width: 0.05, paths: [{ x: 0.25, y: 0 }, { x: 0.75, y: 1 }], isEnd: true
};

test('gallery thumbnails and replay render white ink and erasers on a colored sheet in the same frame', () => {
  const artwork = [sample, { ...sample, tool: 'eraser', color: '#aaaaaa' }];
  const colors = [], points = [];
  const ctx = {
    setFillStyle(c) { colors.push(c); }, setStrokeStyle(c) { colors.push(c); },
    moveTo(x, y) { points.push([x, y]); },
    lineTo() {}, beginPath() {}, stroke() {}, fillRect() {}, draw() {},
    setLineWidth() {}, setLineCap() {}, setLineJoin() {}
  };
  renderStaticArtwork(ctx, artwork, 400, 600);
  assert.deepEqual(colors, ['#fef9c3', '#ffffff', '#fef9c3']);
  assert.deepEqual(points, [[100, 200], [100, 200]]);
  colors.length = points.length = 0;
  const engine = new PaintReplayEngine(ctx, 400, 600);
  engine.loadStrokes(artwork);
  for (let i = 0; i < 4; i++) engine.step();
  assert.deepEqual(colors, ['#fef9c3', '#ffffff', '#ffffff', '#fef9c3', '#fef9c3']);
  assert.ok(points.every(([x, y]) => x === 100 && y === 200));
  engine.resize(artwork, 600, 300);
  assert.equal(engine.getState().drawnPoints, 4);
  assert.equal(engine.getState().isFinished, true);
  assert.deepEqual(points.at(-1), [150, 0]);
  engine.loadStrokes(artwork);
  engine.step();
  engine.resize(artwork, 400, 600);
  assert.equal(engine.getState().drawnPoints, 1);
  assert.deepEqual(points.at(-1), [100, 200]);
  engine.loadStrokes([{ ...sample, bgColor: undefined }]);
  assert.equal(colors.at(-1), '#ffffff');
});

function start(t, gameMode) {
  const db = initDb(':memory:');
  const store = createRoomStore(db);
  t.after(() => { store.disposeAll(); db.close(); });
  const messages = [];
  store.setBroadcaster({
    toRoom(roomId, msg, omit) { messages.push({ ...msg, omit }); },
    toUser() {}, isUserOnline: () => true
  });
  const a = db.upsertGuestUser({ uid: 'canvas-a', userName: '画手' });
  const b = db.upsertGuestUser({ uid: 'canvas-b', userName: '猜手' });
  const { roomId } = store.createRoom(a, { gameMode, maxPlayers: 2 });
  store.joinRoomById(b, roomId);
  store.startGame(roomId);
  const room = store.getRawRoom(roomId);
  return { store, db, room, roomId, messages, a: a.uid, b: b.uid };
}

test('paper changes broadcast separately and persist through clear/undo, reconnect, summary and gallery', t => {
  const { store, db, room, roomId, messages, a, b } = start(t, 'classic');
  store.selectWord(roomId, a, 0);
  const send = data => store.handleDrawPath(roomId, a, data);
  const sync = () => store.buildStateSyncPayload(room, b);
  const paper = { tool: 'background', bgColor: '#fef9c3' };
  assert.ok(store.handleDrawPath(roomId, b, paper).error);
  assert.ok(send({ ...paper, bgColor: 'invalid' }).error);
  assert.ok(send(paper).ok);
  assert.deepEqual(messages.at(-1), { type: 'DRAW_BROADCAST', data: paper, omit: a });
  assert.equal(sync().bgColor, paper.bgColor);
  assert.equal(sync().strokes.length, 0);
  assert.ok(send(sample).ok);
  send({ tool: 'clear' });
  send({ ...paper, bgColor: '#f5efe6' });
  assert.equal(sync().strokes.length, 0);
  send({ tool: 'undo' });
  assert.deepEqual(sync().strokes, [{ ...sample, bgColor: '#f5efe6' }]);
  store.finishRoundByDrawer(roomId, a);
  const recap = sync().roundEnd;
  assert.equal(recap.strokes[0].bgColor, '#f5efe6');
  assert.deepEqual(db.getPaintingById(recap.paintId, a).strokes, recap.strokes);
});

test('relay: white ink on yellow survives author refresh and is passed to the correct guesser', t => {
  const { store, room, roomId, a, b } = start(t, 'relay');
  const task = uid => store.buildRelayStatePayload(room, uid).myTask;
  assert.ok(store.handleRelayDraw(roomId, a, [sample]).ok);
  assert.deepEqual(task(a).submittedStrokes, [sample]);
  assert.deepEqual(task(b).submittedStrokes, []);
  assert.ok(store.handleRelayDraw(roomId, b, [{ ...sample, bgColor: 'bad' }]).ok);
  assert.deepEqual(task(b).prevStrokes, [sample]);
  assert.equal(task(a).prevStrokes[0].bgColor, '#ffffff');
});

test('rejoining during clear keeps hidden undo history private until the drawer restores it', t => {
  const { store, room, roomId, messages, a, b } = start(t, 'classic');
  store.selectWord(roomId, a, 0);
  const send = data => store.handleDrawPath(roomId, a, data);
  send(sample);
  send({ tool: 'clear' });
  send({ ...sample, strokeId: 'extra' });
  send({ tool: 'undo' });
  const viewer = store.buildStateSyncPayload(room, b);
  assert.deepEqual(viewer.strokes, []);
  assert.equal(viewer.drawHistory, undefined);
  const author = store.buildStateSyncPayload(room, a);
  const stack = createStrokeStack();
  stack.replaceAll(author.strokes, author.drawHistory);
  assert.equal(stack.canUndo(), true);
  assert.equal(stack.canRedo(), true);
  stack.undo();
  send({ tool: 'undo' });
  assert.equal(stack.getVisibleStrokes()[0].strokeId, 'paper');
  assert.equal(messages.at(-1).data.strokes[0].strokeId, 'paper');
  stack.redo();
  stack.redo();
  assert.deepEqual(stack.getVisibleStrokes().map(s => s.strokeId), ['extra']);
});

test('relay preserves the tail of a long stroke and refuses oversized submissions without sealing them', t => {
  const { store, room, roomId, a, b } = start(t, 'relay');
  const points = count => Array.from({ length: count }, (_, i) => ({ x: i / count, y: 0.25 }));
  const draw = paths => store.handleRelayDraw(roomId, a, [{ ...sample, paths }]);
  assert.ok(draw(points(1550)).ok);
  assert.ok(store.handleRelayDraw(roomId, b, Array(301).fill(sample)).error);
  assert.ok(store.handleRelayDraw(roomId, b, [{ ...sample, paths: points(6001) }]).error);
  assert.ok(store.handleRelayDraw(roomId, b, [sample]).ok);
  const saved = store.buildRelayStatePayload(room, b).myTask.prevStrokes[0];
  assert.equal(saved.paths.length, 1550);
  assert.equal(saved.paths.at(-1).x, 0.9994);
});
