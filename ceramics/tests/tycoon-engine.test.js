import test from "node:test";
import assert from "node:assert/strict";
import {
  acceptOrder,
  assignPedestalPiece,
  assignRoom3CabinetPiece,
  computeCurrentChapter,
  computeShopLevel,
  createInitialTycoonState,
  deliverOrderPiece,
  evaluateOrderDelivery,
  getUnreadLetterCount,
  inspectDelivery,
  isUnlockableItemOwned,
  markLetterRead,
  normalizeTycoonState,
  serializePieceForShowcase,
  purchaseShopItem
} from "../src/modes/tycoon-engine.js";
import { STORY_ORDERS } from "../src/modes/story-catalog.js";
import { getOrderDispatchMode, renderOrderReferenceSvg } from "../src/modes/order-reference-svg.js";

function makeBowlProfile() {
  const out = [];
  for (let i = 0; i < 22; i++) {
    const t = i / 21;
    out.push(0.55 + t * 1.43);
  }
  return out;
}

test("objective evaluator grades matching bowl+celadon high (S) and mismatched piece lower", () => {
  const order = STORY_ORDERS[0]; // 林婆婆青瓷碗
  const goodPiece = {
    id: 101,
    name: "青瓷碗",
    glaze: "celadon",
    kind: "碗",
    profile: makeBowlProfile(),
    heightFactor: 1,
    openDepth: 0.6,
    stability: 95,
    decorLayers: [],
    paintStrokes: [{ type: "stamp", pattern: "wave", color: "#2f5d8a", size: 16, u: 0.2, v: 0.5 }]
  };
  const goodRes = evaluateOrderDelivery(order, goodPiece);
  assert.equal(goodRes.grade, "S");
  assert.ok(goodRes.totalScore >= 86);
  assert.equal(goodRes.breakdown.glaze, 100);

  const poorPiece = {
    id: 102,
    name: "天目黑花瓶",
    glaze: "tenmoku",
    kind: "花瓶",
    profile: new Array(22).fill(0.45),
    stability: 45,
    decorLayers: [],
    paintStrokes: []
  };
  const poorRes = evaluateOrderDelivery(order, poorPiece, { tenmoku: { fired: "#241c16" } });
  assert.ok(poorRes.totalScore < goodRes.totalScore);
  assert.ok(["B", "C"].includes(poorRes.grade));
});

test("delivering mainline orders awards coins, reputation, affinity, letters, and advances chapters", () => {
  let state = createInitialTycoonState(1000);
  assert.equal(state.waitingOrder.id, STORY_ORDERS[0].id);
  state = acceptOrder(state, null, 1001);
  assert.equal(state.activeOrder.id, STORY_ORDERS[0].id);

  const piece = {
    id: 1,
    name: "青瓷碗",
    glaze: "celadon",
    kind: "碗",
    profile: makeBowlProfile(),
    stability: 94,
    paintStrokes: [{ type: "brush", color: "#fff", size: 10, pts: [{ u: 0.1, v: 0.5 }, { u: 0.3, v: 0.5 }] }]
  };
  const delivery = deliverOrderPiece(state, piece, {}, 2000);
  assert.equal(delivery.ok, true);
  state = delivery.state;
  assert.ok(delivery.result.coinsEarned > 100);
  assert.ok(delivery.result.repEarned > 50);
  assert.equal(state.completedMainlineIds.length, 1);
  assert.equal(getUnreadLetterCount(state), 1);
  assert.equal(state.waitingOrder.id, STORY_ORDERS[1].id);

  state = markLetterRead(state, delivery.result.newLetter.id, 2100);
  assert.equal(getUnreadLetterCount(state), 0);

  // Advance through 2 more mainline orders -> Chapter 2 unlocks
  for (let i = 1; i <= 2; i++) {
    state = acceptOrder(state, null, 3000 + i);
    const res = deliverOrderPiece(state, { ...piece, id: i + 10, kind: STORY_ORDERS[i].requirements.shapeLabel }, {}, 3100 + i);
    assert.ok(res.ok);
    state = res.state;
  }
  assert.equal(computeCurrentChapter(state.completedMainlineIds).chapter, 2);
});

