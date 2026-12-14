import test from "node:test";
import assert from "node:assert/strict";
import { createCottageLayoutController, ROOM_BOUNDS, yardCameraFrame } from "../src/core/cottage-layout.js";
import { createCourtyardDoors, getExploreInteraction, FRONT_DOORS } from "../src/core/cottage-interactions.js";

test("both doors lead into one walkable yard, with solid wall and frame edges on both sides", () => {
  for (const level of [2, 3]) {
    const layout = createCottageLayoutController(level);
    for (const x of [-3.4, 18]) {
      let p = { x, z: 13 };
      for (let i = 0; i < 30; i++) p = layout.resolvePosition(p.x, x, p.z + 0.25, 0.72, p.z);
      assert.equal(p.z, 20.5);
      assert.equal(layout.getRoomZone(p.x, p.z), "yard");
      for (let i = 0; i < 30; i++) p = layout.resolvePosition(p.x, x, p.z - 0.25, 0.72, p.z);
      assert.equal(p.z, 13);
      assert.equal(layout.getRoomZone(p.x, p.z), x > 0 ? "room2" : "room1");
      assert.ok(layout.resolvePosition(x, x + 1.3, 15, 0.72, 15).x < x + 0.9);
      assert.ok(layout.resolvePosition(x + 1, x + 1, 15.3, 0.72, 13.9).z <= 14);
      assert.ok(layout.resolvePosition(x + 1, x + 1, 14.6, 0.72, 16.1).z >= 16);
    }
    assert.equal(layout.resolvePosition(10, 10.8, 21, 0.72, 21).x, 10.8);
    assert.ok(layout.resolvePosition(0, 0, 39, 0.72, 25).z <= 29);
  }
});

test("a pot can travel around a courtyard display and back through either door to the kiln or counter", () => {
  const layout = createCottageLayoutController(2);
  layout.addYardObstacle({ minX: 3, maxX: 8, minZ: 17, maxZ: 21, label: "display" });
  assert.equal(layout.isPointWalkable(6, 20), false);
  assert.equal(layout.isPointWalkable(0, 15), false);
  assert.equal(layout.isPointWalkable(10.8, 21), true);
  for (const [from, to, door] of [
    [[0, 5.8], [-3.4, 19], -3.4],
    [[-3.4, 19], [8.05, -3.85], -3.4],
    [[18, 24], [15.2, 3.3], 18],
    [[18, 19], [-3.4, 19], null]
  ]) {
    const route = layout.findPath(...from, ...to, 0.72);
    let p = { x: from[0], z: from[1] };
    let crossed = false;
    for (const stop of route) {
      const count = Math.ceil(Math.hypot(stop.x - p.x, stop.z - p.z) / 0.12);
      const start = p;
      for (let i = 1; i <= count; i++) {
        const x = start.x + (stop.x - start.x) * i / count;
        const z = start.z + (stop.z - start.z) * i / count;
        const next = layout.resolvePosition(p.x, x, z, 0.72, p.z);
        assert.ok(Math.hypot(x - next.x, z - next.z) < 0.025, "a waypoint must be reachable on foot");
        if (z > 14 && z < 16) {
          assert.ok(door !== null && Math.abs(x - door) < 0.72);
          crossed = true;
        }
        p = next;
      }
    }
    assert.equal(crossed, door !== null);
    assert.ok(Math.hypot(p.x - to[0], p.z - to[1]) < 0.01);
  }
});

test("the follow camera can travel through open doorways and cannot cross the rest of the facade", () => {
  const layout = createCottageLayoutController();
  for (const x of [-3.4, 18]) {
    const leaving = layout.clampExploreCamera(x, -0.45, 14, x, 2, 22);
    assert.ok(leaving.z >= 21);
    const entering = layout.clampExploreCamera(x, -0.45, 16.4, x, 2, 8);
    assert.ok(entering.z <= 9);
  }
  assert.ok(layout.clampExploreCamera(0, 0, 13, 0, 2, 22).z < 15);
  assert.ok(layout.clampExploreCamera(0, 0, 18, 0, 2, 9).z > 15);
  const yard = layout.clampExploreCamera(7, 0, 23, 16, 3, 25);
  assert.equal(yard.pulledIn, false);
  assert.equal(yard.x, 16);
  assert.equal(yard.z, 25);
});

