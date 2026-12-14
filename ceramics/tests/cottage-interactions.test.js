import assert from "node:assert/strict";
import test from "node:test";

import { getExploreInteraction, KILN_STATION, RIGHT_WALL_PLANT } from "../src/core/cottage-interactions.js";

test("the kiln takes the interaction while carrying clay even if a nearby prop is closer", () => {
  const invoked = [];
  const kiln = { ...KILN_STATION, kind: "kiln", label: "窑炉 · 看看火", action: () => invoked.push("kiln") };
  const plant = { x: 8.6, z: -2.6, radius: 1.6, label: "绿植 · 摇一摇", action: () => invoked.push("plant") };
  const position = { x: 8.6, z: -3.85 };
  const selected = getExploreInteraction([plant, kiln], position, "toKiln");

  assert.equal(selected.label, "把陶放进窑里烧");
  selected.target.action();
  assert.deepEqual(invoked, ["kiln"]);
  assert.equal(getExploreInteraction([plant, kiln], position, "").target, plant);
});

test("the kiln approach is within reach and the relocated plant is separate", () => {
  const kiln = { ...KILN_STATION, kind: "kiln", label: "窑炉 · 看看火" };
  const plant = { ...RIGHT_WALL_PLANT, label: "绿植 · 摇一摇" };
  const interactives = [plant, kiln];
  const walkingStop = { x: KILN_STATION.approach.x - 0.1, z: KILN_STATION.approach.z + 0.1 };
  const kilnDistance = Math.hypot(plant.x - kiln.x, plant.z - kiln.z);

  assert.ok(kilnDistance > kiln.radius + plant.radius);
  assert.equal(getExploreInteraction(interactives, walkingStop, "toPickup")?.label, "取出烧好的陶");
  assert.equal(getExploreInteraction(interactives, { x: 8.4, z: 0 }, "").target, plant);
});

test("the shelf takes the interaction while carrying a fired piece", () => {
  const stringLights = { x: 0, z: -7.3, radius: 3.2, label: "串灯 · 开 / 关" };
  const shelf = { x: 0, z: -7.1, radius: 3, kind: "shelf", label: "展示架 · 看看作品" };
  const interactives = [stringLights, shelf];
  const selected = getExploreInteraction(interactives, { x: 0, z: -4.55 }, "toShelf");

  assert.equal(selected.target, shelf);
  assert.equal(selected.label, "把陶摆上展示架");
  assert.equal(getExploreInteraction(interactives, { x: 0, z: 0 }, "toShelf"), null);
});

test("Room 2 reception counter and waiting NPC customer accept carried fired pottery", () => {
  const counter = {
    x: 14.6, z: 2.75, radius: 2.9, kind: "counter",
    label: "前台接待台 · 查看委托",
    carryLabel: "🎁 交付给林婆婆",
    canDeliverCarry: true
  };
  const pedestal = { x: 14.4, z: 5.4, radius: 2.3, label: "精品展台 1" };
  const selected = getExploreInteraction([pedestal, counter], { x: 14.6, z: 3.1 }, "toShelf");
  assert.equal(selected.target, counter);
  assert.equal(selected.label, "🎁 交付给林婆婆");

  // When no active order can be delivered at counter, carry falls back to normal prop check
  counter.canDeliverCarry = false;
  const fallback = getExploreInteraction([pedestal, counter], { x: 14.5, z: 4.1 }, "toShelf");
  assert.equal(fallback.target, pedestal);
});

test("a mismatched piece can still open the desk, without triggering a delivery", () => {
  const counter = {x:14.6,z:2.75,radius:2.9,kind:"counter",label:"查看委托",canDeliverCarry:false};
  const npc = {...counter,kind:"npc_customer",label:"顾客"};
  const player={x:14.6,z:3.1};
  assert.deepEqual(getExploreInteraction([npc,counter],player,"toShelf"),{target:counter,label:"查看委托"});
  assert.equal(getExploreInteraction([npc],player,"toShelf"),null);
});