test("a customer keeps the commission open until offered a fired piece of the requested kind", () => {
  const state = acceptOrder(createInitialTycoonState(1), null, 2);
  for (const piece of [null, {}, { id: 2, kind: "泥团" }, { id: 3, kind: "杯子" }, { kind: "碗" }]) {
    const result = deliverOrderPiece(state, piece, {}, 3);
    assert.equal(result.ok, false);
    assert.deepEqual(result.state, state);
    assert.ok(result.error);
  }
  const delivered = deliverOrderPiece(state, { id: 22, kind: "碗", glaze: "tenmoku", stability: 0 });
  assert.ok(delivered.ok);
  assert.equal(delivered.state.deliveriesCount, 1);
  assert.equal(delivered.state.letters.length, 1);
});

test("one piece earns only one payment, with its display, photo data and prior saves intact", () => {
  const piece = Object.freeze({ id: 99, kind: "碗", glaze: "celadon", profile: makeBowlProfile(), onShelf: true });
  const placed = assignPedestalPiece(createInitialTycoonState(10), 0, piece, 20);
  const state = acceptOrder(placed.state, null, 30);
  const quote = inspectDelivery(state, piece);
  assert.equal(quote.allowed, true);
  assert.equal(quote.shapeLabel, "碗");
  const first = deliverOrderPiece(state, piece, {}, 40);
  assert.deepEqual(first.state.deliveredPieceIds, ["99"]);
  assert.deepEqual(state.deliveredPieceIds, []);
  assert.equal(first.state.pedestalPieces[0].id, 99);
  for (const key of ["coinsEarned", "repEarned", "grade", "totalScore", "breakdown"]) {
    assert.deepEqual(first.result[key], quote[key]);
  }
  const second = acceptOrder(normalizeTycoonState(JSON.parse(JSON.stringify(first.state))), STORY_ORDERS[4], 50);
  const renamed = { ...piece, id: "99", name: "改名后" };
  const denied = inspectDelivery(second, renamed);
  assert.ok(denied.delivered && denied.matched && !denied.allowed);
  assert.equal(denied.coinsEarned, 0);
  assert.match(denied.reason, /已交付/);
  const retry = deliverOrderPiece(second, renamed);
  assert.equal(retry.error, denied.reason);
  assert.deepEqual(retry.state, second);
  assert.ok(inspectDelivery(second, { ...piece, id: "100" }).allowed);
});

test("a returning regular at five hearts receives a piece without displaying a phantom affinity gain", () => {
  const state = acceptOrder(createInitialTycoonState());
  state.npcAffinity[state.activeOrder.npcId] = 5;
  const piece = { id: 1, kind: "bowl", glaze: "celadon", stability: 100 };
  assert.equal(inspectDelivery(state, piece).affinityGain, 0);
  const outcome = deliverOrderPiece(state, piece);
  assert.ok(outcome.ok);
  assert.equal(outcome.result.affinityGain, 0);
  assert.equal(outcome.state.npcAffinity[state.activeOrder.npcId], 5);
});

test("color scoring follows the saved fired glaze, including black and a later custom color change", () => {
  const order = STORY_ORDERS[0];
  const catalog = {
    custom: { name: "自定义釉", fired: "#ffffff" },
    celadon: { name: "青瓷", fired: 0x64907a },
    ruyao: { name: "天青汝窑", fired: "#769fa3" }
  };
  const custom = { kind: "碗", glaze: "custom", finish: { fired: 0x64907a } };
  const score = piece => evaluateOrderDelivery(order, piece, catalog);
  assert.equal(score(custom).breakdown.glaze, 100);
  assert.equal(score(custom).preferredGlaze, false);
  assert.equal(score({ ...custom, finish: { fired: 0x769fa3 } }).breakdown.glaze, 100);
  assert.equal(score({ ...custom, finish: { fired: 0 } }).breakdown.glaze,
    score({ ...custom, finish: undefined, glazeHex: "#000000" }).breakdown.glaze);
  assert.equal(score({ glaze: "青瓷" }).preferredGlaze, true);
  assert.equal(score({ glaze: "ruyao" }).preferredGlaze, true);
});

