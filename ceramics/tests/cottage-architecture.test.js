import test from "node:test";
import assert from "node:assert/strict";
import { createCottageLayoutController, ROOM_BOUNDS } from "../src/core/cottage-layout.js";

test("Option A expands Room 1 west/south and Room 2 east/south cleanly with open center floor", () => {
  const layout = createCottageLayoutController(2);
  const b = layout.getWalkBounds();
  assert.equal(b.minX, -11.5);
  assert.equal(b.maxX, 29.0);
  assert.equal(b.maxZ, 14.0);
  assert.equal(layout.getRoomZone(0, 5), "room1");
  assert.equal(layout.getRoomZone(20, 6), "room2");

  // Room 1 expanded west aisle is walkable
  assert.equal(layout.isPointWalkable(-10.2, 5.0), true);
  // Room 2 wide-open center floor has zero bulky pedestals blocking walkability
  assert.equal(layout.isPointWalkable(18.0, 6.2), true);
  assert.equal(layout.isPointWalkable(22.0, 6.2), true);
  // Room 2 Lv.3 gallery is blocked at level 2
  assert.equal(layout.isPointWalkable(22.8, -3.5), false);
});

test("A* pathfinding routes across archway from Room 1 workbench to Room 2 counter and shop door", () => {
  const layout = createCottageLayoutController(2);
  const pathToCounter = layout.findPath(0, 5.8, ROOM_BOUNDS.counter.playerSpot.x, ROOM_BOUNDS.counter.playerSpot.z);
  assert.ok(pathToCounter.length >= 2);
  const last = pathToCounter[pathToCounter.length - 1];
  assert.ok(Math.hypot(last.x - ROOM_BOUNDS.counter.playerSpot.x, last.z - ROOM_BOUNDS.counter.playerSpot.z) < 0.6);

  // NPC entering from shop door to counter spot finds valid clear route
  const npcPath = layout.findPath(
    ROOM_BOUNDS.shopDoor.x,
    ROOM_BOUNDS.shopDoor.insideZ,
    ROOM_BOUNDS.counter.npcSpot.x,
    ROOM_BOUNDS.counter.npcSpot.z,
    0.58
  );
  assert.ok(npcPath.length >= 1);
  const npcEnd = npcPath[npcPath.length - 1];
  assert.ok(Math.hypot(npcEnd.x - ROOM_BOUNDS.counter.npcSpot.x, npcEnd.z - ROOM_BOUNDS.counter.npcSpot.z) < 0.6);
});

test("Lv.3 Private Gallery unlocks moon-gate passage without colliding with Room 2 walls", () => {
  const layout = createCottageLayoutController(2);
  const blocked = layout.constrainPosition(22.8, 22.8, -4.0, 1.0);
  assert.ok(blocked.z >= -0.66, "level 2 must clamp player south of Room 2 north wall");

  layout.level = 3;
  assert.equal(layout.getRoomZone(22.8, -4.0), "room3");
  assert.equal(layout.isPointWalkable(22.8, -1.6), true, "moon-gate doorway must be walkable at Lv.3");
  const pathToR3 = layout.findPath(19.0, 2.0, 22.8, -4.5);
  assert.ok(pathToR3.length >= 1);
  const end = pathToR3[pathToR3.length - 1];
  assert.ok(end.z < -2.4, "path should enter Lv.3 private gallery");
});

test("clampExploreCamera pulls camera smoothly inside Room 1/2 walls and divider", () => {
  const layout = createCottageLayoutController(2);
  // Player near west wall looking east -> camera behind player would exceed x = -12.6
  const westCam = layout.clampExploreCamera(-10.5, 0, 4.0, -18.0, 2.8, 4.0);
  assert.equal(westCam.pulledIn, true);
  assert.ok(westCam.x >= ROOM_BOUNDS.room1.minX + 0.5, "camera must stay inside west wall");

  // Player in Room 1 near divider (outside archway) -> camera must not cross x = 10.8 into Room 2
  const divCam = layout.clampExploreCamera(8.5, 0, 1.0, 16.0, 2.6, 1.0);
  assert.equal(divCam.pulledIn, true);
  assert.ok(divCam.x <= ROOM_BOUNDS.archDoor.x - 0.4, "camera must pull in before divider wall");

  // Player in open center of Room 2 -> camera stays unpulled
  const openCam = layout.clampExploreCamera(18.0, 0, 8.2, 18.0, 2.5, 13.0);
  assert.equal(openCam.pulledIn, false);
});
