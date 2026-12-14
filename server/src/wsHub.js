import { WebSocketServer } from 'ws';
import { verifyToken } from './auth.js';

const MAX_FRAME_BYTES = 256 * 1024; // 256 KiB per protocol spec 10.1
const ROOM_PROTOCOL = 'draw-room-v2';
const AUTH_PROTOCOL_PREFIX = 'draw-auth.';

class TokenBucket {
  constructor(ratePerSec, capacity) {
    this.rate = ratePerSec;
    this.capacity = capacity;
    this.tokens = capacity;
    this.lastTs = Date.now();
  }

  take() {
    const now = Date.now();
    const elapsed = (now - this.lastTs) / 1000;
    this.lastTs = now;
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.rate);
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return true;
    }
    return false;
  }
}

export function attachWsHub(httpServer, db, roomStore) {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_FRAME_BYTES + 65536,
    handleProtocols: protocols => protocols.has(ROOM_PROTOCOL) ? ROOM_PROTOCOL : false
  });

  // roomId -> Map<uid, Set<WebSocket>>
  const roomSockets = new Map();
  const socketExpiry = new WeakMap();

  function safeSend(ws, obj) {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify(obj));
    }
  }

  function canUseRoomSocket(ws, roomId, uid) {
    if (ws.readyState !== 1) return false;
    if (Date.now() >= socketExpiry.get(ws)) {
      ws.close(4001, 'Token expired');
      return false;
    }
    if (!roomStore.getRawRoom(roomId)?.players.has(uid)) {
      ws.close(4003, 'Room membership ended');
      return false;
    }
    return true;
  }

  function toRoom(roomId, msgObj, excludeUid = null) {
    const userMap = roomSockets.get(roomId);
    if (!userMap) return;
    const text = JSON.stringify(msgObj);
    for (const [uid, set] of userMap.entries()) {
      if (excludeUid && uid === excludeUid) continue;
      for (const ws of set) {
        if (canUseRoomSocket(ws, roomId, uid)) ws.send(text);
      }
    }
  }

  function toUser(roomId, uid, msgObj) {
    const userMap = roomSockets.get(roomId);
    if (!userMap) return;
    const set = userMap.get(uid);
    if (!set) return;
    const text = JSON.stringify(msgObj);
    for (const ws of set) {
      if (canUseRoomSocket(ws, roomId, uid)) ws.send(text);
    }
  }

  function isUserOnline(roomId, uid) {
    const userMap = roomSockets.get(roomId);
    const set = userMap && userMap.get(uid);
    return Boolean(set && set.size > 0);
  }

  roomStore.setBroadcaster({ toRoom, toUser, isUserOnline });

  httpServer.on('upgrade', (req, socket, head) => {
    let urlObj;
    try {
      urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    } catch {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }
    const cleanPath = urlObj.pathname.replace(/^\/draw/, '');
    const match = cleanPath.match(/^\/ws\/([^/]+)\/([^/]+)$/);
    if (!match) {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }

    const [, gameCode, roomId] = match;
    const protocols = String(req.headers['sec-websocket-protocol'] || '').split(',').map(value => value.trim());
    const offeredAuth = protocols.filter(value => value.startsWith(AUTH_PROTOCOL_PREFIX));
    const headerToken = protocols.includes(ROOM_PROTOCOL) && offeredAuth.length === 1
      ? offeredAuth[0].slice(AUTH_PROTOCOL_PREFIX.length) : '';
    const localToken = process.env.NODE_ENV === 'production' ? '' : urlObj.searchParams.get('token');
    const token = headerToken || localToken || '';

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, { gameCode, roomId, token });
    });
  });

  wss.on('connection', (ws, _req, ctx) => {
    const { roomId, token } = ctx;
    const payload = verifyToken(token);
    if (!payload || !payload.uid) {
      safeSend(ws, { type: 'ERROR', data: '令牌无效或已过期，请重新登录' });
      ws.close(4001, 'Unauthorized');
      return;
    }

    const user = db.getUserById(payload.uid) || db.upsertGuestUser({ uid: payload.uid, userName: payload.userName });
    const joined = roomStore.joinRoomById(user, roomId);
    if (joined.error) {
      safeSend(ws, { type: 'ERROR', data: joined.error });
      if (joined.status === 403) ws.close(4003, 'Room code required');
      else ws.close(4004, 'Room Not Found');
      return;
    }

    const uid = user.uid;
    if (!roomSockets.has(roomId)) roomSockets.set(roomId, new Map());
    const userMap = roomSockets.get(roomId);
    if (!userMap.has(uid)) userMap.set(uid, new Set());
    userMap.get(uid).add(ws);
    const expiresAt = payload.exp * 1000;
    socketExpiry.set(ws, expiresAt);
    const expiryTimer = setTimeout(() => ws.close(4001, 'Token expired'), Math.max(expiresAt - Date.now(), 0));
    expiryTimer.unref();

    // 每连接独立令牌桶（对齐接口文档第 10.3 节限流参数）
    const limiters = {
      draw: new TokenBucket(25, 35),
      drawCmd: new TokenBucket(10, 15),
      guess: new TokenBucket(5, 8),
      emoji: new TokenBucket(3, 5)
    };
    let lastRateErrTs = 0;

    function sendBizError(message) {
      safeSend(ws, { type: 'ERROR', data: message });
    }

    function sendRateError(message) {
      const now = Date.now();
      if (now - lastRateErrTs < 500) return;
      lastRateErrTs = now;
      safeSend(ws, { type: 'ERROR', data: message });
    }

    // 1. 广播最新成员列表
    toRoom(roomId, { type: 'PLAYER_JOIN', data: joined.room });

    // 2. 如果房间正在进行游戏，定向下发状态快照恢复对局与历史笔触
    function syncGame(explicit = false) {
      const room = roomStore.getRawRoom(roomId);
      if (!room) return;
      if (room.gameMode === 'relay' && room.relay) {
        const data = roomStore.buildRelayStatePayload(room, uid);
        if (data) safeSend(ws, { type: 'RELAY_STATE', data });
      } else if (room.game && (explicit || room.status === 'PLAYING')) {
        const data = roomStore.buildStateSyncPayload(room, uid);
        if (data) safeSend(ws, { type: 'DRAW_STATE_SYNC', data });
      }
    }
    syncGame();
    const completedRoom = roomStore.getRawRoom(roomId);
    // 断线期间错过了最终结算。只给原参赛者补发积分，不向候场玩家下发上一局画布。
    if (completedRoom?.status === 'WAITING' && completedRoom.game?.stage === 'GAME_END' &&
        Object.hasOwn(completedRoom.game.finalScores || {}, uid)) {
      safeSend(ws, { type: 'GAME_END', data: completedRoom.game.finalScores });
    }

    ws.on('message', (rawBuf) => {
      if (!canUseRoomSocket(ws, roomId, uid)) return;
      // Review Focus #4: 单条文本消息上限 256 KiB
      const byteLen = Buffer.isBuffer(rawBuf) ? rawBuf.length : Buffer.byteLength(String(rawBuf));
      if (byteLen > MAX_FRAME_BYTES) {
        sendBizError('单条消息超过 256 KiB 上限');
        return;
      }

      let msg;
      try {
        msg = JSON.parse(rawBuf.toString('utf8'));
      } catch {
        sendBizError('消息格式必须为合法 JSON');
        return;
      }

      if (!msg || typeof msg.type !== 'string') {
        sendBizError('缺少消息类型 type');
        return;
      }

      // QoS / ACK 确认（协议第 10.2 节）
      if ((msg.ack === true || Number(msg.qos) > 0) && msg.msgId) {
        safeSend(ws, {
          type: 'ACK',
          data: { msgId: String(msg.msgId), code: 0 },
          qos: 0,
          ack: false
        });
      }

      switch (msg.type) {
        case 'HEARTBEAT':
          safeSend(ws, { type: 'HEARTBEAT', data: 'pong' });
          break;

        case 'ACK':
          break;

        case 'PLAYER_READY': {
          const res = roomStore.toggleReady(roomId, uid);
          if (res.error) sendBizError(res.error);
          break;
        }

        case 'START_GAME': {
          const res = roomStore.startGameForHost(roomId, uid);
          if (res.error) sendBizError(res.error);
          break;
        }

        case 'CHAT': {
          const text = String(typeof msg.data === 'string' ? msg.data : msg.data?.message || '').trim().slice(0, 120);
          if (!text) break;
          const res = roomStore.handleChat(roomId, uid, text);
          if (res && res.error) sendBizError(res.error);
          break;
        }

        case 'CHANGE_ROOM_MODE': {
          const mode = msg.data?.gameMode || msg.data?.mode || msg.data;
          const res = roomStore.changeRoomMode(roomId, uid, mode);
          if (res && res.error) sendBizError(res.error);
          break;
        }

        case 'RELAY_SYNC_REQUEST': {
          syncGame(true);
          break;
        }

        case 'RELAY_SUBMIT_PROMPT': {
          const text = typeof msg.data === 'string' ? msg.data : (msg.data?.text ?? msg.data?.prompt ?? '');
          const res = roomStore.handleRelayPrompt(roomId, uid, text);
          if (res && res.error) sendBizError(res.error);
          break;
        }

        case 'RELAY_REFRESH_WORD': {
          const res = roomStore.handleRelayRefreshWord(roomId, uid);
          if (res && res.error) sendBizError(res.error);
          break;
        }

        case 'RELAY_SUBMIT_DRAW': {
          const strokes = Array.isArray(msg.data) ? msg.data : (msg.data?.strokes || []);
          const res = roomStore.handleRelayDraw(roomId, uid, strokes);
          if (res && res.error) sendBizError(res.error);
          break;
        }

        case 'RELAY_SUBMIT_GUESS': {
          const text = typeof msg.data === 'string' ? msg.data : (msg.data?.text ?? msg.data?.word ?? '');
          const res = roomStore.handleRelayGuess(roomId, uid, text);
          if (res && res.error) sendBizError(res.error);
          break;
        }

        case 'RELAY_REVEAL_NAV': {
          const res = roomStore.handleRelayRevealNav(roomId, uid, msg.data || {});
          if (res && res.error) sendBizError(res.error);
          break;
        }

        case 'RELAY_LIKE_PAGE': {
          const res = roomStore.handleRelayLikePage(roomId, uid, msg.data || {});
          if (res && res.error) sendBizError(res.error);
          break;
        }

        case 'RELAY_REACT_PAGE': {
          const res = roomStore.handleRelayReactPage(roomId, uid, msg.data || {});
          if (res && res.error) sendBizError(res.error);
          break;
        }

        case 'RELAY_VOTE_BOOK': {
          const res = roomStore.handleRelayVoteBook(roomId, uid, msg.data || {});
          if (res && res.error) sendBizError(res.error);
          break;
        }

        case 'RELAY_SAVE_PAGE': {
          const res = roomStore.handleRelaySavePage(roomId, uid, msg.data || {});
          if (res && res.error) sendBizError(res.error);
          else safeSend(ws, { type: 'RELAY_PAGE_SAVED', data: { ...(msg.data || {}), paintId: res.paintId } });
          break;
        }

        case 'DRAW_REFRESH_WORDS': {
          const res = roomStore.refreshWords(roomId, uid);
          if (res.error) sendBizError(res.error);
          break;
        }

        case 'DRAW_SELECT_WORD': {
          const res = roomStore.selectWord(roomId, uid, msg.data?.wordIndex);
          if (res.error) sendBizError(res.error);
          break;
        }

        case 'DRAW_PATH': {
          const isCmd = msg.data && (['undo', 'redo', 'clear', 'background'].includes(msg.data.tool) || msg.data.isEnd === true);
          const bucket = isCmd ? limiters.drawCmd : limiters.draw;
          if (!bucket.take()) {
            sendRateError('绘制操作过于频繁，请稍候');
            break;
          }
          const res = roomStore.handleDrawPath(roomId, uid, msg.data);
          if (res.error) sendBizError(res.error);
          break;
        }

        case 'DRAW_GUESS': {
          if (!limiters.guess.take()) {
            sendRateError('猜词过于频繁，请稍候再试');
            break;
          }
          const res = roomStore.handleGuess(roomId, uid, msg.data);
          if (res.error) sendBizError(res.error);
          break;
        }

        case 'DRAW_LIKE': {
          const res = roomStore.handleLike(roomId, uid);
          if (res.error) sendBizError(res.error);
          break;
        }

        case 'DRAW_FINISH_ROUND': {
          const res = roomStore.finishRoundByDrawer(roomId, uid);
          if (res.error) sendBizError(res.error);
          break;
        }

        case 'DRAW_EMOJI': {
          if (!limiters.emoji.take()) {
            sendRateError('表情发送过于频繁');
            break;
          }
          toRoom(roomId, {
            type: 'DRAW_EMOJI_BROADCAST',
            data: {
              uid,
              userName: user.userName,
              emojiId: String(msg.data?.emojiId || 'flower').slice(0, 24),
              emojiUrl: ''
            }
          });
          break;
        }

        case 'KICK_PLAYER': {
          const room = roomStore.getRawRoom(roomId);
          if (!room || room.creatorId !== uid) {
            sendBizError('仅房主可以踢出成员');
            break;
          }
          const targetUid = msg.data?.targetUid;
          if (!targetUid || targetUid === uid) break;
          toUser(roomId, targetUid, { type: 'ERROR', data: '你已被房主移出房间' });
          const targetSockets = roomSockets.get(roomId)?.get(targetUid);
          if (targetSockets) {
            for (const s of targetSockets) s.close(4003, 'Kicked');
          }
          roomStore.leaveRoom(targetUid, roomId);
          break;
        }

        default:
          sendBizError(`未知消息类型: ${msg.type}`);
      }
    });

    ws.on('close', () => {
      clearTimeout(expiryTimer);
      const uMap = roomSockets.get(roomId);
      if (uMap) {
        const set = uMap.get(uid);
        if (set) {
          set.delete(ws);
          if (set.size === 0) {
            uMap.delete(uid);
            // 仅标记离线，保留短暂重连窗口（对局中可刷新页面靠 DRAW_STATE_SYNC 无缝恢复）
            roomStore.markOffline(roomId, uid);
          }
        }
        if (uMap.size === 0) roomSockets.delete(roomId);
      }
    });
  });

  return {
    wss,
    close: () => new Promise(resolve => {
      for (const client of wss.clients) {
        try { client.terminate(); } catch {}
      }
      wss.close(() => resolve());
    })
  };
}