test("decor and stability affect the bonus only, with real stamps, seam strokes and legacy layers", () => {
  const state = acceptOrder(createInitialTycoonState(), STORY_ORDERS[1]);
  const piece = { id: 2, kind: "花瓶", glaze: "moon", stability: 100 };
  const check = extra => inspectDelivery(state, { ...piece, ...extra });
  const plain = check({ paintStrokes: [null, {}, { type: "brush", pts: [] }] });
  assert.ok(plain.allowed && !plain.hasDecor);
  assert.notEqual(plain.grade, "S");
  for (const decor of [
    { paintStrokes: [{ type: "stamp", pattern: "flower", u: .1, v: .6 }] },
    { paintStrokes: [{ type: "brush", pts: [{ u: .88, v: .7 }, { u: 1.1, v: .5 }] }] },
    { decorLayers: [{ pattern: "wave", zone: "top" }] }
  ]) {
    const fine = check(decor);
    assert.ok(fine.hasDecor);
    assert.equal(fine.grade, "S");
    assert.ok(fine.coinsEarned > plain.coinsEarned);
    assert.equal(fine.minStability, 65);
    const fragile = check({ ...decor, stability: 64 });
    assert.ok(fragile.allowed);
    assert.ok(fragile.coinsEarned < fine.coinsEarned);
  }
  assert.equal(check({ stability: 0 }).breakdown.craft, 0);
  assert.equal(serializePieceForShowcase({ ...piece, profile: makeBowlProfile(), stability: 0 }).stability, 0);
  for (const stability of [NaN, Infinity, "坏值", undefined]) {
    const score = check({ stability });
    assert.ok(Number.isFinite(score.totalScore) && Number.isFinite(score.coinsEarned));
  }
});

test("the nine story orders and a repeat customer work with free glazes, including level bonuses", () => {
  let state = createInitialTycoonState(1);
  const freeGlazes = ["celadon", "moon", "sky", "tenmoku", "coral", "ginger", "celadon", "moon", "peacock"];
  const profiles = {
    bowl: makeBowlProfile(),
    cup: Array.from({ length: 22 }, (_, i) => .8 + .38 * i / 21),
    vase: [.8, .9, .97, 1, 1.1, 1.23, 1.36, 1.4, 1.47, 1.53, 1.6, 1.53, 1.4, 1.24, 1.1, .87, .7, .62, .6, .6, .71, .88]
  };
  for (const [i, order] of STORY_ORDERS.entries()) {
    assert.equal(state.waitingOrder.id, order.id);
    state = acceptOrder(state);
    const req = order.requirements;
    assert.ok(isUnlockableItemOwned(state, "glaze", freeGlazes[i]));
    const piece = {
      id: i + 1, kind: req.shapeLabel, glaze: freeGlazes[i], stability: 100,
      profile: profiles[req.targetShape],
      decorLayers: req.requireDecor ? [{ pattern: "wave" }] : []
    };
    const quote = inspectDelivery(state, piece);
    assert.ok(quote.allowed && quote.preferredGlaze);
    assert.equal(quote.grade, "S");
    const outcome = deliverOrderPiece(state, piece);
    assert.ok(outcome.ok);
    assert.equal(outcome.state.coins, state.coins + quote.coinsEarned);
    assert.equal(outcome.state.reputation, state.reputation + quote.repEarned);
    state = outcome.state;
  }
  assert.equal(state.deliveriesCount, 9);
  assert.equal(state.letters.length, 9);
  assert.equal(computeShopLevel(state.reputation).level, 3);
  assert.ok(purchaseShopItem(state, "room3_gallery").ok);
  assert.equal(state.waitingOrder.isMainline, false);
  state = acceptOrder(state);
  const repeat = { id: 1, kind: state.activeOrder.requirements.shapeLabel, glaze: "celadon" };
  assert.equal(deliverOrderPiece(state, repeat).ok, false);
  assert.equal(deliverOrderPiece(state, { ...repeat, id: 10 }).state.repeatableSeq, 1);
});

