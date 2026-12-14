import { test } from "node:test";
import { selectDisplayedArt, persistSlots } from "../src/core/pottery-artwork.js";
import { deliveryAvailability, canShowLetter } from "../src/modes/pottery-shop-feedback.js";
import assert from "node:assert/strict";
import { serializePieceForShowcase, showcaseSource } from "../src/modes/tycoon-engine.js";
import { kilnProgress, pieceSurfaceV, shouldReturnToWheel, firedProfile } from "../src/core/pottery-artwork.js";
import { describeArtwork, readArtwork, restoreArtworkSet, chooseShelfSlot, writeArtwork } from "../src/core/pottery-artwork.js";

const blue = { name: "雨水", wet: 0x137fa0, fired: 0x107398, rough: 0.28 };
const red = { name: "晚霞", wet: 0xe76f44, fired: 0xc74e33, rough: 0.32 };
const bowl = {
  id: 1780000000000, name: "晨光", kind: "碗", glaze: "custom", collected: true,
  profile: Array(22).fill(1), dedication: "初夏的礼物", paintStrokes: [{ type: "stamp" }]
};

test("the firing sequence reaches 1280°C, holds, and cools before pickup", () => {
  const first = kilnProgress(-0.1);
  const middle = kilnProgress(0.6);
  const peak = kilnProgress(0.72);
  const cooling = kilnProgress(0.9);
  const last = kilnProgress(1.1);
  assert.equal(first.temperature, 25);
  assert.equal(first.stage, "升温");
  assert.ok(middle.temperature > first.temperature && middle.temperature < peak.temperature);
  assert.equal(peak.temperature, 1280);
  assert.equal(peak.stage, "熔釉");
  assert.equal(cooling.stage, "冷却");
  assert.ok(peak.temperature > cooling.temperature && cooling.temperature > last.temperature);
  assert.equal(last.temperature, 40);
  assert.equal(last.glow, 0);
});

test("the complete painted wall from base to lip survives display and photo meshes", () => {
  // A centre point, 22 outer rings and 3 inner rings form each lathe sector.
  for (const sector of [0, 25, 48]) {
    assert.equal(pieceSurfaceV(sector * 26 + 1, 26, 22), 0);
    assert.equal(pieceSurfaceV(sector * 26 + 12, 26, 22), 11 / 21);
    assert.equal(pieceSurfaceV(sector * 26 + 22, 26, 22), 1);
  }
});

test("the inner wall of a narrow-necked vase follows the clay instead of emerging through the shoulder", () => {
  const profile = [0.8, 1.3, 2, 0.4, 0.32, 0.55, 1.22];
  const { outer, inside } = firedProfile(profile, 3, 1, 3);
  assert.equal(outer.length, (profile.length - 1) * 3 + 1);
  for (let i = 0; i < profile.length; i++) assert.equal(outer[i * 3].x, profile[i]);
  for (const ring of outer.filter(row => row.y > 1.05)) {
    const wall = inside.find(p => p.y === ring.y);
    assert.ok(wall && wall.x > 0 && wall.x < ring.x);
    assert.ok(Math.abs(ring.x - wall.x - 0.15) < 1e-6);
  }
  assert.deepEqual(inside.at(-1), { x: 0, y: 3 - (0.1 + 3 * 0.62) });
  assert.ok(inside.some(p => p.y > 3));
});

test("delivering a new work frees the wheel without disturbing a newer piece, a tray or an ongoing visit", () => {
  const after = { phase: "fired", currentPiece: bowl, delivered: bowl };
  assert.equal(shouldReturnToWheel(after), true);
  assert.equal(shouldReturnToWheel({ ...after, phase: "shape" }), false);
  assert.equal(shouldReturnToWheel({ ...after, delivered: { id: 3 } }), false);
  assert.equal(shouldReturnToWheel({ ...after, carrying: true }), false);
  assert.equal(shouldReturnToWheel({ ...after, viewing: true }), false);
});

test("changing custom glaze never repaints an earlier work, its save or its showroom copy", () => {
  const catalog = { custom: { ...blue } };
  const piece = readArtwork(bowl, catalog);
  Object.assign(catalog.custom, red);
  const saved = JSON.parse(JSON.stringify(writeArtwork(piece)));
  const display = serializePieceForShowcase(piece);
  for (const copy of [piece, readArtwork(saved, catalog), readArtwork(display, {})]) {
    const metadata = describeArtwork(copy);
    assert.equal(metadata.glazeHex, "#107398");
    assert.equal(metadata.glazeName, "雨水");
    assert.equal(metadata.name, "晨光");
    assert.equal(metadata.createdAt, bowl.id);
    assert.equal(metadata.dedication, "初夏的礼物");
  }
  assert.equal(saved.mesh, undefined);
  assert.equal(readArtwork(bowl, catalog).glazeHex, "#c74e33");
});

