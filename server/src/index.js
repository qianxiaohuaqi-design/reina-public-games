import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initDb } from './db.js';
import { getSigningSecret } from './auth.js';
import { createRoomStore } from './roomStore.js';
import { attachWsHub } from './wsHub.js';
import { createRequestHandler } from './routes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createAppServer(options = {}) {
  getSigningSecret();
  const dbPath = options.dbPath ?? process.env.DB_PATH ?? path.resolve(__dirname, '../data/draw_guess.db');
  const staticDir = options.staticDir ?? process.env.STATIC_DIR ?? path.resolve(__dirname, '../../draw-guess/dist/build/h5');
  const db = initDb(dbPath);
  const roomStore = createRoomStore(db, options.roomOptions || {});
  const hubAuthUrl = options.hubAuthUrl ?? (process.env.DRAW_HUB_AUTH_URL?.trim() ||
    'http://127.0.0.1:18765/api/auth/me');
  const handler = createRequestHandler(db, roomStore, { staticDir, hubAuthUrl });
  const httpServer = http.createServer(handler);
  const wsHub = attachWsHub(httpServer, db, roomStore);

  return {
    db,
    roomStore,
    httpServer,
    wsHub,
    listen(port = 8092, host = '127.0.0.1') {
      return new Promise(resolve => {
        httpServer.listen(port, host, () => {
          const addr = httpServer.address();
          resolve(addr);
        });
      });
    },
    async close() {
      roomStore.disposeAll();
      await wsHub.close();
      if (typeof httpServer.closeAllConnections === 'function') httpServer.closeAllConnections();
      await new Promise(resolve => httpServer.close(() => resolve()));
      db.close();
    }
  };
}

// 仅直接运行时启动监听
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const port = Number(process.env.PORT) || 8092;
  const host = process.env.HOST || '127.0.0.1';
  const app = createAppServer();
  app.listen(port, host).then((addr) => {
    console.log(`🎨 Draw & Guess Fullstack Server listening on http://${host}:${addr.port}`);
  });

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
