/**
 * 《绘画接龙 · 官方传画本》核心状态机引擎（1:1 对标会玩 APP 绘画接龙）
 * - 开局由系统为房间内 N 位玩家同时发放 N 个不重复的系统词（支持第 1 轮真人点击「↻ 换个词」）
 * - 全员并行接力，每道题所有玩家依次参与：画 -> 猜 -> 画 -> 猜 ...
 * - 轮数规则：
 *   * 2 人局：4 轮（画->猜->画->猜）
 *   * 偶数人（4/6/8 人）：N 轮（每道题每人刚好参与 1 次，以猜词收尾）
 *   * 奇数人（3/5/7 人）：N + 1 轮（全员参与后多补 1 轮猜词，确保每本都以「文字猜词」收尾并形成首尾对比）
 * - 严格信息隔离：接力过程中每人只见手里那本画册的上一页，绝不串本、不泄原题
 * - 复盘对比：自动计算每本画册的「系统原词 vs 最终猜词」匹配结果（神仙默契 / 灵魂接近 / 爆笑歪楼）
 */
import { isDeepStrictEqual } from 'node:util';

const VALID_TOOLS = new Set(['pen', 'lightPen', 'multiColor', 'neon', 'eraser']);

function sanitizeStrokes(rawStrokes) {
  if (!Array.isArray(rawStrokes)) return [];
  const requestedColor = rawStrokes[0]?.bgColor;
  const bgColor = typeof requestedColor === 'string' && /^#[0-9a-f]{6}$/i.test(requestedColor) ? requestedColor : '#ffffff';
  const out = [];
  for (const s of rawStrokes) {
    if (!s || typeof s !== 'object') continue;
    const tool = VALID_TOOLS.has(s.tool) ? s.tool : 'pen';
    if (!Array.isArray(s.paths) || s.paths.length < 1) continue;
    const cleanPaths = [];
    for (const pt of s.paths) {
      if (!pt || typeof pt.x !== 'number' || typeof pt.y !== 'number') continue;
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
      cleanPaths.push({
        x: Number(Math.max(0, Math.min(1, pt.x)).toFixed(4)),
        y: Number(Math.max(0, Math.min(1, pt.y)).toFixed(4))
      });
    }
    if (!cleanPaths.length) continue;
    const width = Number(s.width);
    out.push({
      tool,
      strokeId: String(s.strokeId || `rs_${out.length}`).slice(0, 64),
      bgColor,
      color: String(s.color || '#252525').slice(0, 32),
      width: Number((Number.isFinite(width) && width > 0 && width <= 1 ? width : 0.022).toFixed(4)),
      aspect: Number(s.aspect) > 0 && Number(s.aspect) <= 10 ? Number(s.aspect) : 1,
      paths: cleanPaths,
      isEnd: true
    });
  }
  return out;
}