test("door prompt reverses outside and never activates objects through the wall", () => {
  const door = { x: -3.4, z: 15, radius: 3, kind: "courtyardDoor", label: "去小院", returnLabel: "回工坊" };
  const post = { x: 4, z: 16.1, radius: 4, label: "信箱", yardOnly: true };
  const clock = { x: 4, z: 14.5, radius: 4, label: "时钟" };
  const hidden = { x: 4, z: 16.4, radius: 4, label: "未连接", obj: { visible: false } };
  const items = [door, post, clock, hidden];
  assert.equal(getExploreInteraction(items, { x: -3.4, z: 13 }, "toShelf")?.label, "去小院");
  assert.equal(getExploreInteraction(items, { x: -3.4, z: 17 }, "toShelf")?.label, "回工坊");
  assert.equal(getExploreInteraction([clock, hidden], { x: 4, z: 16.4 }), null);
  assert.equal(getExploreInteraction([post], { x: 4, z: 14 }), null);
});

test("an oblique camera cannot clip a door frame while the player is on the threshold", () => {
  const layout = createCottageLayoutController();
  const doors = { studio: true, shop: true };
  for (const x of [-3.4, 18]) {
    const outside = layout.clampExploreCamera(x, 0, 15.45, x + 10, 2, 12.5, doors);
    const inside = layout.clampExploreCamera(x, 0, 14.55, x - 10, 2, 17.5, doors);
    assert.ok(outside.z > 15);
    assert.ok(inside.z < 15);
  }
});

test("customers cannot close either door on a passing player ", () => {
  const doors = createCourtyardDoors();
  doors.requestShopDoor(true);
  assert.equal(doors.update(0, null, null).shop, true);
  doors.requestShopDoor(false);
  const studioPlayer = { x: -3.4, z: 13 };
  const shopPlayer = { x: 18, z: 15.9 };
  doors.update(900, shopPlayer);
  assert.deepEqual(doors.update(1000, studioPlayer), { studio: true, shop: true });
  assert.equal(doors.update(1200, null, null).shop, true);
  assert.deepEqual(doors.update(2500, null, null), { studio: false, shop: false });
});

test("automatic guidance carries the player from the far side of the yard to the wheel at low frame rates", () => {
  const layout = createCottageLayoutController();
  let pos = { x: 23, z: 25 };
  const walk = layout.beginWalk(pos, { x: 0, z: 4.35 });
  const dt = 1 / 12;
  for (let step = 0; step < 180; step++) {
    const v = walk.velocity(pos, dt);
    if (v.done) break;
    assert.ok(Math.hypot(v.x, v.z) <= 4.61);
    pos = layout.resolvePosition(pos.x, pos.x + v.x * dt, pos.z + v.z * dt, 0.72, pos.z);
  }
  assert.ok(Math.hypot(pos.x, pos.z - 4.35) < 0.1);
  assert.ok(walk.velocity(pos, dt).done);
});

test("a tree only hides while it blocks the player, including when leaving exploration", () => {
  const layout = createCottageLayoutController();
  const tree = { visible: true };
  layout.addYardObstacle({ minX: -1, maxX: 1, minZ: 18, maxZ: 20, occluder: tree });
  const pos = { x: 0, z: 23 };
  layout.updateYardOcclusion(pos, { x: 0, z: 17 });
  assert.equal(tree.visible, false);
  layout.updateYardOcclusion(pos, { x: 6, z: 24 });
  assert.equal(tree.visible, true);
  layout.updateYardOcclusion(pos, { x: 0, z: 17 });
  layout.updateYardOcclusion(null);
  assert.equal(tree.visible, true);
});