test("shop purchases enforce coins & shop level and unlock master glazes, stamps, and Lv.3 gallery", () => {
  let state = createInitialTycoonState(1000);
  assert.equal(isUnlockableItemOwned(state, "glaze", "ruyao"), false);
  assert.equal(isUnlockableItemOwned(state, "glaze", "celadon"), true);

  // Insufficient coins
  const tooPoor = purchaseShopItem(state, "glaze_ruyao", 1010);
  assert.equal(tooPoor.ok, false);

  // Grant coins and purchase master glaze
  state = normalizeTycoonState({ ...state, coins: 300 });
  const buyGlaze = purchaseShopItem(state, "glaze_ruyao", 1020);
  assert.equal(buyGlaze.ok, true);
  state = buyGlaze.state;
  assert.equal(state.coins, 120);
  assert.equal(isUnlockableItemOwned(state, "glaze", "ruyao"), true);

  // Duplicate purchase blocked
  const dup = purchaseShopItem(state, "glaze_ruyao", 1030);
  assert.equal(dup.ok, false);

  // Lv.3 expansion blocked below Lv.3
  const earlyR3 = purchaseShopItem(normalizeTycoonState({ ...state, coins: 900, reputation: 200 }), "room3_gallery", 1040);
  assert.equal(earlyR3.ok, false);

  // Lv.3 expansion succeeds at rep >= 460 and coins >= 500
  const lv3State = normalizeTycoonState({ ...state, coins: 900, reputation: 480 });
  assert.equal(computeShopLevel(lv3State.reputation).level, 3);
  const buyR3 = purchaseShopItem(lv3State, "room3_gallery", 1050);
  assert.equal(buyR3.ok, true);
  assert.ok(buyR3.state.unlockedItems.includes("room3_gallery"));
});

test("pedestal curation, room3 cabinets, protect higher progress", () => {
  const samplePiece = { id: 77, name: "天青瓶", glaze: "ruyao", kind: "花瓶", profile: makeBowlProfile() };
  let state = createInitialTycoonState(1000);

  // Lv.1 allows pedestal 0, blocks pedestal 1
  assert.equal(assignPedestalPiece(state, 0, samplePiece).ok, true);
  assert.equal(assignPedestalPiece(state, 1, samplePiece).ok, false);

  // Lv.3 + room3_gallery allows cabinet assignment
  state = normalizeTycoonState({ ...state, reputation: 500, unlockedItems: ["room3_gallery"] });
  assert.equal(assignPedestalPiece(state, 2, samplePiece).ok, true);
  const cabRes = assignRoom3CabinetPiece(state, 0, samplePiece);
  assert.equal(cabRes.ok, true);
  assert.equal(cabRes.state.room3CabinetPieces[0].id, 77);

});

test("NPC orders support text-only, image-only, and combined text+image dispatch formats", () => {
  const modes = new Set(STORY_ORDERS.map((o) => getOrderDispatchMode(o)));
  assert.equal(modes.has("text"), true, "catalog includes text-only orders");
  assert.equal(modes.has("image"), true, "catalog includes image-only orders");
  assert.equal(modes.has("both"), true, "catalog includes combined text+image orders");

  const textOrder = STORY_ORDERS.find((o) => getOrderDispatchMode(o) === "text");
  const imgOrder = STORY_ORDERS.find((o) => getOrderDispatchMode(o) === "image");
  const bothOrder = STORY_ORDERS.find((o) => getOrderDispatchMode(o) === "both");

  assert.equal(renderOrderReferenceSvg(textOrder), "");
  assert.ok(renderOrderReferenceSvg(imgOrder).includes("<svg"));
  assert.ok(renderOrderReferenceSvg(bothOrder).includes("<svg"));
});

test("the reply and letter describe the actual finish even for an old active order",()=>{
  const state = acceptOrder(createInitialTycoonState());
  state.activeOrder.reactions.S = "这只青瓷碗";
  state.activeOrder.letter.body = "淡淡的绿光";
  const piece = {
    id: 917, kind:"碗", glaze:"sky", finish:{name:"天蓝",fired:0xa9c8e0},
    name:"薄雾", stability:100, profile:makeBowlProfile()
  };
  const {result} = deliverOrderPiece(state,piece);
  assert.equal(result.grade,"S");
  assert.equal(result.preferredGlaze,false);
  assert.match(result.reaction,/天蓝碗/);
  assert.match(result.newLetter.body,/天蓝碗/);
  assert.doesNotMatch(result.newLetter.body,/青瓷|绿光/);
});