function normalizeCompareText(str) {
  return String(str || '').replace(/[\s。！？，、.,!?"'《》「」【】\-_]/g, '').toLowerCase();
}

function evaluateBookMatch(originWord, finalGuess) {
  const a = normalizeCompareText(originWord);
  const b = normalizeCompareText(finalGuess);
  if (!a || !b) return { status: 'drift', label: '💥 爆笑歪楼', matched: false };
  if (a === b) return { status: 'exact', label: '✨ 神仙默契 · 完美传到底', matched: true };
  if (a.includes(b) || b.includes(a)) return { status: 'close', label: '🔥 灵魂接近 · 差一点点', matched: false };
  const setA = new Set(a.split(''));
  let overlap = 0;
  for (const ch of new Set(b.split(''))) {
    if (setA.has(ch)) overlap++;
  }
  if (overlap >= Math.max(2, Math.ceil(Math.min(a.length, b.length) * 0.5))) {
    return { status: 'close', label: '🔥 灵魂接近 · 差一点点', matched: false };
  }
  return { status: 'drift', label: '💥 爆笑歪楼 · 画风跑偏', matched: false };
}

export function createRelayEngine(db, options = {}) {
  const guessTimeoutSec = options.relayGuessTimeoutSec ?? 35;

  let broadcaster = {
    toRoom: () => {},
    toUser: () => {}
  };

  function setBroadcaster(b) {
    broadcaster = b;
  }

  function clearRelayTimers(room) {
    const r = room?.relay;
    if (!r) return;
    if (r.tickTimer) {
      clearInterval(r.tickTimer);
      r.tickTimer = null;
    }
  }

  // stepIndex: 1..totalSteps（1=画, 2=猜, 3=画, 4=猜...），> totalSteps 为 RELAY_REVEAL
  function getStageForStep(stepIndex, totalSteps) {
    if (stepIndex > totalSteps) return 'RELAY_REVEAL';
    return stepIndex % 2 === 1 ? 'RELAY_DRAW' : 'RELAY_GUESS';
  }

  function getBookIndexForPlayer(relay, uid, stepIndex = relay.stepIndex) {
    const n = relay.playerOrder.length;
    if (n === 0) return -1;
    const pIdx = relay.playerOrder.indexOf(uid);
    if (pIdx < 0) return -1;
    // 第 i 本画册在第 t 轮 (t = 1..totalSteps) 分配给 playerOrder[(i + t - 1) % n]
    // 反解得：玩家 pIdx 在第 t 轮拿到的画册下标为 (pIdx - (t - 1)) mod n
    const shift = stepIndex - 1;
    return ((pIdx - shift) % n + n * 10) % n;
  }

  function pickUniqueSystemWords(room, count, excludeSet = new Set()) {
    const category = room.difficulty || '';
    const rawList = db.getRandomWords(Math.min(20, count + excludeSet.size + 6), category, {
      mode: 'relay'
    });
    const picked = [];
    for (const row of rawList) {
      if (row && row.word && !excludeSet.has(row.word)) {
        excludeSet.add(row.word);
        picked.push(row);
        if (picked.length >= count) break;
      }
    }
    if (picked.length < count) {
      const extra = db.getRandomRelayPrompts(count + 4);
      for (const row of extra) {
        if (row && row.word && !excludeSet.has(row.word)) {
          excludeSet.add(row.word);
          picked.push(row);
          if (picked.length >= count) break;
        }
      }
    }
    while (picked.length < count) {
      picked.push({ word: `神秘画题${picked.length + 1}`, category: '普通', hint: '' });
    }
    return picked;
  }

  function serializePlayers(room) {
    const r = room.relay;
    return Array.from(room.players.values()).map((p, idx) => ({
      uid: p.uid,
      seq: idx + 1,
      userName: p.userName,
      avatarUrl: p.avatarUrl,
      score: p.score || 0,
      status: p.status || 'ONLINE',
      submitted: Boolean(r && r.submittedUids.has(p.uid))
    }));
  }

  // 保留开局的画册轮转顺序，进度只计算还在房间的席位。
  function relayProgress(room) {
    const r = room.relay;
    const participants = r.playerOrder.filter(uid => room.players.has(uid));
    const submittedUids = participants.filter(uid => r.submittedUids.has(uid));
    return { submittedUids, submittedCount: submittedUids.length, totalPlayers: participants.length };
  }

  function participated(room, uid) {
    return room.players.has(uid) && room.relay?.playerOrder.includes(uid);
  }

  function revealLeaderId(room) {
    const r = room.relay;
    if (r?.stage !== 'RELAY_REVEAL') return '';
    // 新房主可能只是下一局的候场玩家。让在线的本局真人带看，保留原有开局权限。
    const eligible = r.playerOrder.filter(id => room.players.get(id)?.status === 'ONLINE');
    return eligible.includes(room.creatorId) ? room.creatorId : (eligible[0] || '');
  }

  function buildRelayStateForUser(room, uid) {
    const r = room.relay;
    if (!r || !participated(room, uid)) return null;

    const base = {
      gameMode: 'relay',
      roomId: room.roomId,
      roomCode: room.roomCode,
      roomName: room.roomName,
      creatorId: room.creatorId,
      relayLeaderId: revealLeaderId(room),
      stage: r.stage,
      stepIndex: r.stepIndex,
      totalSteps: r.totalSteps,
      timeLeft: r.timeLeft,
      ...relayProgress(room),
      players: serializePlayers(room),
      recentChats: (room.recentChats || []).slice(-12),
      revealCursor: { ...r.revealCursor },
      myTask: null,
      books: [],
      summaryStats: null
    };

    if (r.stage === 'RELAY_REVEAL') {
      let exactCount = 0;
      let closeCount = 0;
      let driftCount = 0;

      base.books = r.books.map(book => {
        const originPage = book.pages.find(pg => pg.stepIndex === 0);
        const lastGuessPage = [...book.pages].reverse().find(pg => pg.type === 'guess');
        const originWord = originPage ? originPage.text : (book.originWord || '');
        const finalGuess = lastGuessPage ? lastGuessPage.text : '';
        const finalAuthorName = lastGuessPage ? lastGuessPage.authorName : '';
        const comparison = evaluateBookMatch(originWord, finalGuess);
        if (comparison.status === 'exact') exactCount++;
        else if (comparison.status === 'close') closeCount++;
        else driftCount++;

        return {
          bookId: book.bookId,
          ownerUid: book.ownerUid,
          ownerName: book.ownerName,
          ownerAvatar: book.ownerAvatar,
          originWord,
          originCategory: book.originCategory || '',
          finalGuess,
          finalAuthorName,
          matchStatus: comparison.status,
          matchLabel: comparison.label,
          matched: comparison.matched,
          votes: serializeBookVotes(book),
          myVote: getMyBookVote(book, uid),
          pages: book.pages.map(pg => ({
            stepIndex: pg.stepIndex,
            type: pg.type,
            authorUid: pg.authorUid,
            authorName: pg.authorName,
            authorAvatar: pg.authorAvatar,
            text: pg.text || '',
            strokes: pg.type === 'draw' ? (pg.strokes || []) : [],
            likesCount: pg.likes.size,
            likedByMe: pg.likes.has(uid),
            reactions: serializePageReactions(pg),
            savedPaintId: pg.savedPaintId && db.isPaintingFavorite(pg.savedPaintId, uid) ? pg.savedPaintId : ''
          }))
        };
      });

      base.summaryStats = {
        totalBooks: base.books.length,
        exactCount,
        closeCount,
        driftCount
      };
      return base;
    }

    const bookIdx = getBookIndexForPlayer(r, uid);
    if (bookIdx >= 0 && r.books[bookIdx]) {
      const book = r.books[bookIdx];
      const existing = book.pages.find(pg => pg.stepIndex === r.stepIndex);
      const prevPage = book.pages.find(pg => pg.stepIndex === r.stepIndex - 1);

      if (r.stage === 'RELAY_DRAW') {
        const isFirstTurn = r.stepIndex === 1;
        base.myTask = {
          bookId: book.bookId,
          stepIndex: r.stepIndex,
          taskType: 'draw',
          isSystemWord: isFirstTurn,
          canRefreshWord: isFirstTurn && !r.submittedUids.has(uid),
          promptText: prevPage ? prevPage.text : '神秘画题',
          wordCategory: isFirstTurn ? (book.originCategory || '') : '',
          prevAuthorName: isFirstTurn ? '系统出题' : (prevPage ? prevPage.authorName : '上一棒'),
          submitted: r.submittedUids.has(uid),
          strokeCount: existing && Array.isArray(existing.strokes) ? existing.strokes.length : 0,
          submittedStrokes: existing?.authorUid === uid ? existing.strokes || [] : []
        };
      } else if (r.stage === 'RELAY_GUESS') {
        const prevStrokes = prevPage && Array.isArray(prevPage.strokes) ? prevPage.strokes : [];
        base.myTask = {
          bookId: book.bookId,
          stepIndex: r.stepIndex,
          taskType: 'guess',
          prevStrokes,
          prevAuthorName: prevPage ? prevPage.authorName : '上一棒',
          submitted: r.submittedUids.has(uid),
          submittedText: existing ? existing.text : ''
        };
      }
    }

    return base;
  }

  function broadcastRelayState(room) {
    for (const p of room.players.values()) {
      broadcaster.toUser(room.roomId, p.uid, {
        type: 'RELAY_STATE',
        data: buildRelayStateForUser(room, p.uid)
      });
    }
  }

  function broadcastRelayProgress(room) {
    const r = room.relay;
    if (!r) return;
    broadcaster.toRoom(room.roomId, {
      type: 'RELAY_PROGRESS',
      data: {
        stepIndex: r.stepIndex,
        stage: r.stage,
        ...relayProgress(room)
      }
    });
  }

  function startRelayGame(room) {
    clearRelayTimers(room);
    const playerList = Array.from(room.players.values());
    const playerOrder = playerList.map(p => p.uid);
    const n = playerOrder.length;
    // 偶数人数(4/6/8): N 轮；奇数人数(3/5/7): N+1 轮多补 1 轮猜词；2 人: 4 轮
    // 确保每道题全员参与，且永远以「文字猜词」收尾形成首尾对比！
    const totalSteps = n <= 2 ? 4 : (n % 2 === 0 ? n : n + 1);

    const usedWords = new Set();
    const systemWords = pickUniqueSystemWords(room, n, usedWords);

    const books = playerList.map((p, idx) => {
      const wObj = systemWords[idx] || { word: '太阳花', category: '普通', hint: '' };
      return {
        bookId: `book_${idx}`,
        ownerUid: p.uid,
        ownerName: p.userName,
        ownerAvatar: p.avatarUrl,
        originWord: wObj.word,
        originCategory: wObj.category || '普通',
        pages: [
          {
            stepIndex: 0,
            type: 'prompt',
            authorUid: 'system',
            authorName: '系统出题',
            authorAvatar: '',
            text: wObj.word,
            likes: new Set()
          }
        ]
      };
    });

    room.relay = {
      stage: 'RELAY_DRAW',
      stepIndex: 1,
      totalSteps,
      playerOrder,
      usedWords,
      timeLeft: Math.max(20, Number(room.roundTime) || 60),
      submittedUids: new Set(),
      books,
      revealCursor: { bookIdx: 0, pageIdx: 0 },
      tickTimer: null,
    };

    enterRelayStep(room, 1);
    return room.relay;
  }

  function enterRelayStep(room, stepIndex) {
    const r = room.relay;
    if (!r) return;
    clearRelayTimers(room);

    r.stepIndex = stepIndex;
    r.stage = getStageForStep(stepIndex, r.totalSteps);
    r.submittedUids = new Set();

    if (r.stage === 'RELAY_REVEAL') {
      r.timeLeft = 0;
      r.revealCursor = { bookIdx: 0, pageIdx: 0 };
      room.status = 'WAITING';
      options.ensureHost?.(room);
      db.upsertRoomMeta(room);

      for (const p of room.players.values()) {
        p.ready = false;
        if (room.players.size >= 2) {
          db.addScoreAndStats(p.uid, { scoreDelta: 10, played: true, won: false });
        }
      }

      broadcastRelayState(room);
      return;
    }

    r.timeLeft = r.stage === 'RELAY_DRAW'
      ? Math.max(20, Number(room.roundTime) || 60)
      : guessTimeoutSec;

    broadcastRelayState(room);

    r.tickTimer = setInterval(() => {
      if (!room.relay || room.relay.stepIndex !== stepIndex) return;
      r.timeLeft -= 1;
      if (r.timeLeft <= 0) {
        clearInterval(r.tickTimer);
        r.tickTimer = null;
        advanceAfterTimeout(room);
      }
    }, 1000);
  }

  function upsertBookPage(book, pageObj) {
    const idx = book.pages.findIndex(pg => pg.stepIndex === pageObj.stepIndex);
    if (idx >= 0) book.pages[idx] = pageObj;
    else book.pages.push(pageObj);
  }

  function recordMissingPage(room, uid) {
    const r = room.relay;
    if (!r || r.submittedUids.has(uid)) return;
    const player = room.players.get(uid);
    const bookIdx = getBookIndexForPlayer(r, uid);
    if (bookIdx < 0) return;
    const book = r.books[bookIdx];

    // 保留传递顺序。超时或离席的空页不伪造画作或猜词。
    const draw = r.stage === 'RELAY_DRAW';
    upsertBookPage(book, {
      stepIndex: r.stepIndex,
      type: draw ? 'draw' : 'guess',
      authorUid: uid,
      authorName: player ? '本轮未提交' : '玩家已离席',
      authorAvatar: '',
      ...(draw ? { strokes: [] } : { text: '未作答' }),
      likes: new Set()
    });
    r.submittedUids.add(uid);
  }

  function advanceAfterTimeout(room) {
    const r = room.relay;
    if (!r || r.stage === 'RELAY_REVEAL') return;
    for (const uid of r.playerOrder) {
      if (!r.submittedUids.has(uid)) {
        recordMissingPage(room, uid);
      }
    }
    enterRelayStep(room, r.stepIndex + 1);
  }

  function checkAllSubmittedAndAdvance(room) {
    const r = room.relay;
    if (!r || r.stage === 'RELAY_REVEAL') return false;
    const activePlayers = r.playerOrder.filter(uid => {
      const p = room.players.get(uid);
      return p?.status === 'ONLINE';
    });
    const allDone = activePlayers.length > 0 && activePlayers.every(uid => r.submittedUids.has(uid));
    if (allDone) {
      for (const uid of r.playerOrder) {
        if (!r.submittedUids.has(uid)) recordMissingPage(room, uid);
      }
      enterRelayStep(room, r.stepIndex + 1);
      return true;
    }
    return false;
  }

  function handlePlayerLeft(room) {
    const r = room.relay;
    if (!r || r.stage === 'RELAY_REVEAL') return;
    if (room.players.size < 2) {
      // 提前复盘只展示已交的内容，不为一个人虚构后续轮次。
      enterRelayStep(room, r.totalSteps + 1);
    } else if (!checkAllSubmittedAndAdvance(room)) {
      broadcastRelayState(room);
    }
  }

  /**
   * 第 1 轮（系统出题作画阶段）允许真人玩家点「↻ 换个词」刷新自己这本的系统原词
   */
  function refreshWord(room, uid) {
    const r = room?.relay;
    if (!r || r.stage !== 'RELAY_DRAW' || r.stepIndex !== 1) {
      return { error: '仅第 1 轮系统出题作画阶段可换词' };
    }
    if (r.submittedUids.has(uid)) {
      return { error: '你已提交本轮画作，无法换词' };
    }
    const bookIdx = getBookIndexForPlayer(r, uid, 1);
    if (bookIdx < 0 || !r.books[bookIdx]) return { error: '未分配到接龙画册' };

    const [nextWordObj] = pickUniqueSystemWords(room, 1, r.usedWords);
    const book = r.books[bookIdx];
    book.originWord = nextWordObj.word;
    book.originCategory = nextWordObj.category || '普通';
    upsertBookPage(book, {
      stepIndex: 0,
      type: 'prompt',
      authorUid: 'system',
      authorName: '系统出题',
      authorAvatar: '',
      text: nextWordObj.word,
      likes: new Set()
    });

    const player = room.players.get(uid);
    if (player) {
      broadcaster.toUser(room.roomId, uid, {
        type: 'RELAY_STATE',
        data: buildRelayStateForUser(room, uid)
      });
    }
    return { ok: true, word: nextWordObj.word, category: book.originCategory };
  }

  function submitPrompt(room, uid, rawText) {
    // 兼容旧调用：现在系统自动出题，若外部客户端误调 relay_prompt 给出友好提示
    return { error: '本局已自动发词，请直接作画' };
  }

  function submitDraw(room, uid, rawStrokes) {
    const r = room?.relay;
    if (!r || r.stage !== 'RELAY_DRAW') return { error: '当前不在绘画接龙作画阶段' };
    const player = room.players.get(uid);
    if (!player) return { error: '你不在当前房间内' };
    const bookIdx = getBookIndexForPlayer(r, uid);
    if (bookIdx < 0) return { error: '未分配到接龙画册' };

    if (Array.isArray(rawStrokes) && (rawStrokes.length > 300 || rawStrokes.some(s => s?.paths?.length > 6000))) {
      return { error: '画作超过 300 笔或单笔超过 6000 点，请撤销部分笔迹再提交' };
    }
    const strokes = sanitizeStrokes(rawStrokes);
    if (!strokes.length) return { error: '请先绘制有效笔迹再提交' };
    if (r.submittedUids.has(uid)) {
      const page = r.books[bookIdx].pages.find(pg => pg.stepIndex === r.stepIndex);
      // 同一画作重发时可能产生新的 strokeId，只对比实际画面。
      const visible = ({ strokeId, ...stroke }) => stroke;
      if (page && isDeepStrictEqual(page.strokes.map(visible), strokes.map(visible))) {
        return { ok: true, strokeCount: page.strokes.length };
      }
      return { error: '本轮画作已提交，不能覆盖' };
    }

    upsertBookPage(r.books[bookIdx], {
      stepIndex: r.stepIndex,
      type: 'draw',
      authorUid: uid,
      authorName: player.userName,
      authorAvatar: player.avatarUrl,
      strokes,
      likes: new Set()
    });
    r.submittedUids.add(uid);

    if (!checkAllSubmittedAndAdvance(room)) {
      broadcastRelayProgress(room);
      broadcaster.toUser(room.roomId, uid, {
        type: 'RELAY_STATE',
        data: buildRelayStateForUser(room, uid)
      });
    }
    return { ok: true, strokeCount: strokes.length };
  }

  function submitGuess(room, uid, rawText) {
    const r = room?.relay;
    if (!r || r.stage !== 'RELAY_GUESS') return { error: '当前不在绘画接龙猜词阶段' };
    const player = room.players.get(uid);
    if (!player) return { error: '你不在当前房间内' };
    const bookIdx = getBookIndexForPlayer(r, uid);
    if (bookIdx < 0) return { error: '未分配到接龙画册' };

    const text = String(rawText || '').trim().slice(0, 24);
    if (!text) return { error: '猜词描述不能为空' };
    if (r.submittedUids.has(uid)) {
      const page = r.books[bookIdx].pages.find(pg => pg.stepIndex === r.stepIndex);
      return page?.text === text ? { ok: true, text } : { error: '本轮答案已提交，不能覆盖' };
    }

    upsertBookPage(r.books[bookIdx], {
      stepIndex: r.stepIndex,
      type: 'guess',
      authorUid: uid,
      authorName: player.userName,
      authorAvatar: player.avatarUrl,
      text,
      likes: new Set()
    });
    r.submittedUids.add(uid);

    if (!checkAllSubmittedAndAdvance(room)) {
      broadcastRelayProgress(room);
      broadcaster.toUser(room.roomId, uid, {
        type: 'RELAY_STATE',
        data: buildRelayStateForUser(room, uid)
      });
    }
    return { ok: true, text };
  }

  function navigateReveal(room, uid, { bookIdx = 0, pageIdx = 0 } = {}) {
    const r = room?.relay;
    if (!r || r.stage !== 'RELAY_REVEAL') return { error: '当前不在接龙复盘阶段' };
    if (!participated(room, uid)) return { error: '仅本局玩家可以复盘' };
    if (revealLeaderId(room) !== uid) {
      return { error: '仅本局复盘主持人可控制同步翻页' };
    }
    const safeBook = Math.max(0, Math.min(r.books.length - 1, Number(bookIdx) || 0));
    const maxPage = Math.max(0, (r.books[safeBook]?.pages.length || 1) - 1);
    const safePage = Math.max(0, Math.min(maxPage, Number(pageIdx) || 0));

    r.revealCursor = { bookIdx: safeBook, pageIdx: safePage };
    broadcaster.toRoom(room.roomId, {
      type: 'RELAY_REVEAL_SYNC',
      data: { ...r.revealCursor, byUid: uid }
    });
    return { ok: true, revealCursor: r.revealCursor };
  }

  const VALID_REACTIONS = new Set(['like', 'poop', 'egg', 'worship']);
  const VALID_VOTES = new Set(['happy', 'cry']);

  function ensurePageReactions(pg) {
    if (!pg.likes) pg.likes = new Set();
    if (!pg.reactions) {
      pg.reactions = {
        like: pg.likes,
        poop: new Set(),
        egg: new Set(),
        worship: new Set()
      };
    } else {
      pg.reactions.like = pg.likes;
    }
    return pg.reactions;
  }

  function serializePageReactions(pg) {
    const r = ensurePageReactions(pg);
    return {
      like: r.like.size,
      poop: r.poop.size,
      egg: r.egg.size,
      worship: r.worship.size
    };
  }

  function ensureBookVotes(book) {
    if (!book.votes) {
      book.votes = { happy: new Set(), cry: new Set() };
    }
    return book.votes;
  }

  function serializeBookVotes(book) {
    const v = ensureBookVotes(book);
    return { happy: v.happy.size, cry: v.cry.size };
  }

  function getMyBookVote(book, uid) {
    const v = ensureBookVotes(book);
    if (v.happy.has(uid)) return 'happy';
    if (v.cry.has(uid)) return 'cry';
    return '';
  }

  function reactRevealPage(room, uid, { bookId, stepIndex, reaction = 'like' } = {}) {
    const r = room?.relay;
    if (!r || r.stage !== 'RELAY_REVEAL') return { error: '仅复盘阶段可互动' };
    if (!participated(room, uid)) return { error: '仅本局玩家可以复盘' };
    const cleanReaction = VALID_REACTIONS.has(String(reaction || 'like')) ? String(reaction || 'like') : 'like';
    const book = bookId ? r.books.find(b => b.bookId === bookId) : r.books[r.revealCursor?.bookIdx || 0];
    if (!book) return { error: '画册不存在' };
    const page = stepIndex !== undefined
      ? book.pages.find(pg => pg.stepIndex === Number(stepIndex))
      : book.pages.find(pg => pg.type === 'draw');
    if (!page) return { error: '画页不存在' };

    const map = ensurePageReactions(page);
    const bucket = map[cleanReaction];
    let active = false;
    if (bucket.has(uid)) {
      bucket.delete(uid);
      active = false;
    } else {
      bucket.add(uid);
      active = true;
    }

    const reactions = serializePageReactions(page);
    const actor = room.players.get(uid);
    broadcaster.toRoom(room.roomId, {
      type: 'RELAY_PAGE_REACTED',
      data: {
        bookId: book.bookId,
        stepIndex: page.stepIndex,
        reaction: cleanReaction,
        active,
        reactions,
        uid,
        userName: actor ? actor.userName : '玩家'
      }
    });
    if (cleanReaction === 'like') {
      broadcaster.toRoom(room.roomId, {
        type: 'RELAY_PAGE_LIKED',
        data: { bookId: book.bookId, stepIndex: page.stepIndex, likesCount: page.likes.size, uid }
      });
    }
    return { ok: true, bookId: book.bookId, stepIndex: page.stepIndex, reaction: cleanReaction, active, reactions, likesCount: page.likes.size };
  }

  function likeRevealPage(room, uid, payload = {}) {
    return reactRevealPage(room, uid, { ...payload, reaction: 'like' });
  }

  function voteRevealBook(room, uid, { bookId, vote = 'happy' } = {}) {
    const r = room?.relay;
    if (!r || r.stage !== 'RELAY_REVEAL') return { error: '仅复盘阶段可投票' };
    if (!participated(room, uid)) return { error: '仅本局玩家可以复盘' };
    const cleanVote = VALID_VOTES.has(String(vote || 'happy')) ? String(vote || 'happy') : 'happy';
    const book = bookId ? r.books.find(b => b.bookId === bookId) : r.books[r.revealCursor?.bookIdx || 0];
    if (!book) return { error: '画册不存在' };

    const v = ensureBookVotes(book);
    v.happy.delete(uid);
    v.cry.delete(uid);
    v[cleanVote].add(uid);

    const votes = serializeBookVotes(book);
    const actor = room.players.get(uid);
    broadcaster.toRoom(room.roomId, {
      type: 'RELAY_BOOK_VOTED',
      data: {
        bookId: book.bookId,
        vote: cleanVote,
        votes,
        uid,
        userName: actor ? actor.userName : '玩家'
      }
    });
    return { ok: true, bookId: book.bookId, vote: cleanVote, votes };
  }

  function saveRevealPageToGallery(room, uid, { bookId, stepIndex, favorite = true } = {}) {
    const r = room?.relay;
    if (!r || r.stage !== 'RELAY_REVEAL') return { error: '仅复盘阶段可收藏画作' };
    if (!participated(room, uid)) return { error: '仅本局玩家可以复盘' };
    const book = r.books.find(b => b.bookId === bookId);
    if (!book) return { error: '画册不存在' };
    const page = book.pages.find(pg => pg.stepIndex === Number(stepIndex) && pg.type === 'draw');
    if (!page) return { error: '该页不是画作，无法收藏' };
    if (!page.strokes?.length) return { error: '本轮未提交画作，无法收藏' };
    try {
      return persistRelayFavorite(room, uid, book, page, favorite);
    } catch (error) {
      if (error.code !== 'ERR_SQLITE_ERROR') throw error;
      return { error: '收藏暂时无法保存，请稍后重试' };
    }
  }

  function persistRelayFavorite(room, uid, book, page, favorite) {
    const r = room.relay;
    if (page.savedPaintId) {
      if (favorite !== false) db.shareRelayArchive(page.savedPaintId, room.roomId, uid);
      const saved = db.setPaintingFavorite(page.savedPaintId, uid, favorite !== false);
      if (!saved) return { error: '画作已移除或不可见' };
      return { ok: true, paintId: saved.isFavorite ? saved.paintId : '', alreadySaved: !saved.changed };
    }
    if (favorite === false) return { ok: true, paintId: '' };

    const prevPage = book.pages.find(pg => pg.stepIndex === page.stepIndex - 1);
    const wordName = (prevPage && prevPage.text) || '绘画接龙大作';
    // 复盘期间房间已经开放候场。按开局席位辨认作者，只与仍在房内的本局真人共享。
    const humanUids = r.playerOrder.filter(id => room.players.has(id));
    const ownerUid = humanUids.length ? `,${humanUids.join(',')},` : '';

    const saved = db.archiveAndFavorite({
      roomId: room.roomId,
      painterUid: page.authorUid,
      painterName: page.authorName,
      wordName,
      strokes: page.strokes || [],
      ownerUid
    }, uid);
    page.savedPaintId = saved.paintId;
    return { ok: true, paintId: saved.paintId };
  }

  return {
    setBroadcaster,
    clearRelayTimers,
    handlePlayerLeft,
    revealLeaderId,
    startRelayGame,
    buildRelayStateForUser,
    refreshWord,
    submitPrompt,
    submitDraw,
    submitGuess,
    navigateReveal,
    likeRevealPage,
    reactRevealPage,
    voteRevealBook,
    saveRevealPageToGallery
  };
}
