import crypto from 'node:crypto';
import { AVATAR_POOL } from './auth.js';
import { createRelayEngine } from './relayEngine.js';

const CLEAR_MARKER = { tool: 'clear', type: 'CLEAR_ALL' };
const VALID_TOOLS = new Set(['pen', 'lightPen', 'multiColor', 'neon', 'eraser']);
const COMMAND_TOOLS = new Set(['undo', 'redo', 'clear']);

export function createRoomStore(db, options = {}) {
  const selectTimeoutSec = options.selectTimeoutSec ?? 15;
  const showDurationSec = options.showDurationSec ?? 5;
  const defaultRoundTime = options.defaultRoundTime ?? 60;
  const idleRoomTtlMs = options.idleRoomTtlMs ?? 120000;

  const rooms = new Map(); // roomId -> room
  const codeIndex = new Map(); // roomCode -> roomId
  const userRoom = new Map(); // uid -> roomId

  const cleanupTimer = setInterval(() => {
    pruneIdleRooms();
  }, 30000);
  if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

  const relayEngine = createRelayEngine(db, { ...options, ensureHost });

  let broadcaster = {
    toRoom: () => {},
    toUser: () => {},
    isUserOnline: () => false
  };

  function setBroadcaster(b) {
    broadcaster = b;
    relayEngine.setBroadcaster(b);
  }

  function generateRoomCode() {
    for (let i = 0; i < 20; i++) {
      const code = String(Math.floor(100000 + Math.random() * 900000));
      if (!codeIndex.has(code)) return code;
    }
    return String(Date.now()).slice(-6);
  }

  function serializeRoom(room) {
    const players = Array.from(room.players.values()).map((p, idx) => ({
      uid: p.uid,
      seq: idx + 1,
      userName: p.userName,
      avatarUrl: p.avatarUrl || AVATAR_POOL[idx % AVATAR_POOL.length],
      ready: Boolean(p.ready),
      score: p.score || 0,
      status: p.status || 'ONLINE',
    }));

    return {
      roomId: room.roomId,
      roomCode: room.roomCode,
      roomName: room.roomName,
      gameCode: room.gameCode,
      gameMode: room.gameMode === 'relay' ? 'relay' : 'classic',
      gameName: room.gameMode === 'relay' ? '绘画接龙' : '你画我猜',
      creatorId: room.creatorId,
      relayLeaderId: relayEngine.revealLeaderId(room),
      maxPlayers: room.maxPlayers,
      currentPlayers: players.length,
      playerCount: players.length,
      roundCount: room.roundCount,
      roundTime: room.roundTime,
      difficulty: room.difficulty,
      wordCategories: Array.isArray(room.wordCategories) ? room.wordCategories : [],
      isPublic: room.isPublic,
      status: room.status,
      players,
      createTime: room.createTime
    };
  }

  function clearRoomTimers(room) {
    relayEngine.clearRelayTimers(room);
    if (!room.game) return;
    if (room.game.tickTimer) {
      clearInterval(room.game.tickTimer);
      room.game.tickTimer = null;
    }
  }

  function getVisibleStrokes(game) {
    if (!game || !Array.isArray(game.strokeHistory)) return [];
    let lastClear = -1;
    for (let i = game.strokeHistory.length - 1; i >= 0; i--) {
      if (game.strokeHistory[i]?.tool === 'clear') {
        lastClear = i;
        break;
      }
    }
    // 换纸独立于笔迹历史，撤销、重做、清屏都不影响纸色。归档时保留最新底色。
    return game.strokeHistory.slice(lastClear + 1)
      .filter(s => s && s.tool !== 'clear')
      .map(s => ({ ...s, bgColor: game.bgColor }));
  }

  function createRoom(user, params = {}) {
    const roomId = `room_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const roomCode = (params.roomCode && /^\d{6}$/.test(String(params.roomCode)) && !codeIndex.has(String(params.roomCode)))
      ? String(params.roomCode)
      : generateRoomCode();

    // 支持 2 ~ 8 任意人数（不再卡偶数）
    const maxPlayers = Math.max(2, Math.min(8, Number(params.maxPlayers) || 6));
    const roundCount = Math.max(1, Math.min(8, Number(params.roundCount) || Math.min(4, maxPlayers)));
    const roundTime = Math.max(15, Math.min(120, Number(params.roundTime) || defaultRoundTime));
    const rawWordCats = Array.isArray(params.wordCategories)
      ? params.wordCategories
      : String(params.difficulty || '').split(/[,，|]+/);
    const cleanWordCats = [...new Set(
      rawWordCats
        .map(s => String(s || '').replace(/[^\u4e00-\u9fa5a-zA-Z0-9/]/g, '').trim())
        .filter(s => s && !['随机', '全随机', '全词库随机', '全部'].includes(s))
    )].slice(0, 30);
    const difficulty = cleanWordCats.length ? cleanWordCats.join(',') : '随机';
    const gameMode = params.gameMode === 'relay' || params.mode === 'relay' ? 'relay' : 'classic';
    const roomName = (params.roomName && String(params.roomName).trim().slice(0, 24)) || `${user.userName}的画室`;

    const room = {
      roomId,
      roomCode,
      roomName,
      gameCode: params.gameCode || 'draw',
      gameMode,
      creatorId: user.uid,
      maxPlayers,
      roundCount,
      roundTime,
      difficulty,
      wordCategories: cleanWordCats,
      isPublic: params.isPublic !== false,
      status: 'WAITING',
      createTime: new Date().toISOString(),
      lastActiveAt: Date.now(),
      players: new Map(),
      recentChats: [],
      chatSeq: 0,
      game: null,
      relay: null
    };

    room.players.set(user.uid, {
      uid: user.uid,
      userName: user.userName,
      avatarUrl: user.avatarUrl,
      ready: false,
      score: 0,
      status: 'ONLINE',
    });

    rooms.set(roomId, room);
    codeIndex.set(roomCode, roomId);
    userRoom.set(user.uid, roomId);
    db.upsertRoomMeta(room);

    return serializeRoom(room);
  }

  function resolveRoomByCodeOrId(codeOrId) {
    const key = String(codeOrId || '').trim();
    if (rooms.has(key)) return rooms.get(key);
    const id = codeIndex.get(key);
    return id ? rooms.get(id) : null;
  }

  function joinRoomByCode(user, roomCode) {
    const code = String(roomCode || '').trim();
    const roomId = codeIndex.get(code);
    if (!roomId) return { error: '未找到该房间号，请核对后重试' };
    return joinRoomById(user, roomId, { byCode: true });
  }

  function joinRoomById(user, roomId, extra = {}) {
    const room = rooms.get(roomId);
    if (!room) return { error: '房间不存在或已解散' };

    if (!room.players.has(user.uid)) {
      if (!room.isPublic && !extra.byCode) {
        return { error: '请先用房间号加入私密画室', status: 403 };
      }
      if (room.status === 'PLAYING') {
        const prefix = room.players.size >= room.maxPlayers ? '房间已满，' : '';
        return { error: prefix + '游戏已开始，请等待本局结束后再加入', status: 409 };
      }
      if (room.players.size >= room.maxPlayers) {
        return { error: `房间人数已满 (${room.maxPlayers}/${room.maxPlayers})` };
      }
      room.players.set(user.uid, {
        uid: user.uid,
        userName: user.userName,
        avatarUrl: user.avatarUrl,
        ready: false,
        score: 0,
        status: 'ONLINE',
      });
    } else {
      const existing = room.players.get(user.uid);
      existing.userName = user.userName;
      existing.avatarUrl = user.avatarUrl;
      existing.status = 'ONLINE';
    }

    room.lastActiveAt = Date.now();
    userRoom.set(user.uid, roomId);
    if (room.status === 'WAITING') ensureHost(room);
    return { room: serializeRoom(room) };
  }

  function ensureHost(room) {
    const host = room.players.get(room.creatorId);
    if (host?.status === 'ONLINE') return;
    const humans = Array.from(room.players.values());
    const next = humans.find(p => p.status === 'ONLINE') || humans[0];
    if (next && next.uid !== room.creatorId) {
      room.creatorId = next.uid;
      db.upsertRoomMeta(room);
    }
  }

  function removeOfflineSeats(room) {
    for (const [uid, player] of room.players) {
      if (player.status !== 'OFFLINE') continue;
      room.players.delete(uid);
      if (userRoom.get(uid) === room.roomId) userRoom.delete(uid);
    }
    ensureHost(room);
  }

  function markOffline(roomId, uid) {
    const room = rooms.get(roomId);
    const player = room?.players.get(uid);
    if (!player) return;
    player.status = 'OFFLINE';
    touchRoom(roomId);
    if (room.status === 'WAITING') ensureHost(room);
    broadcaster.toRoom(roomId, { type: 'PLAYER_LEAVE', data: serializeRoom(room) });
  }

  function leaveRoom(uid, roomId) {
    const targetId = roomId || userRoom.get(uid);
    const room = rooms.get(targetId);
    if (!room) return null;

    if (!room.players.delete(uid)) return serializeRoom(room);
    if (userRoom.get(uid) === targetId) userRoom.delete(uid);

    if (room.players.size === 0) {
      clearRoomTimers(room);
      codeIndex.delete(room.roomCode);
      rooms.delete(targetId);
      return null;
    }

    ensureHost(room);

    const snap = serializeRoom(room);
    broadcaster.toRoom(room.roomId, { type: 'PLAYER_LEAVE', data: snap });

    if (room.status === 'PLAYING' && room.relay) {
      relayEngine.handlePlayerLeft(room);
    } else if (room.status === 'PLAYING' && room.game) {
      const g = room.game;
      if (g.stage === 'SELECT' && room.players.size < 2) {
        endGame(room);
      } else if (g.stage === 'SELECT' && g.drawerId === uid) {
        startNextRound(room);
      } else if (g.stage === 'DRAW' && (
        g.drawerId === uid || room.players.size < 2 || allGuessersDone(room)
      )) {
        finishRound(room);
      }
    }
    return serializeRoom(room);
  }

  function getRoomInfo(roomId, viewerUid) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room || (!room.isPublic && !room.players.has(viewerUid))) return null;
    return serializeRoom(room);
  }

  function getMyRoom(uid) {
    const roomId = userRoom.get(uid);
    return roomId ? getRoomInfo(roomId, uid) : null;
  }

  function listPublicRooms(gameCode = 'draw') {
    const now = Date.now();
    const list = [];
    for (const room of rooms.values()) {
      if (room.gameCode !== gameCode || !room.isPublic || room.status === 'ENDED') continue;
      const realPlayers = Array.from(room.players.values());
      const hasOnline = realPlayers.some(p => p.status === 'ONLINE');
      const isFresh = now - (room.lastActiveAt || 0) < 30000;
      if (!hasOnline && !isFresh) continue;
      list.push(serializeRoom(room));
    }
    list.sort((a, b) => {
      return (a.status === 'WAITING' ? -1 : 1) - (b.status === 'WAITING' ? -1 : 1);
    });
    return list;
  }

  function touchRoom(roomId) {
    const room = rooms.get(roomId);
    if (room) room.lastActiveAt = Date.now();
  }

  function pruneIdleRooms(now = Date.now()) {
    let pruned = 0;
    for (const [roomId, room] of rooms.entries()) {
      const realPlayers = Array.from(room.players.values());
      const anyConnected = realPlayers.some(p => broadcaster.isUserOnline(roomId, p.uid));
      if (anyConnected) {
        room.lastActiveAt = now;
        continue;
      }
      if (now - (room.lastActiveAt || 0) >= idleRoomTtlMs) {
        clearRoomTimers(room);
        codeIndex.delete(room.roomCode);
        for (const p of realPlayers) {
          if (userRoom.get(p.uid) === roomId) userRoom.delete(p.uid);
        }
        rooms.delete(roomId);
        pruned++;
      }
    }
    return pruned;
  }

  function buildGameStatePayload(room) {
    const g = room.game;
    const players = Array.from(room.players.values()).map((p, idx) => ({
      uid: p.uid,
      seq: idx + 1,
      userName: p.userName,
      avatarUrl: p.avatarUrl,
      score: p.score || 0,
      status: p.status || 'ONLINE',
      isDrawer: p.uid === g.drawerId,
      guessStatus: g.guessedUids.has(p.uid) ? 'CORRECT' : 'NONE'
    }));

    return {
      stage: g.stage,
      round: g.round,
      totalRounds: g.totalRounds,
      drawerId: g.drawerId,
      characterNum: g.currentWord ? g.currentWord.length : 0,
      category: g.currentCategory || room.difficulty || '普通',
      hint: g.currentHint || '',
      paintId: g.paintId || '',
      drawTime: room.roundTime,
      timeLeft: g.timeLeft,
      players
    };
  }

  function buildStateSyncPayload(room, uid) {
    const g = room.game;
    if (!g || !room.players.has(uid) || !g.drawerOrder.includes(uid)) return null;
    const base = buildGameStatePayload(room);
    const isDrawer = g.drawerId === uid;
    const strokes = getVisibleStrokes(g);
    // 仅供画手恢复撤销栈，猜手在重连时不可见已清除或撤销的内容。
    const drawHistory = isDrawer && g.stage === 'DRAW' ? {
      beforeClear: g.strokeHistory.slice(0, g.strokeHistory.length - strokes.length),
      redo: g.redoHistory.slice()
    } : undefined;
    return {
      ...base,
      matchId: g.matchId,
      wordList: isDrawer && g.stage === 'SELECT' ? g.candidateWords.map(w => w.word) : [],
      myWord: isDrawer && (g.stage === 'DRAW' || g.stage === 'SHOW') ? g.currentWord : '',
      iGuessed: g.guessedUids.has(uid),
      likeCount: g.likedUids.size,
      iLiked: g.likedUids.has(uid),
      correctCount: g.guessedUids.size,
      roundEnd: g.roundEnd || null,
      finalScores: g.finalScores || null,
      bgColor: g.bgColor,
      strokes,
      drawHistory,
      recentChats: (room.recentChats || g.recentChats || []).slice(-12)
    };
  }

  function changeRoomMode(roomId, uid, nextMode) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room) return { error: '房间不存在' };
    if (room.status === 'PLAYING') return { error: '对局进行中不可切换模式' };
    if (room.creatorId && room.creatorId !== uid) {
      return { error: '仅房主可切换游戏模式' };
    }
    const normalized = nextMode === 'relay' ? 'relay' : 'classic';
    clearRoomTimers(room);
    room.gameMode = normalized;
    room.game = null;
    room.relay = null;
    db.upsertRoomMeta(room);
    const snap = serializeRoom(room);
    broadcaster.toRoom(room.roomId, { type: 'PLAYER_READY', data: snap });
    return { ok: true, room: snap };
  }

  function startGameForHost(roomId, uid) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room) return { error: '房间不存在', status: 404 };
    if (room.creatorId !== uid || !room.players.has(uid)) {
      return { error: '仅房主可以开始游戏', status: 403 };
    }
    return startGame(room.roomId);
  }

  function startGame(roomId) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room) return { error: '房间不存在' };
    if (room.gameMode === 'relay' && room.status === 'PLAYING' && room.relay && room.relay.stage !== 'RELAY_REVEAL') {
      return { room: serializeRoom(room) };
    }
    if (room.gameMode !== 'relay' && room.status === 'PLAYING' && room.game && room.game.stage !== 'GAME_END') {
      return { room: serializeRoom(room) };
    }

    const onlineHumans = Array.from(room.players.values()).filter(p => p.status === 'ONLINE');
    if (onlineHumans.length < 2) return { error: '请邀请朋友加入，至少需要 2 位在线玩家才能开始', status: 409 };
    clearRoomTimers(room);
    removeOfflineSeats(room);

    for (const p of room.players.values()) {
      p.score = 0;
    }

    room.status = 'PLAYING';
    db.upsertRoomMeta(room);

    // 绘画接龙（传画本）模式分流
    if (room.gameMode === 'relay') {
      room.game = null;
      relayEngine.startRelayGame(room);
      return { room: serializeRoom(room) };
    }
    room.relay = null;

    const drawerOrder = onlineHumans.map(p => p.uid);
    const totalRounds = Math.max(drawerOrder.length, room.roundCount);

    room.game = {
      matchId: crypto.randomUUID(),
      stage: 'SELECT',
      round: 0,
      totalRounds,
      drawerOrder,
      drawerIdx: -1,
      drawerId: '',
      candidateWords: [],
      currentWord: '',
      currentCategory: '',
      currentHint: '',
      timeLeft: selectTimeoutSec,
      paintId: '',
      strokeHistory: [],
      redoHistory: [],
      likedUids: new Set(),
      guessedUids: new Set(),
      recentChats: [],
      roundStartTs: Date.now(),
      roundEnd: null,
      finalScores: null,
      tickTimer: null,
    };

    startNextRound(room);
    return { room: serializeRoom(room) };
  }

  function pickCandidateWords(room) {
    return db.getRandomWords(4, room.difficulty, { mode: 'classic' });
  }

  function startNextRound(room) {
    clearRoomTimers(room);
    const g = room.game;
    if (g.round >= g.totalRounds || room.players.size < 2) return endGame(room);

    // 始终在开局顺序上移动游标。离线仅跳过这一次，退房也不改变其余人的下标。
    let drawer;
    for (let offset = 1; offset <= g.drawerOrder.length; offset++) {
      const idx = (g.drawerIdx + offset) % g.drawerOrder.length;
      const candidate = room.players.get(g.drawerOrder[idx]);
      if (candidate?.status === 'ONLINE') {
        drawer = candidate;
        g.drawerIdx = idx;
        break;
      }
    }
    if (!drawer) return endGame(room);

    g.round += 1;
    g.drawerId = drawer.uid;

    g.stage = 'SELECT';
    g.currentWord = '';
    g.currentCategory = '';
    g.currentHint = '';
    g.paintId = '';
    g.bgColor = '#ffffff';
    g.strokeHistory = [];
    g.redoHistory = [];
    g.likedUids = new Set();
    g.guessedUids = new Set();
    g.roundEnd = null;
    g.timeLeft = selectTimeoutSec;
    g.candidateWords = pickCandidateWords(room);

    broadcaster.toRoom(room.roomId, {
      type: 'GAME_STATE',
      data: buildGameStatePayload(room)
    });

    broadcaster.toUser(room.roomId, g.drawerId, {
      type: 'DRAW_WORD_LIST',
      data: {
        words: g.candidateWords.map(w => w.word),
        round: g.round,
        totalRounds: g.totalRounds
      }
    });

    g.tickTimer = setInterval(() => {
      g.timeLeft -= 1;
      if (g.timeLeft <= 0) {
        clearInterval(g.tickTimer);
        g.tickTimer = null;
        const chosen = g.candidateWords[0] || { word: '太阳花', category: '普通', hint: '向阳植物' };
        broadcaster.toUser(room.roomId, g.drawerId, {
          type: 'DRAW_AUTO_SELECT',
          data: { wordIndex: 0, word: chosen.word, characterNum: chosen.word.length }
        });
        beginDrawStage(room, chosen);
      }
    }, 1000);
  }

  function maskSecretWordInText(room, rawText) {
    let text = String(rawText || '').slice(0, 120);
    if (room.gameMode !== 'relay' && room.game && room.game.stage === 'DRAW' && room.game.currentWord) {
      const secret = room.game.currentWord.trim();
      if (secret && text.includes(secret)) {
        text = text.split(secret).join('***');
      }
    }
    return text;
  }

  function emitRoomChat(room, fromUid, fromName, message, isGuess = false) {
    const safeText = maskSecretWordInText(room, message);
    room.chatSeq = (room.chatSeq || 0) + 1;
    const msg = {
      seq: room.chatSeq,
      fromUid,
      fromName,
      message: safeText,
      isGuess: Boolean(isGuess),
      ts: Date.now()
    };
    if (!Array.isArray(room.recentChats)) room.recentChats = [];
    room.recentChats.push(msg);
    if (room.recentChats.length > 40) room.recentChats.shift();
    if (room.game) {
      room.game.recentChats.push(msg);
      if (room.game.recentChats.length > 30) room.game.recentChats.shift();
    }
    broadcaster.toRoom(room.roomId, { type: 'CHAT', data: msg });
    return msg;
  }

  function handleChat(roomId, uid, rawMessage) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room) return { error: '房间不存在' };
    const actor = room.players.get(uid);
    if (!actor) return { error: '你不在当前房间内' };
    const text = String(rawMessage || '').trim().slice(0, 120);
    if (!text) return { error: '发言内容不能为空' };

    const emitted = emitRoomChat(room, uid, actor.userName, text, false);
    return { ok: true, chat: emitted };
  }

  function refreshWords(roomId, uid) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room || !room.game) return { error: '当前不在游戏中' };
    const g = room.game;
    if (g.stage !== 'SELECT' || g.drawerId !== uid) return { error: '仅当前选词画手可换词' };
    g.candidateWords = pickCandidateWords(room);
    broadcaster.toUser(room.roomId, uid, {
      type: 'DRAW_WORD_LIST',
      data: {
        words: g.candidateWords.map(w => w.word),
        round: g.round,
        totalRounds: g.totalRounds
      }
    });
    return { ok: true };
  }

  function selectWord(roomId, uid, wordIndex) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room || !room.game) return { error: '当前不在游戏中' };
    const g = room.game;
    if (g.stage !== 'SELECT') return { error: '当前不在选词阶段' };
    if (g.drawerId !== uid) return { error: '仅当前画手可选词' };

    const idx = Number(wordIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= g.candidateWords.length) {
      return { error: '无效的词语索引' };
    }

    if (g.tickTimer) {
      clearInterval(g.tickTimer);
      g.tickTimer = null;
    }

    beginDrawStage(room, g.candidateWords[idx]);
    return { ok: true };
  }

  function beginDrawStage(room, wordObj) {
    const g = room.game;
    g.stage = 'DRAW';
    g.currentWord = wordObj.word;
    g.currentCategory = wordObj.subCategory || wordObj.category || '普通';
    g.currentHint = wordObj.hint || '';
    g.timeLeft = room.roundTime;
    g.roundStartTs = Date.now();

    broadcaster.toRoom(room.roomId, {
      type: 'GAME_STATE',
      data: buildGameStatePayload(room)
    });

    g.tickTimer = setInterval(() => {
      g.timeLeft -= 1;
      if (g.timeLeft <= 0) {
        clearInterval(g.tickTimer);
        g.tickTimer = null;
        finishRound(room);
      }
    }, 1000);
  }

  function handleDrawPath(roomId, uid, payload) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room || !room.game) return { error: '当前不在对局中' };
    const g = room.game;
    if (g.stage !== 'DRAW') return { error: '当前不在作画阶段' };
    if (g.drawerId !== uid) return { error: '只有当前画手可以作画' };
    if (!payload || typeof payload !== 'object') return { error: '笔触载荷无效' };

    const tool = payload.tool;
    if (tool === 'background') {
      if (typeof payload.bgColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(payload.bgColor)) {
        return { error: '画纸颜色无效' };
      }
      g.bgColor = payload.bgColor;
      broadcaster.toRoom(room.roomId, { type: 'DRAW_BROADCAST', data: { tool, bgColor: g.bgColor } }, uid);
      return { ok: true, isCommand: true };
    }
    if (COMMAND_TOOLS.has(tool)) {
      const data = { tool };
      if (tool === 'undo') {
        if (g.strokeHistory.length > 0) {
          const undone = g.strokeHistory.pop();
          g.redoHistory.push(undone);
          if (undone.tool === 'clear') data.strokes = getVisibleStrokes(g);
        }
      } else if (tool === 'redo') {
        if (g.redoHistory.length > 0) {
          const restored = g.redoHistory.pop();
          g.strokeHistory.push(restored);
          // 断线重连的猜手没有历史栈，按实际重做的内容追加或清屏。
          data.restored = restored;
        }
      } else if (tool === 'clear') {
        if (getVisibleStrokes(g).length > 0) {
          g.strokeHistory.push({ ...CLEAR_MARKER });
          g.redoHistory = [];
        }
      }
      broadcaster.toRoom(room.roomId, { type: 'DRAW_BROADCAST', data }, uid);
      return { ok: true, isCommand: true };
    }

    if (!VALID_TOOLS.has(tool)) {
      return { error: `不支持的绘制工具: ${tool}` };
    }

    const paths = payload.paths;
    if (!Array.isArray(paths) || paths.length < 1 || paths.length > 6000) {
      return { error: '笔触点数组长度须在 1~6000 之间' };
    }
    for (const pt of paths) {
      if (
        !pt ||
        typeof pt.x !== 'number' || typeof pt.y !== 'number' ||
        !Number.isFinite(pt.x) || !Number.isFinite(pt.y) ||
        pt.x < 0 || pt.x > 1 || pt.y < 0 || pt.y > 1
      ) {
        return { error: '笔触坐标必须在 [0, 1] 归一化区间内' };
      }
    }

    const width = Number(payload.width);
    if (!Number.isFinite(width) || width <= 0 || width > 1) {
      return { error: '线宽必须在 (0, 1] 之间' };
    }

    const verified = {
      tool,
      strokeId: String(payload.strokeId || `s-${Date.now()}`).slice(0, 64),
      paths: paths.map(p => ({ x: Number(p.x.toFixed(5)), y: Number(p.y.toFixed(5)) })),
      color: String(payload.color || '#252525').slice(0, 32),
      width: Number(width.toFixed(5)),
      aspect: Number(payload.aspect) > 0 && Number(payload.aspect) <= 10 ? Number(payload.aspect) : 1,
      isEnd: payload.isEnd !== false
    };

    if (verified.isEnd) {
      const existingIdx = g.strokeHistory.findIndex(s => s && s.strokeId === verified.strokeId);
      if (existingIdx >= 0) g.strokeHistory[existingIdx] = verified;
      else g.strokeHistory.push(verified);
      g.redoHistory = [];
    }

    broadcaster.toRoom(room.roomId, { type: 'DRAW_BROADCAST', data: verified }, uid);
    return { ok: true, isCommand: false };
  }

  function allGuessersDone(room) {
    const g = room.game;
    const others = Array.from(room.players.values()).filter(p => p.uid !== g.drawerId);
    const guessers = others.filter(p => p.status === 'ONLINE');
    return guessers.length > 0 && guessers.every(p => g.guessedUids.has(p.uid));
  }

  function handleGuess(roomId, uid, rawData) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room || !room.game) return { error: '当前不在对局中' };
    const g = room.game;
    if (g.stage !== 'DRAW') return { error: '当前不在猜词阶段' };

    const player = room.players.get(uid);
    if (!player) return { error: '你不在当前房间内' };

    const guessWord = (typeof rawData === 'string' ? rawData : rawData?.word || '').trim();
    if (!guessWord) return { error: '猜词内容不能为空' };

    if (g.drawerId === uid) return { error: '画手不能参与猜词哦' };
    if (g.guessedUids.has(uid)) return { error: '你本轮已经猜对啦，请等待本轮结束' };

    if (guessWord === g.currentWord) {
      const isFirst = g.guessedUids.size === 0;
      const guessScore = isFirst ? 10 : 6;
      const drawerBonus = 4;
      const elapsedMs = Math.max(200, Date.now() - g.roundStartTs);

      g.guessedUids.add(uid);
      player.score = (player.score || 0) + guessScore;

      const drawer = room.players.get(g.drawerId);
      if (drawer) {
        drawer.score = (drawer.score || 0) + drawerBonus;
        db.addScoreAndStats(drawer.uid, { scoreDelta: drawerBonus });
      }
      db.addScoreAndStats(uid, { scoreDelta: guessScore, guessCorrectDelta: 1, guessMs: elapsedMs });

      broadcaster.toUser(room.roomId, uid, {
        type: 'DRAW_GUESS_RESULT',
        data: { word: g.currentWord, score: guessScore, totalScore: player.score }
      });

      broadcaster.toRoom(room.roomId, {
        type: 'DRAW_CORRECT',
        data: {
          uid,
          userName: player.userName,
          addScore: guessScore,
          totalScore: player.score,
          drawerId: g.drawerId,
          drawerScore: drawer ? drawer.score : 0
        }
      });

      if (allGuessersDone(room)) finishRound(room);
      return { ok: true, correct: true };
    }

    emitRoomChat(room, uid, player.userName, guessWord.slice(0, 60), true);
    return { ok: true, correct: false };
  }

  function handleLike(roomId, uid) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room || !room.game) return { error: '当前不在对局中' };
    const g = room.game;
    if (g.stage !== 'DRAW' && g.stage !== 'SHOW') return { error: '当前阶段不可点赞' };
    if (g.likedUids.has(uid)) return { error: '本轮已经给画手点过赞啦' };

    g.likedUids.add(uid);
    const voter = room.players.get(uid);
    if (g.paintId) {
      db.likePainting(g.paintId);
    }
    if (g.roundEnd) g.roundEnd.likeCount = g.likedUids.size;

    broadcaster.toRoom(room.roomId, {
      type: 'DRAW_LIKE_BROADCAST',
      data: {
        uid: g.drawerId,
        userName: voter ? voter.userName : '神秘观众',
        likeCount: g.likedUids.size
      }
    });
    return { ok: true };
  }

  function finishRound(room) {
    const g = room.game;
    if (!g || g.stage === 'SHOW' || g.stage === 'GAME_END') return;
    clearRoomTimers(room);

    g.stage = 'SHOW';
    g.timeLeft = showDurationSec;

    const visibleStrokes = getVisibleStrokes(g);
    const drawer = room.players.get(g.drawerId);
    let paintId = '';

    if (visibleStrokes.length > 0 && drawer) {
      const humanIds = Array.from(room.players.values())
        .map(p => p.uid);
      const saved = db.savePainting({
        roomId: room.roomId,
        painterUid: drawer.uid,
        painterName: drawer.userName,
        wordName: g.currentWord || '随手涂鸦',
        strokes: visibleStrokes,
        ownerUid: humanIds.length ? `,${humanIds.join(',')},` : ''
      });
      paintId = saved.paintId;
      g.paintId = paintId;
      // 作画时还没有作品编号。归档后再结转已去重的赞，揭晓阶段的赞则直接入库。
      for (let i = 0; i < g.likedUids.size; i++) db.likePainting(paintId);
    }

    const scores = Array.from(room.players.values()).map(p => ({
      uid: p.uid,
      userName: p.userName,
      score: p.score || 0
    }));

    const roundEndData = {
      word: g.currentWord,
      round: g.round,
      totalRounds: g.totalRounds,
      scores,
      paintId,
      correctCount: g.guessedUids.size,
      likeCount: g.likedUids.size,
      strokes: visibleStrokes
    };
    g.roundEnd = roundEndData;

    broadcaster.toRoom(room.roomId, {
      type: 'DRAW_ROUND_END',
      data: roundEndData
    });

    g.tickTimer = setInterval(() => {
      g.timeLeft -= 1;
      if (g.timeLeft <= 0) {
        clearInterval(g.tickTimer);
        g.tickTimer = null;
        startNextRound(room);
      }
    }, 1000);
  }

  function endGame(room) {
    clearRoomTimers(room);
    const g = room.game;
    if (!g) return;

    g.stage = 'GAME_END';
    room.status = 'WAITING';
    ensureHost(room);
    db.upsertRoomMeta(room);

    const sorted = Array.from(room.players.values()).sort((a, b) => (b.score || 0) - (a.score || 0));
    const finalScores = {};
    sorted.forEach((p, idx) => {
      finalScores[p.uid] = p.score || 0;
      p.ready = false;
      if (sorted.length < 2) return; // 对手退出，保留已得分但不算单人获胜。
      db.addScoreAndStats(p.uid, { scoreDelta: 0, played: true, won: idx === 0 });
      db.recordGameResult({
        userId: p.uid,
        userName: p.userName,
        avatarUrl: p.avatarUrl,
        roomId: room.roomId,
        score: p.score || 0,
        rankNum: idx + 1,
        playTime: g.round * room.roundTime
      });
    });
    g.finalScores = finalScores;

    broadcaster.toRoom(room.roomId, {
      type: 'GAME_END',
      data: finalScores
    });
  }

  function toggleReady(roomId, uid) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room) return { error: '房间不存在' };
    const player = room.players.get(uid);
    if (!player) return { error: '你不在当前房间内' };

    if (room.status !== 'WAITING') return { error: '游戏进行中，暂时不能调整准备状态' };
    if (player.status === 'OFFLINE') return { error: '请先重新连接房间' };
    player.ready = !player.ready;
    removeOfflineSeats(room);

    const snap = serializeRoom(room);
    broadcaster.toRoom(room.roomId, { type: 'PLAYER_READY', data: snap });

    const onlineRealPlayers = Array.from(room.players.values()).filter(p => p.status === 'ONLINE');
    const allReady = onlineRealPlayers.length >= 2 && onlineRealPlayers.every(p => p.ready);
    if (allReady && room.status === 'WAITING') {
      startGame(room.roomId);
    }

    return { ok: true, room: snap, started: allReady };
  }

  function finishRoundByDrawer(roomId, uid) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room || !room.game) return { error: '当前不在对局中' };
    if (room.game.stage !== 'DRAW') return { error: '当前不在作画阶段' };
    if (room.game.drawerId !== uid) return { error: '仅当前画手可提前结束作画' };
    finishRound(room);
    return { ok: true };
  }

  function getRawRoom(roomId) {
    return resolveRoomByCodeOrId(roomId);
  }

  function getCurrentVisibleStrokes(roomId) {
    const room = resolveRoomByCodeOrId(roomId);
    return room && room.game ? getVisibleStrokes(room.game) : [];
  }

  function buildRelayStatePayload(room, uid) {
    return relayEngine.buildRelayStateForUser(room, uid);
  }

  function handleRelayPrompt(roomId, uid, text) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room) return { error: '房间不存在' };
    return relayEngine.submitPrompt(room, uid, text);
  }

  function handleRelayRefreshWord(roomId, uid) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room) return { error: '房间不存在' };
    return relayEngine.refreshWord(room, uid);
  }

  function handleRelayDraw(roomId, uid, strokes) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room) return { error: '房间不存在' };
    return relayEngine.submitDraw(room, uid, strokes);
  }

  function handleRelayGuess(roomId, uid, text) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room) return { error: '房间不存在' };
    return relayEngine.submitGuess(room, uid, text);
  }

  function handleRelayRevealNav(roomId, uid, payload) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room) return { error: '房间不存在' };
    return relayEngine.navigateReveal(room, uid, payload);
  }

  function handleRelayLikePage(roomId, uid, payload) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room) return { error: '房间不存在' };
    return relayEngine.likeRevealPage(room, uid, payload);
  }

  function handleRelayReactPage(roomId, uid, payload) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room) return { error: '房间不存在' };
    return relayEngine.reactRevealPage(room, uid, payload);
  }

  function handleRelayVoteBook(roomId, uid, payload) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room) return { error: '房间不存在' };
    return relayEngine.voteRevealBook(room, uid, payload);
  }

  function handleRelaySavePage(roomId, uid, payload) {
    const room = resolveRoomByCodeOrId(roomId);
    if (!room) return { error: '房间不存在' };
    return relayEngine.saveRevealPageToGallery(room, uid, payload);
  }

  function disposeAll() {
    clearInterval(cleanupTimer);
    for (const room of rooms.values()) {
      clearRoomTimers(room);
    }
    rooms.clear();
    codeIndex.clear();
    userRoom.clear();
  }

  return {
    setBroadcaster,
    createRoom,
    joinRoomByCode,
    joinRoomById,
    markOffline,
    leaveRoom,
    getRoomInfo,
    getMyRoom,
    listPublicRooms,
    getRawRoom,
    getCurrentVisibleStrokes,
    serializeRoom,
    buildStateSyncPayload,
    buildRelayStatePayload,
    changeRoomMode,
    toggleReady,
    startGame,
    startGameForHost,
    refreshWords,
    selectWord,
    handleDrawPath,
    handleGuess,
    handleChat,
    handleLike,
    finishRound,
    finishRoundByDrawer,
    handleRelayPrompt,
    handleRelayRefreshWord,
    handleRelayDraw,
    handleRelayGuess,
    handleRelayRevealNav,
    handleRelayLikePage,
    handleRelayReactPage,
    handleRelayVoteBook,
    handleRelaySavePage,
    touchRoom,
    pruneIdleRooms,
    disposeAll
  };
}
