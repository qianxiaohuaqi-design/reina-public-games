import test from "node:test";
import assert from "node:assert/strict";
import { createGardenJournal } from "../src/core/cottage-garden.js";

function memory() {
  const data = new Map();
  return { getItem: k => data.get(k), setItem: (k, v) => data.set(k, v) };
}

test("the cover exhibits a saved piece by ID, stays account-specific, and clears a removed piece", () => {
  const storage = memory();
  const open = accountId => createGardenJournal({ storage, accountId });
  const garden = open("sumi");
  assert.equal(garden.exhibit("a", [{ id: "b" }]), false);
  assert.equal(garden.exhibit("a", [{ id: "a", name: "山岚" }]), true);
  assert.equal(open("sumi").read().pieceId, "a");
  assert.equal(open("mori").read().pieceId, null);
  assert.equal(garden.matchExhibit([{ id: "a", name: "暮色" }]).name, "暮色");
  assert.equal(garden.matchExhibit([]), null);
  assert.equal(open("sumi").read().pieceId, null);
});

test("a courtyard flower grows with watering, rests between waterings and blooms again in another colour", () => {
  let time = 5000;
  const storage = memory();
  const open = () => createGardenJournal({ storage, accountId: "mori", now: () => time });
  const garden = open();
  assert.equal(garden.water(), "sprout");
  assert.equal(garden.water(), "rest");
  time += 8000;
  assert.equal(open().water(), "bud");
  time += 8000;
  assert.equal(open().water(), "bloom");
  assert.equal(open().read().growth, 3);
  assert.equal(open().water(), "rest");
  time += 8000;
  assert.equal(open().water(), "sprout");
  assert.equal(open().read().variety, 1);
});

test("a miniature made outside moves to the drying rack before it can become a flowerpot", () => {
  let time = 1000;
  const storage = memory();
  const open = () => createGardenJournal({ storage, accountId: "mori", now: () => time });
  const garden = open();
  assert.equal(garden.dry(), "empty");
  assert.equal(garden.throwClay(), "center");
  assert.equal(garden.throwClay(), "raise");
  assert.equal(garden.throwClay(), "shape");
  assert.equal(garden.dry(), "drying");
  assert.equal(garden.throwClay(), "occupied");
  time += 3000;
  assert.equal(open().dry(), "wait");
  time += 10000;
  assert.equal(open().dry(), "planter");
  assert.equal(open().read().planter, 1);
  assert.equal(open().read().wheel, 0);
  assert.equal(open().dry(), "empty");
});

test("lantern time persists independently per player, including a rejected storage write", () => {
  const storage = memory();
  const open = accountId => createGardenJournal({ storage, accountId });
  open("mori").setNight(true);
  assert.equal(open("mori").read().night, true);
  assert.equal(open("sumi").read().night, false);
  storage.setItem = () => { throw Error("no quota"); };
  const garden = open("mori");
  garden.setNight(false);
  assert.equal(garden.read().night, false);
});

test("a live account change hands over the garden without erasing the last player's exhibit", () => {
  const storage = memory();
  const journal=createGardenJournal({storage, accountId:"nami"});
  journal.water();
  journal.setNight(true);
  journal.exhibit(104,[{id:104}]);
  journal.switchAccount("guest");
  assert.equal(journal.read().night,false);
  assert.equal(journal.read().growth,0);
  assert.equal(journal.matchExhibit([]),null);
  journal.switchAccount("nami");
  assert.equal(journal.read().night,true);
  assert.equal(journal.read().growth,1);
  assert.equal(journal.read().pieceId,104);
});

test("the garden view skips the interiors but keeps both actors, carried pottery and later rig upgrades", async () => {
  await import("../public/vendor/three/three.min.js");
  const { createCourtyardView } = await import("../src/core/cottage-view.js");
  const { Group, PerspectiveCamera } = globalThis.THREE;
  const camera = new PerspectiveCamera();
  camera.layers.enable(4);
  const original = camera.layers.mask;
  const outside = new Group(), indoors = new Group(), hero = new Group(), mate = new Group(), tray = new Group();
  const actors = [hero, mate, tray];
  const view = createCourtyardView(camera);
  view.includeOutside(outside);
  const visible = object => camera.layers.test(object.layers);
  const select = (mode = "off", z = 21, doorsClosed = true, exploring = true) =>
    view.select({mode, exploring, z, doorsClosed, actors});

  camera.position.z = 32;
  assert.equal(select(), true);
  assert.ok(visible(outside) && !visible(indoors));
  assert.ok(actors.every(visible));
  const upgrade = new Group();
  mate.add(upgrade);
  select();
  assert.ok(visible(upgrade));
  select("title");
  assert.ok(visible(outside) && !visible(indoors) && !visible(hero) && !visible(upgrade));
  for (const args of [["enter"], ["exit"], ["off", 15], ["off", 22, false], ["off", 22, true, false]]) {
    assert.equal(select(...args), false);
    assert.equal(camera.layers.mask, original);
    assert.ok(visible(indoors) && visible(outside) && actors.every(visible));
  }
  camera.position.z = 13;
  assert.equal(select(), false);
  assert.equal(camera.layers.mask, original);
});
