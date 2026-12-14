import {
  REPEATABLE_ORDER_TEMPLATES,
  SHOP_CATALOG,
  SHOP_LEVELS,
  STORY_CHAPTERS,
  STORY_NPCS,
  STORY_ORDERS
} from "./story-catalog.js";

/**
 * Phase 3《小陶屋物语》纯逻辑经营状态机与离线客观评分引擎。
 * 不依赖 DOM / Three.js，支持 100% Node 单测与本地存档。
 */

export const TYCOON_SCHEMA_VERSION = 1;

const SEG = 22;
function interpKeys(keys) {
  const out = [];
  for (let i = 0; i < SEG; i++) {
    const t = i / (SEG - 1);
    let a = keys[0];
    let b = keys[keys.length - 1];
    for (let k = 0; k < keys.length - 1; k++) {
      if (t >= keys[k][0] && t <= keys[k + 1][0]) {
        a = keys[k];
        b = keys[k + 1];
        break;
      }
    }
    const span = (b[0] - a[0]) || 1;
    let u = Math.min(1, Math.max(0, (t - a[0]) / span));
    u = u * u * (3 - 2 * u);
    out.push(a[1] + (b[1] - a[1]) * u);
  }
  return out;
}

const SHAPE_TEMPLATES = {
  bowl: interpKeys([[0, 0.55], [0.15, 0.78], [0.4, 1.22], [0.7, 1.66], [1, 1.98]]),
  cup: interpKeys([[0, 0.80], [0.2, 0.92], [0.5, 1.03], [0.8, 1.11], [1, 1.18]]),
  vase: interpKeys([[0, 0.80], [0.12, 0.97], [0.3, 1.36], [0.48, 1.60], [0.62, 1.24], [0.78, 0.62], [0.9, 0.60], [1, 0.88]])
};

const KIND_TO_SHAPE = {
  碗: "bowl",
  杯: "cup",
  杯子: "cup",
  花瓶: "vase",
  bowl: "bowl",
  cup: "cup",
  vase: "vase"
};
const SHAPE_LABEL = { bowl: "碗", cup: "杯子", vase: "花瓶" };