test("a seventh pot from an old save stays in the collection instead of floating beyond the six shelves", () => {
  const pieces = Array.from({ length: 7 }, (_, i) => ({
    ...bowl, id: bowl.id + i, onShelf: true, collected: i !== 6, isCurrent: i === 6
  }));
  const { collection, currentPiece } = restoreArtworkSet({ v: 2, customGlaze: blue, pieces }, { custom: red }, 6);
  assert.equal(collection.length, 7);
  assert.equal(collection.filter((item) => item.onShelf).length, 6);
  assert.equal(currentPiece, collection.at(-1));
  assert.equal(currentPiece.onShelf, false);
  assert.equal(currentPiece.finish.name, "雨水");
  const shelf = collection.filter((p) => p.onShelf);
  assert.equal(chooseShelfSlot(shelf, 6).ok, false);
  assert.equal(chooseShelfSlot(shelf, 6, "stale-id").ok, false);
  assert.equal(chooseShelfSlot(shelf, 6, String(shelf[3].id)).replace, shelf[3]);
  assert.deepEqual(chooseShelfSlot(shelf.slice(0, 5), 6), { ok: true, replace: null });
});

test("counter and shortcut only accept the finished pot after it reaches the player's hands", () => {
  const activeOrder = { id: "order" };
  const inKiln = { currentPiece: bowl, carryState: "toPickup" };
  assert.equal(deliveryAvailability(activeOrder, inKiln, bowl).allowed, false);
  const pickup = { ...inKiln, carryState: "toShelf", animating: true };
  assert.equal(deliveryAvailability(activeOrder, pickup, bowl).allowed, false);
  const ready = { ...pickup, animating: false };
  assert.deepEqual(deliveryAvailability(activeOrder, ready, bowl), { allowed: true, takeFromTray: true });
  assert.deepEqual(deliveryAvailability(activeOrder, ready, { id: 12 }), { allowed: true, takeFromTray: false });
  assert.equal(deliveryAvailability(null, ready, bowl).allowed, false);
});

test("the new-order letter waits for an unobstructed wheel and is shown only once", () => {
  const free = { waitingOrder: { id: "letter" }, canCraft: true, shown: new Set() };
  assert.equal(canShowLetter(free), true);
  assert.equal(canShowLetter({ ...free, canCraft: false }), false);
  assert.equal(canShowLetter({ ...free, activeOrder: {} }), false);
  assert.equal(canShowLetter({ ...free, shown: new Set(["letter"]) }), false);
});


test("title exhibits the active account's saved art, never overwriting a fresh empty studio or leaking between accounts", () => {
  const saved = { customGlaze: blue, pieces: [bowl] };
  const options = { activeAccount: "guest", account: "guest", saved, includeSaved: true, collection: [] };
  assert.equal(selectDisplayedArt(options)[0].name, "晨光");
  assert.deepEqual(selectDisplayedArt({ ...options, account: "another" }), []);
  assert.deepEqual(selectDisplayedArt({ ...options, started: true }), []);
  assert.deepEqual(selectDisplayedArt({ ...options, includeSaved: false }), []);
  assert.deepEqual(selectDisplayedArt({ ...options, collection: [bowl], started: true, account: "another" }), []);
});

test("saving to a full browser does not claim success or replace the previous slot", () => {
  const slots = [{ savedAt: 3 }, null, null];
  const storage = { setItem() { throw new Error("quota"); } };
  assert.equal(persistSlots(storage, "slots", slots, 0, { savedAt: 4 }), false);
  assert.equal(slots[0].savedAt, 3);
  const writable = { setItem(key, raw) { this.saved = JSON.parse(raw); } };
  assert.equal(persistSlots(writable, "slots", slots, 0, { savedAt: 4 }), true);
  assert.equal(writable.saved[0].savedAt, 4);
  assert.equal(slots[0].savedAt, 4);
});


test("gallery sync reuses the complete local piece rather than invalidating its mesh with a compact shop copy", () => {
  const piece = {...bowl, openDepth:0, paintStrokes:Array.from({length:68},(_,i)=>({x:i}))};
  const snapshot = serializePieceForShowcase(piece);
  assert.equal(showcaseSource(snapshot,[piece]),piece);
  assert.equal(showcaseSource(snapshot,[{...piece,id:521}]),snapshot);
  assert.equal(showcaseSource(null,[piece]),null);
  assert.equal(snapshot.openDepth,0);
});
