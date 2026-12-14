import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { initDb } from '../src/db.js';
import { createRoomStore } from '../src/roomStore.js';
import { createRequestHandler } from '../src/routes.js';
import { SEED_WORDS } from '../src/wordBank.js';

function startTestServer(options = {}) {
  const db = initDb(':memory:');
  const roomStore = createRoomStore(db, {
    ...options
  });
  const server = http.createServer(createRequestHandler(db, roomStore));
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({
        db,
        roomStore,
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise(r => {
          roomStore.disposeAll();
          db.close();
          if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
          server.close(r);
        })
      });
    });
  });
}

test('Curated 2750-word bank keeps classic draws and relay prompts isolated', () => {
  assert.equal(SEED_WORDS.length, 2750);
  assert.equal(new Set(SEED_WORDS.map(w => w[0])).size, 2750);

  const db = initDb(':memory:');
  try {
    const classicWords = db.getRandomWords(20, '随机', { mode: 'classic' });
    assert.equal(classicWords.length, 20);
    assert.ok(classicWords.every(w => w.category !== '趣味绘画接龙'));

    const relayPrompts = db.getRandomRelayPrompts(8);
    assert.equal(relayPrompts.length, 8);
    assert.ok(relayPrompts.every(w => w.category === '趣味绘画接龙'));
  } finally {
    db.close();
  }
});

test('Malformed Host header and malformed URL encoding do not crash HTTP server', async () => {
  const ctx = await startTestServer();
  try {
    const res1 = await fetch(`${ctx.baseUrl}/health`, {
      headers: { Host: '049.233.086.018' }
    });
    assert.equal(res1.status, 200);
    const res2 = await fetch(`${ctx.baseUrl}/%E0%A4%A`);
    assert.equal(res2.status, 404);
  } finally {
    await ctx.close();
  }
});