function pieceId(id) {
  return (typeof id === "string" || Number.isFinite(id)) ? String(id).trim() : "";
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function hexToRgb(hex) {
  // A piece stores finish.fired as 0xRRGGBB, the public catalog as #rrggbb.
  let n = hex;
  if (typeof hex === "string") {
    const clean = hex.trim().replace(/^#/, "");
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
    n = parseInt(clean, 16);
  }
  if (!Number.isInteger(n) || n < 0 || n > 0xffffff) return null;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function colorSimilarity(a, b) {
  const dist = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  // 最大 RGB 距离 ≈ 441.67
  return clamp(Math.round(100 - (dist / 260) * 100), 18, 100);
}

function stabilityOf(value, fallback = 88) {
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  return Number.isFinite(n) ? clamp(Math.round(n), 0, 100) : fallback;
}

function hasDecoration(piece) {
  const patterned = item => typeof item?.pattern === "string" && !!item.pattern.trim();
  if (Array.isArray(piece.decorLayers) && piece.decorLayers.some(patterned)) return true;
  return Array.isArray(piece.paintStrokes) && piece.paintStrokes.some(stroke => {
    if (stroke?.type === "stamp") return patterned(stroke);
    // A single dab is a visible mark. U can exceed 1 across the UV seam.
    return stroke?.type === "brush" && Array.isArray(stroke.pts)
      && stroke.pts.some(p => Number.isFinite(p?.u) && Number.isFinite(p?.v));
  });
}

export function computeShopLevel(reputation) {
  const rep = Math.max(0, Number(reputation) || 0);
  let cur = SHOP_LEVELS[0];
  for (const lv of SHOP_LEVELS) {
    if (rep >= lv.minRep) cur = lv;
  }
  return cur;
}

export function computeCurrentChapter(completedMainlineIds) {
  const count = Array.isArray(completedMainlineIds) ? completedMainlineIds.length : 0;
  let cur = STORY_CHAPTERS[0];
  for (const ch of STORY_CHAPTERS) {
    if (count >= ch.requiredCompleted) cur = ch;
  }
  return cur;
}

export function createInitialTycoonState(now = Date.now()) {
  const firstOrder = STORY_ORDERS[0];
  return {
    version: TYCOON_SCHEMA_VERSION,
    coins: 80,
    reputation: 0,
    completedOrderIds: [],
    deliveredPieceIds: [],
    completedMainlineIds: [],
    deliveriesCount: 0,
    repeatableSeq: 0,
    activeOrder: null,
    waitingOrder: cloneOrder(firstOrder),
    npcAffinity: {
      grandma_lin: 1,
      miss_hanami: 0,
      xiaoman: 0,
      luchuan: 0,
      azhe: 0,
      kazama: 0
    },
    unlockedItems: [],
    letters: [],
    pedestalPieces: [null, null, null],
    room3CabinetPieces: [null, null, null, null],
    updatedAt: now
  };
}

function cloneOrder(order) {
  if (!order) return null;
  return JSON.parse(JSON.stringify(order));
}

export function normalizeTycoonState(raw) {
  const base = createInitialTycoonState(Date.now());
  if (!raw || typeof raw !== "object") return base;

  const completedMainlineIds = Array.isArray(raw.completedMainlineIds)
    ? [...new Set(raw.completedMainlineIds.map(String))]
    : [];
  const completedOrderIds = Array.isArray(raw.completedOrderIds)
    ? [...new Set(raw.completedOrderIds.map(String))]
    : completedMainlineIds.slice();
  // Older saves never recorded which piece was handed over. Keep their
  // collection available instead of guessing from names or showcase slots.
  const deliveredPieceIds = Array.isArray(raw.deliveredPieceIds)
    ? [...new Set(raw.deliveredPieceIds.map(pieceId).filter(Boolean))]
    : [];
  const unlockedItems = Array.isArray(raw.unlockedItems)
    ? [...new Set(raw.unlockedItems.map(String))]
    : [];

  const npcAffinity = { ...base.npcAffinity };
  if (raw.npcAffinity && typeof raw.npcAffinity === "object") {
    for (const npcId of Object.keys(STORY_NPCS)) {
      const val = Number(raw.npcAffinity[npcId]);
      if (Number.isFinite(val)) npcAffinity[npcId] = clamp(Math.round(val), 0, 5);
    }
  }

  const letters = Array.isArray(raw.letters)
    ? raw.letters.filter((l) => l && l.id && l.title).slice(-40).map((l) => ({
        id: String(l.id),
        npcId: String(l.npcId || "grandma_lin"),
        title: String(l.title),
        body: String(l.body || ""),
        signOff: String(l.signOff || ""),
        read: !!l.read,
        receivedAt: Number(l.receivedAt) || Date.now()
      }))
    : [];

  const pedestalPieces = [0, 1, 2].map((i) => {
    const v = Array.isArray(raw.pedestalPieces) ? raw.pedestalPieces[i] : null;
    return v && typeof v === "object" && Array.isArray(v.profile) ? v : null;
  });

  const room3CabinetPieces = [0, 1, 2, 3].map((i) => {
    const v = Array.isArray(raw.room3CabinetPieces) ? raw.room3CabinetPieces[i] : null;
    return v && typeof v === "object" && Array.isArray(v.profile) ? v : null;
  });

  const state = {
    version: TYCOON_SCHEMA_VERSION,
    coins: Math.max(0, Math.round(Number(raw.coins) || 0)),
    reputation: Math.max(0, Math.round(Number(raw.reputation) || 0)),
    completedOrderIds,
    deliveredPieceIds,
    completedMainlineIds,
    deliveriesCount: Math.max(0, Math.round(Number(raw.deliveriesCount) || completedOrderIds.length)),
    repeatableSeq: Math.max(0, Math.round(Number(raw.repeatableSeq) || 0)),
    activeOrder: raw.activeOrder && raw.activeOrder.id ? cloneOrder(raw.activeOrder) : null,
    waitingOrder: raw.waitingOrder && raw.waitingOrder.id ? cloneOrder(raw.waitingOrder) : null,
    npcAffinity,
    unlockedItems,
    letters,
    pedestalPieces,
    room3CabinetPieces,
    updatedAt: Number(raw.updatedAt) || Date.now()
  };

  if (!state.activeOrder && !state.waitingOrder) {
    state.waitingOrder = getNextAvailableOrder(state);
  }
  return state;
}

export function getNextAvailableOrder(state) {
  const doneMainline = new Set(state.completedMainlineIds || []);
  const nextMainline = STORY_ORDERS.find((o) => !doneMainline.has(o.id));
  if (nextMainline) return cloneOrder(nextMainline);

  // 主线全通后生成无限常客返单
  const seq = (state.repeatableSeq || 0);
  const tpl = REPEATABLE_ORDER_TEMPLATES[seq % REPEATABLE_ORDER_TEMPLATES.length];
  return {
    id: `repeat_${seq + 1}_${tpl.npcId}`,
    chapter: 3,
    npcId: tpl.npcId,
    isMainline: false,
    dispatchMode: tpl.dispatchMode || (tpl.referenceImage ? "both" : "text"),
    title: tpl.title,
    greeting: tpl.greeting,
    requestText: tpl.requestText,
    referenceImage: tpl.referenceImage ? { ...tpl.referenceImage } : null,
    requirements: {
      targetShape: tpl.targetShape,
      shapeLabel: tpl.shapeLabel,
      preferredGlazes: tpl.preferredGlazes.slice(),
      preferredGlazeNames: tpl.preferredGlazeNames.slice(),
      preferredHexes: tpl.preferredHexes.slice(),
      requireDecor: !!tpl.requireDecor,
      decorHint: tpl.decorHint,
      minStability: 72
    },
    rewardCoins: tpl.rewardCoins,
    rewardRep: tpl.rewardRep,
    rewardAffinity: 1,
    reactions: {
      S: "不愧是小陶屋出品，这只成品超出我的预期，太喜欢了！",
      A: "釉色和器型都很称心，谢谢店主认真烧制！",
      B: "挺实用的手作好器，回家就安排用上。",
      C: "很有手作的独特个性，期待下次再来看看新品！"
    },
    letter: null
  };
}

// Old saves contain a copy of the original script. Keep their agreed terms,
// but use the current dialogue and the actual fired finish for new replies.
function customerText(order, piece, catalog, grade) {
  const script = STORY_ORDERS.find(entry=>entry.id===order?.id) || order;
  const text = grade ? script?.reactions?.[grade] : script?.letter?.body;
  const glaze = piece.finish?.name || catalog?.[piece.glaze]?.name || "";
  const vessel = String(glaze) + (piece.kind || order?.requirements?.shapeLabel || "陶器");
  return String(text || "").replaceAll("{器物}", () => vessel);
}

/**
 * 客观评分引擎（100% 本地离线可运行）：
 * - 器型匹配（35%）：22 圈归一化轮廓均方误差 + 分类加成
 * - 釉色匹配（30%）：命中目标釉色库得 100，否则按与目标色域最近 RGB 距离折算
 * - 纹样彩绘（20%）：一笔、一枚章或一层纹样均可，不按点击次数累加
 * - 烧制火候（15%）：成品塑形稳定性 stability，低于建议值时仍可交付，最高 A
 */
export function evaluateOrderDelivery(order, pieceSnapshot, glazeCatalog = {}) {
  const req = (order && order.requirements) || {};
  const piece = pieceSnapshot || {};

  // 1) 器型分 (0..100)
  let shapeScore = 72;
  const tpl = SHAPE_TEMPLATES[req.targetShape];
  if (tpl && Array.isArray(piece.profile) && piece.profile.length === SEG && piece.profile.every(Number.isFinite)) {
    let mse = 0;
    for (let i = 0; i < SEG; i++) {
      const diff = piece.profile[i] - tpl[i];
      mse += diff * diff;
    }
    const rmse = Math.sqrt(mse / SEG);
    shapeScore = clamp(Math.round(100 - rmse * 76), 28, 100);
    const pieceShape = KIND_TO_SHAPE[piece.kind] || "";
    if (pieceShape && pieceShape === req.targetShape) {
      shapeScore = clamp(shapeScore + 10, 0, 100);
    }
  } else if (KIND_TO_SHAPE[piece.kind] === req.targetShape) {
    shapeScore = 88;
  }

  // 2) 釉色分 (0..100)
  const pieceGlaze = String(piece.glaze || "").trim();
  const prefGlazes = Array.isArray(req.preferredGlazes) ? req.preferredGlazes : [];
  const preferredGlaze = !!pieceGlaze && prefGlazes.some(id =>
    id === pieceGlaze || glazeCatalog?.[id]?.name === pieceGlaze);
  let glazeScore = preferredGlaze ? 100 : 35;
  if (!preferredGlaze) {
    const info = glazeCatalog?.[pieceGlaze];
    const actual = hexToRgb(piece.finish?.fired) || hexToRgb(piece.glazeHex)
      || hexToRgb(info?.fired) || hexToRgb(info?.wet);
    // Some orders name more glazes than the four dots shown on the card.
    const targets = [
      ...(Array.isArray(req.preferredHexes) ? req.preferredHexes : []),
      ...prefGlazes.map(id => glazeCatalog?.[id]?.fired)
    ].map(hexToRgb).filter(Boolean);
    if (actual && targets.length) glazeScore = Math.max(...targets.map(rgb => colorSimilarity(actual, rgb)));
  }

  const hasDecor = hasDecoration(piece);
  const decorScore = hasDecor ? 100 : (req.requireDecor ? 0 : 88);
  const stability = stabilityOf(piece.stability);
  const minStability = stabilityOf(req.minStability, 0);

  const weighted = Math.round(
    shapeScore * 0.35 +
    glazeScore * 0.30 +
    decorScore * 0.20 +
    stability * 0.15
  );
  const totalScore = stability < minStability ? Math.min(85, weighted) : weighted;

  let grade = "C";
  let multiplier = 0.65;
  if (totalScore >= 86) {
    grade = "S";
    multiplier = 1.35;
  } else if (totalScore >= 72) {
    grade = "A";
    multiplier = 1.1;
  } else if (totalScore >= 56) {
    grade = "B";
    multiplier = 0.9;
  }

  return {
    totalScore,
    grade,
    multiplier,
    preferredGlaze, hasDecor, stability, minStability,
    breakdown: {
      shape: shapeScore,
      glaze: glazeScore,
      decor: decorScore,
      craft: stability
    },
    reaction: customerText(order, piece, glazeCatalog, grade) || "谢谢店主用心制作，这只陶器很温暖！"
  };
}

export function acceptOrder(state, order = null, now = Date.now()) {
  const next = normalizeTycoonState(state);
  const chosen = order ? cloneOrder(order) : (next.waitingOrder ? cloneOrder(next.waitingOrder) : getNextAvailableOrder(next));
  if (!chosen) return next;
  next.activeOrder = chosen;
  next.waitingOrder = null;
  next.updatedAt = now;
  return next;
}

export function abandonActiveOrder(state, now = Date.now()) {
  const next = normalizeTycoonState(state);
  if (!next.activeOrder) return next;
  next.waitingOrder = cloneOrder(next.activeOrder);
  next.activeOrder = null;
  next.updatedAt = now;
  return next;
}

// Both the preview and checkout use the fired kind displayed in the collection.
// A glaze, motif or stability preference affects pay, never eligibility.
export function inspectDelivery(state, piece, glazeCatalog = {}) {
  const order = state?.activeOrder;
  const targetShape = order?.requirements?.targetShape;
  const shapeLabel = SHAPE_LABEL[targetShape] || order?.requirements?.shapeLabel || "";
  const shape = KIND_TO_SHAPE[piece?.kind];
  const pieceShapeLabel = SHAPE_LABEL[shape] || piece?.kind || "";
  const matched = !!shape && shape === targetShape;
  const id = pieceId(piece?.id);
  const delivered = !!id && Array.isArray(state?.deliveredPieceIds)
    && state.deliveredPieceIds.some(stored => pieceId(stored) === id);
  let reason = "";
  if (delivered) reason = "这件作品已交付，可继续收藏和展出。";
  else if (!order) reason = "当前没有进行中的顾客委托。";
  else if (!id) reason = "请先选择一件已烧成的作品。";
  else if (!matched) reason = "这份委托需要" + shapeLabel + "，请换一件作品。";
  const allowed = !reason;
  const score = evaluateOrderDelivery(order, piece, glazeCatalog);
  const levelBonus = computeShopLevel(state?.reputation).level >= 2 ? 1.1 : 1;
  const hearts = state?.npcAffinity?.[order?.npcId] ?? 0;
  return {
    allowed, reason, delivered, matched, shapeLabel, pieceShapeLabel, ...score,
    coinsEarned: allowed ? Math.max(20, Math.round((order.rewardCoins || 100) * score.multiplier * levelBonus)) : 0,
    repEarned: allowed ? Math.max(10, Math.round((order.rewardRep || 40) * score.multiplier)) : 0,
    affinityGain: allowed && score.grade !== "C" ? Math.min(5 - hearts, order.rewardAffinity || 1) : 0
  };
}

export function deliverOrderPiece(state, pieceSnapshot, glazeCatalog = {}, now = Date.now()) {
  const next = normalizeTycoonState(state);
  const order = next.activeOrder;
  const quote = inspectDelivery(next, pieceSnapshot, glazeCatalog);
  if (!quote.allowed) return { ok: false, error: quote.reason, state: next };
  const prevLevel = computeShopLevel(next.reputation).level;
  const prevChapter = computeCurrentChapter(next.completedMainlineIds).chapter;
  const { coinsEarned, repEarned, affinityGain: affGain } = quote;

  next.coins += coinsEarned;
  next.reputation += repEarned;
  next.deliveriesCount += 1;
  next.deliveredPieceIds.push(pieceId(pieceSnapshot.id));
  if (!next.completedOrderIds.includes(order.id)) next.completedOrderIds.push(order.id);
  if (order.isMainline && !next.completedMainlineIds.includes(order.id)) {
    next.completedMainlineIds.push(order.id);
  }
  if (!order.isMainline) {
    next.repeatableSeq += 1;
  }

  const npcId = order.npcId;
  if (npcId && Object.hasOwn(next.npcAffinity, npcId)) {
    next.npcAffinity[npcId] = clamp((next.npcAffinity[npcId] || 0) + affGain, 0, 5);
  }

  let newLetter = null;
  if (order.letter && !next.letters.some((l) => l.id === order.letter.id)) {
    newLetter = {
      id: order.letter.id,
      npcId,
      title: order.letter.title,
      body: customerText(order, pieceSnapshot, glazeCatalog),
      signOff: order.letter.signOff,
      read: false,
      receivedAt: now
    };
    next.letters.unshift(newLetter);
  }

  next.activeOrder = null;
  next.waitingOrder = getNextAvailableOrder(next);
  next.updatedAt = now;

  const newLevelInfo = computeShopLevel(next.reputation);
  const newChapterInfo = computeCurrentChapter(next.completedMainlineIds);

  return {
    ok: true,
    state: next,
    result: {
      order,
      pieceName: pieceSnapshot?.name || "手作陶艺",
      ...quote,
      leveledUp: newLevelInfo.level > prevLevel ? newLevelInfo : null,
      chapterAdvanced: newChapterInfo.chapter > prevChapter ? newChapterInfo : null,
      newLetter
    }
  };
}

export function purchaseShopItem(state, itemId, now = Date.now()) {
  const next = normalizeTycoonState(state);
  const item = SHOP_CATALOG.find((it) => it.id === itemId);
  if (!item) return { ok: false, error: "未找到该商店商品。", state: next };
  if (next.unlockedItems.includes(item.id)) {
    return { ok: false, error: "该物品已解锁，无需重复购买。", state: next };
  }
  const shopLevel = computeShopLevel(next.reputation).level;
  if (shopLevel < item.minLevel) {
    return { ok: false, error: `需要店铺声望达到 Lv.${item.minLevel} 才能解锁「${item.name}」。`, state: next };
  }
  if (next.coins < item.price) {
    return { ok: false, error: `陶币不足（还差 ${item.price - next.coins} 陶币）。`, state: next };
  }
  next.coins -= item.price;
  next.unlockedItems.push(item.id);
  next.updatedAt = now;
  return { ok: true, item, state: next };
}

export function isUnlockableItemOwned(state, kind, targetId) {
  const item = SHOP_CATALOG.find((it) => it.kind === kind && it.targetId === targetId);
  if (!item) return true; // 非锁定项默认可用
  return Array.isArray(state?.unlockedItems) && state.unlockedItems.includes(item.id);
}

// Shop snapshots cap the number of strokes. Prefer the full original if it
// is still in the current account's collection, keeping the saved fallback.
export function showcaseSource(snapshot, collection) {
  if (snapshot?.id == null) return snapshot;
  return collection.find(p => String(p.id) === String(snapshot.id)) || snapshot;
}

export function serializePieceForShowcase(piece) {
  if (!piece || !Array.isArray(piece.profile)) return null;
  return {
    id: piece.id,
    name: piece.name || "自制佳作",
    createdAt: piece.createdAt || null,
    dedication: piece.dedication || "",
    finish: piece.finish ? { ...piece.finish } : undefined,
    glazeHex: piece.glazeHex,
    glaze: piece.glaze || "celadon",
    kind: piece.kind || "花瓶",
    profile: piece.profile.slice(0, SEG),
    heightFactor: Number(piece.heightFactor) || 1,
    openDepth: piece.openDepth === 0 ? 0 : Number(piece.openDepth) || 0.4,
    stability: stabilityOf(piece.stability),
    top: piece.top || "",
    belly: piece.belly || "",
    baseCoat: piece.baseCoat || null,
    decorLayers: Array.isArray(piece.decorLayers) ? piece.decorLayers.slice(0, 12) : [],
    paintStrokes: Array.isArray(piece.paintStrokes) ? piece.paintStrokes.slice(0, 60) : []
  };
}

export function assignPedestalPiece(state, slotIdx, piece, now = Date.now()) {
  const next = normalizeTycoonState(state);
  const idx = Number(slotIdx);
  if (!Number.isInteger(idx) || idx < 0 || idx > 2) {
    return { ok: false, error: "无效展台编号。", state: next };
  }
  const lv = computeShopLevel(next.reputation);
  if (idx >= lv.pedestalSlotsUnlocked) {
    return { ok: false, error: `展台 ${idx + 1} 需要店铺达到 Lv.2 后开放策展。`, state: next };
  }
  next.pedestalPieces[idx] = piece ? serializePieceForShowcase(piece) : null;
  next.updatedAt = now;
  return { ok: true, state: next };
}

export function assignRoom3CabinetPiece(state, slotIdx, piece, now = Date.now()) {
  const next = normalizeTycoonState(state);
  const idx = Number(slotIdx);
  if (!Number.isInteger(idx) || idx < 0 || idx > 3) {
    return { ok: false, error: "无效雅藏阁展柜编号。", state: next };
  }
  if (!next.unlockedItems.includes("room3_gallery")) {
    return { ok: false, error: "请先在「小店升级」中开启三期「雅藏阁」。", state: next };
  }
  next.room3CabinetPieces[idx] = piece ? serializePieceForShowcase(piece) : null;
  next.updatedAt = now;
  return { ok: true, state: next };
}

export function markLetterRead(state, letterId, now = Date.now()) {
  const next = normalizeTycoonState(state);
  let changed = false;
  next.letters.forEach((l) => {
    if (l.id === letterId && !l.read) {
      l.read = true;
      changed = true;
    }
  });
  if (changed) next.updatedAt = now;
  return next;
}

export function getUnreadLetterCount(state) {
  return (state?.letters || []).filter((l) => !l.read).length;
}
