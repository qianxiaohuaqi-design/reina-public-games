import fs from 'node:fs';
import path from 'node:path';
import { authenticateRequest, issueGuestRefreshToken, signToken, verifyGuestRefreshToken } from './auth.js';

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end(body);
}

function ok(res, data = null, msg = '操作成功') {
  sendJson(res, 200, { code: 200, msg, data });
}

function fail(res, httpCode, bizCode, msg) {
  sendJson(res, httpCode, { code: bizCode, msg, data: null });
}

function readBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      const ct = req.headers['content-type'] || '';
      if (ct.includes('application/x-www-form-urlencoded')) {
        const params = new URLSearchParams(raw);
        return resolve(Object.fromEntries(params.entries()));
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve({ raw });
      }
    });
    req.on('error', reject);
  });
}

function serveStaticFile(res, staticDir, pathname, method = 'GET') {
  if (!staticDir || !fs.existsSync(staticDir)) return false;
  let decoded = '/';
  try {
    decoded = decodeURIComponent(String(pathname || '/').split('?')[0]);
  } catch {
    return false;
  }
  const cleanDecoded = decoded.replace(/^\/draw(?=\/|$)/, '') || '/';
  const safeRel = path.normalize(cleanDecoded).replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '');
  let target = path.join(staticDir, safeRel || 'index.html');

  if (!target.startsWith(path.resolve(staticDir))) return false;
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
    target = path.join(target, 'index.html');
  }
  if (!fs.existsSync(target)) {
    // 若请求的是明确带扩展名的静态资源（如缺失图片/脚本），返回 404 而非错误回退 HTML
    if (path.extname(safeRel)) return false;
    const fallback = path.join(staticDir, 'index.html');
    if (!fs.existsSync(fallback)) return false;
    target = fallback;
  }

  const ext = path.extname(target).toLowerCase();
  const mime = MIME_MAP[ext] || 'application/octet-stream';
  const cacheHeader = ext === '.html' ? 'no-cache' : 'public, max-age=86400';

  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': cacheHeader
  });
  if (method === 'HEAD') {
    res.end();
    return true;
  }
  const stream = fs.createReadStream(target);
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
  return true;
}