test("a courtyard walk ends with an unobstructed view of the facade on both wide and tall screens", () => {
  const layout = createCottageLayoutController();
  for (const door of Object.values(FRONT_DOORS)) {
    const x = door.x, z = door.yardZ;
    assert.ok(z >= 21 && layout.isPointWalkable(x,z,.72));
    const open = createCourtyardDoors().update(5000,{x,z});
    assert.deepEqual(open,{studio:false,shop:false});
    for (const aspect of [1.78, .48]) {
      const view = yardCameraFrame(x,z,aspect);
      const distance = 10.5 * view.range;
      const cam = layout.clampExploreCamera(x,0,z,x+Math.sin(view.yaw)*distance,4,z+Math.cos(view.yaw)*distance,open);
      assert.ok(cam.z > 30 && cam.z <= 34);
      assert.ok(view.lift > .4);
      assert.equal(cam.pulledIn,false);
      if (aspect < 1) assert.ok(Math.abs(view.yaw) < .25);
      assert.equal(yardCameraFrame(x,11,aspect).lift,0);
    }
  }
});

test("a door starts to swing before the tracking camera reaches the facade", () => {
  const doors = createCourtyardDoors();
  assert.equal(doors.update(1000,{x:-3.4,z:9.9},null).studio,true);
  assert.equal(doors.update(1100,{x:18,z:9.9},null).shop,true);
});

test("a broad canopy clears the sight line without removing the trunk or its collision", () => {
  const layout = createCottageLayoutController();
  const canopy = {radius:4.5, opacity:1, setOpacity(value){this.opacity=value;}};
  const tree = {visible:true, userData:{canopy}};
  layout.addYardObstacle({minX:-11.3,maxX:-10,minZ:24.4,maxZ:25.6,occluder:tree});
  layout.updateYardOcclusion({x:-7,z:21},{x:-9,y:5,z:31});
  assert.equal(canopy.opacity,0);
  assert.equal(tree.visible,true);
  assert.equal(layout.isPointWalkable(-10.6,25),false);
  layout.updateYardOcclusion({x:-7,z:21},{x:-3,y:5,z:22});
  assert.equal(canopy.opacity,1);
  layout.updateYardOcclusion({x:-7,z:21},{x:-13,y:5,z:28});
  assert.equal(tree.visible,false);
  layout.updateYardOcclusion(null);
  assert.equal(canopy.opacity,1);
  assert.equal(tree.visible,true);
});

test("the crossbar at the indoor arch cannot sit across the avatar's face", () => {
  const layout = createCottageLayoutController();
  const cam = layout.clampExploreCamera(18,-.3,7.6,8,3.6,8.05);
  assert.ok(cam.x>11 || -.3 + (cam.y+.3)*(18-10.8)/(18-cam.x) < .95);
});

test("walking back from outside puts the wheel in reach without triggering the cat", () => {
  const layout = createCottageLayoutController();
  const goal = ROOM_BOUNDS.wheelApproach;
  const cat = {x:1.9,z:3.9,radius:2.8,label:"摸摸猫"};
  const wheel = {x:0,z:1.2,radius:3.6,label:"回到拉坯台"};
  for (const door of Object.values(FRONT_DOORS)) {
    const pos = {x:door.x,z:door.yardZ};
    const walk = layout.beginWalk(pos,goal);
    for (let i=0;i<220;i++) {
      const v=walk.velocity(pos,1/20);
      if (v.done) break;
      Object.assign(pos,layout.resolvePosition(pos.x,pos.x+v.x/20,pos.z+v.z/20,.72,pos.z));
    }
    assert.equal(getExploreInteraction([cat,wheel],pos)?.target,wheel);
  }
});