export function createRequestHandler(db, roomStore, { staticDir, hubAuthUrl } = {}) {
  return async function handleRequest(req, res) {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization'
      });
      res.end();
      return;
    }

    let urlObj;
    try {
      urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    } catch {
      return fail(res, 400, 400, '无效的请求地址');
    }
    // 兼容可选前缀 /api
    const rawPath = urlObj.pathname;
    // Vite 的发布基址为 /draw/。兼容本机直连和已由反代去掉前缀的请求，
    // 保留原有 /draw/words 等业务路径的鉴权与含义。
    const mounted = /^\/draw(?:$|\/(?:$|(?:assets|static|api|auth|room|draw|ranking|game-user|game|report|oauth|health)(?:\/|$)|index\.html$))/;
    const routePath = mounted.test(rawPath) ? (rawPath.slice(5) || '/') : rawPath;
    const pathname = routePath.startsWith('/api/') ? routePath.slice(4) : routePath;
    const method = req.method.toUpperCase();

    try {
      // 0. Health check
      if (method === 'GET' && pathname === '/health') {
        return sendJson(res, 200, { status: 'ok', service: 'draw-guess-server', timestamp: Date.now() });
      }

      if (method === 'GET' && pathname === '/room/preview') {
        const publicRooms = roomStore.listPublicRooms('draw');
        return ok(res, {
          count: publicRooms.length,
          rooms: publicRooms.slice(0, 2).map(({ roomCode, gameMode }) => ({ roomCode, gameMode }))
        });
      }

      if (method === 'POST' && pathname === '/auth/hub') {
        const authorization = req.headers.authorization || '';
        if (!/^Bearer [a-zA-Z0-9_.-]+$/.test(authorization)) {
          return fail(res, 401, 401, '请先登录游戏大厅');
        }

        const requestedProfile = await readBody(req);
        let info;
        try {
          const verified = await fetch(hubAuthUrl, {
            headers: { Authorization: authorization },
            redirect: 'error',
            signal: AbortSignal.timeout(3500)
          });
          if (verified.status === 401 || verified.status === 403) {
            return fail(res, 401, 401, '大厅登录已失效，请重新登录');
          }
          if (!verified.ok) throw new Error('Hall identity service unavailable');
          info = await verified.json();
        } catch {
          return fail(res, 503, 503, '暂时无法验证大厅账号，请稍后重试');
        }

        const username = typeof info?.username === 'string' ? info.username.toLowerCase() : '';
        if (!info?.ok || !['owner', 'player'].includes(info.role) || !/^[a-z0-9_-]{1,32}$/.test(username)) {
          return fail(res, 401, 401, '请使用大厅个人账号登录');
        }
        const user = db.upsertGuestUser({
          uid: 'hub_' + username,
          userName: requestedProfile?.userName || info.nickname || username
        });
        const expiresIn = 3600;
        const role = info.role === 'owner' ? 'hub_owner' : 'hub';
        const accessToken = signToken({ uid: user.uid, userName: user.userName, role }, expiresIn);
        return ok(res, { accessToken, expiresIn, user });
      }

      // 1. Auth: 零门槛游客/自定义昵称一键鉴权 (POST /auth/guest) & 兼容 /oauth/token
      if (method === 'POST' && (pathname === '/auth/guest' || pathname === '/oauth/token')) {
        const body = (await readBody(req)) || {};
        const claims = body.refreshToken ? verifyGuestRefreshToken(body.refreshToken) : null;
        if (body.refreshToken && (!claims?.uid || !db.getUserById(claims.uid))) {
          return fail(res, 401, 401, '游客续登凭据已失效');
        }
        const user = db.upsertGuestUser({
          uid: claims?.uid,
          userName: body.userName,
          avatarUrl: body.avatarUrl
        });
        const refreshToken = body.refreshToken || issueGuestRefreshToken(user.uid);
        const expiresIn = 86400 * 7;
        const accessToken = signToken({ uid: user.uid, userName: user.userName }, expiresIn);

        if (pathname === '/oauth/token') {
          return sendJson(res, 200, {
            access_token: accessToken,
            token_type: 'bearer',
            refresh_token: refreshToken,
            expires_in: expiresIn,
            user
          });
        }
        return ok(res, { accessToken, refreshToken, expiresIn, user });
      }

      // H5 采用 hash 路由。只为入口和静态资源目录提供文件，未知接口不回退到首页。
      const isApiRoute = /^\/(?:room|draw\/(?:words|paintings|favorites)|ranking|game-user|game|report|auth|oauth)(?:\/|$)/.test(pathname);
      if (!isApiRoute) {
        const isAsset = /^\/(?:$|index\.html$|favicon\.ico$|assets\/|static\/)/.test(pathname);
        if (isAsset && (method === 'GET' || method === 'HEAD') && serveStaticFile(res, staticDir, rawPath, method)) return;
        return fail(res, 404, 404, 'Not Found');
      }

      // 2. 以下所有业务接口均要求有效 Bearer JWT
      const auth = authenticateRequest(req);
      if (!auth || !auth.uid) {
        return fail(res, 401, 401, '未授权或登录令牌已失效');
      }
      const currentUser = db.getUserById(auth.uid) || db.upsertGuestUser({ uid: auth.uid, userName: auth.userName });

      // ================= /game-user =================
      if (method === 'GET' && pathname === '/game-user/info') {
        return ok(res, currentUser);
      }

      if ((method === 'PUT' || method === 'POST') && pathname === '/game-user/profile') {
        const body = await readBody(req);
        const updated = db.updateUserProfile(currentUser.uid, {
          userName: body.userName,
          avatarUrl: body.avatarUrl
        });
        return ok(res, updated);
      }

      // ================= /room =================
      if (method === 'POST' && pathname === '/room/create') {
        const body = await readBody(req);
        const room = roomStore.createRoom(currentUser, body);
        return ok(res, room);
      }

      if (method === 'POST' && pathname === '/room/join') {
        const body = await readBody(req);
        const code = body.roomCode || urlObj.searchParams.get('roomCode');
        const result = roomStore.joinRoomByCode(currentUser, code);
        if (result.error) return fail(res, result.status || 404, result.status || 404, result.error);
        return ok(res, result.room);
      }

      const leaveMatch = pathname.match(/^\/room\/leave\/([^/]+)$/);
      if (method === 'POST' && leaveMatch) {
        roomStore.leaveRoom(currentUser.uid, decodeURIComponent(leaveMatch[1]));
        return ok(res, null);
      }

      if (method === 'POST' && pathname === '/room/start') {
        const body = await readBody(req);
        const roomId = urlObj.searchParams.get('roomId') || body.roomId;
        const result = roomStore.startGameForHost(roomId, currentUser.uid);
        if (result.error) {
          const status = result.status || 400;
          return fail(res, status, status, result.error);
        }
        return ok(res, result.room);
      }

      if (method === 'GET' && pathname === '/room/my') {
        return ok(res, roomStore.getMyRoom(currentUser.uid));
      }

      const roomInfoMatch = pathname.match(/^\/room\/info\/([^/]+)$/);
      if (method === 'GET' && roomInfoMatch) {
        const info = roomStore.getRoomInfo(decodeURIComponent(roomInfoMatch[1]), currentUser.uid);
        if (!info) return fail(res, 404, 404, '房间不存在或已关闭');
        return ok(res, info);
      }

      if ((method === 'GET' && pathname === '/room/public') || (method === 'POST' && pathname === '/room/public-list')) {
        const gameCode = urlObj.searchParams.get('gameCode') || 'draw';
        return ok(res, roomStore.listPublicRooms(gameCode));
      }

      // ================= /draw =================
      if (method === 'GET' && pathname === '/draw/words/random') {
        const count = Number(urlObj.searchParams.get('count')) || 4;
        const category = urlObj.searchParams.get('category') || '';
        const mode = urlObj.searchParams.get('mode') || 'classic';
        const rows = mode === 'relay' && !category
          ? db.getRandomRelayPrompts(count)
          : db.getRandomWords(count, category, { mode });
        return ok(res, rows.map(r => r.word));
      }

      if (method === 'GET' && pathname === '/draw/words/taxonomy') {
        return ok(res, db.getWordTaxonomy());
      }

      if (method === 'GET' && pathname === '/draw/words/categories') {
        return ok(res, db.getWordCategories());
      }

      if (method === 'GET' && pathname === '/draw/favorites') {
        const page = Number(urlObj.searchParams.get('page')) || 1;
        const size = Number(urlObj.searchParams.get('size')) || 30;
        return ok(res, db.listFavorites(currentUser.uid, { page, size }));
      }

      if (method === 'GET' && pathname === '/draw/paintings/my') {
        const page = Number(urlObj.searchParams.get('page')) || 1;
        const size = Number(urlObj.searchParams.get('size')) || 30;
        return ok(res, db.listPaintingsForUser(currentUser.uid, { page, size }));
      }

      if (method === 'POST' && pathname === '/draw/paintings') {
        const body = await readBody(req);
        const roomId = typeof body.roomId === 'string' ? body.roomId : '';
        const room = roomId ? roomStore.getRawRoom(roomId) : null;
        const participants = room?.players.has(currentUser.uid)
          ? [...room.players.keys()]
          : [];
        const saved = db.savePainting({
          roomId: room?.roomId || roomId,
          painterUid: currentUser.uid,
          painterName: currentUser.userName,
          wordName: body.wordName || body.word || '自由创作',
          strokes: body.strokes || [],
          ownerUid: participants.length ? `,${participants.join(',')},` : ''
        });
        return ok(res, saved);
      }

      const favoriteMatch = pathname.match(/^\/draw\/paintings\/([^/]+)\/favorite$/);
      if (favoriteMatch && (method === 'POST' || method === 'DELETE')) {
        const paintId = decodeURIComponent(favoriteMatch[1]);
        const result = db.setPaintingFavorite(paintId, currentUser.uid, method === 'POST');
        if (!result) return fail(res, 404, 404, '画作不存在');
        return ok(res, result);
      }

      const paintLikeMatch = pathname.match(/^\/draw\/paintings\/([^/]+)\/like$/);
      if (method === 'POST' && paintLikeMatch) {
        const liked = db.likePainting(decodeURIComponent(paintLikeMatch[1]), currentUser.uid);
        if (!liked) return fail(res, 404, 404, '画作不存在');
        return ok(res, liked);
      }

      const paintIdMatch = pathname.match(/^\/draw\/paintings\/([^/]+)$/);
      if (paintIdMatch) {
        const paintId = decodeURIComponent(paintIdMatch[1]);
        if (method === 'GET') {
          const item = db.getPaintingById(paintId, currentUser.uid);
          if (!item) return fail(res, 404, 404, '画作不存在');
          return ok(res, item);
        }
        if (method === 'DELETE') {
          const resDel = db.deletePainting(paintId, currentUser.uid);
          if (!resDel.deleted) {
            const status = resDel.reason === 'FORBIDDEN' ? 403 : 404;
            return fail(res, status, status, '无权删除或画作不存在');
          }
          return ok(res, { paintId, deleted: true });
        }
      }

      // ================= /ranking =================
      if (method === 'GET' && pathname === '/ranking/top') {
        const type = urlObj.searchParams.get('type') || 'score';
        const limit = Number(urlObj.searchParams.get('limit')) || 20;
        return ok(res, db.getTopRanking(type, limit));
      }

      if (method === 'GET' && pathname === '/ranking/my') {
        const type = urlObj.searchParams.get('type') || 'score';
        return ok(res, db.getMyRanking(currentUser.uid, type));
      }

      // ================= /report =================
      if (method === 'POST' && pathname === '/report/paint') {
        const body = await readBody(req);
        const paintId = urlObj.searchParams.get('paintId') || body.paintId || '';
        const painterUid = urlObj.searchParams.get('painterUid') || body.painterUid || '';
        const roomId = body.roomId || '';
        if (typeof painterUid !== 'string' || !painterUid || painterUid === currentUser.uid ||
            typeof roomId !== 'string' || typeof paintId !== 'string' || (!paintId && !roomId)) {
          return fail(res, 400, 400, '请选择本房间的其他玩家或有效画作');
        }
        // 未存档的对局可以举报同房玩家，但不能凭空指定房间或目标。
        if (roomId) {
          const room = roomStore.getRawRoom(roomId);
          if (!room || room.roomId !== roomId || !room.players.has(currentUser.uid)) {
            return fail(res, 403, 403, '你已不在该房间');
          }
          if (!room.players.has(painterUid)) {
            return fail(res, 400, 400, '该玩家已离房，请重新选择');
          }
        }
        const painting = paintId ? db.getPaintingById(paintId, currentUser.uid) : null;
        if (paintId && (!painting || painting.painterUid !== painterUid || (roomId && painting.roomId !== roomId))) {
          return fail(res, 400, 400, '画作不可用或与被举报玩家不符');
        }
        const created = db.createReport({
          roomId: roomId || painting?.roomId || '',
          paintId,
          painterUid,
          reporterUid: currentUser.uid,
          reasonType: urlObj.searchParams.get('reasonType') || body.reasonType || 1,
          reasonText: urlObj.searchParams.get('reasonText') || body.reasonText || ''
        });
        return ok(res, created);
      }

      if (method === 'GET' && pathname === '/report/list') {
        if (auth.role !== 'hub_owner') return fail(res, 403, 403, '当前账号没有查看举报的权限');
        const status = Number(urlObj.searchParams.get('status')) || 0;
        return ok(res, db.listReports(status, 20));
      }

      // ================= /game (兼容接口) =================
      if (method === 'GET' && pathname === '/game/list') {
        return ok(res, [{ id: 'draw', gameName: '你画我猜', gameType: '2', status: 1 }]);
      }

      return fail(res, 404, 404, `接口不存在: ${method} ${pathname}`);
    } catch (err) {
      if (res.destroyed || res.writableEnded) return;
      if (err && err.message === 'PAYLOAD_TOO_LARGE') {
        return fail(res, 413, 413, '请求体超过限制');
      }
      console.error('[Server Error]', err);
      return fail(res, 500, 500, '服务端内部异常');
    }
  };
}
