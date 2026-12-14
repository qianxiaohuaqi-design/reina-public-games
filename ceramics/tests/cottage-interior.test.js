import test from "node:test";
import assert from "node:assert/strict";
import "../public/vendor/three/three.min.js";
import { initCottageArchitecture } from "../src/core/cottage-architecture.js";

const T = globalThis.THREE;
const block = (x, y, z, size = 0.2) => {
  const mesh = new T.Mesh(new T.BoxGeometry(size, size, size), new T.MeshBasicMaterial());
  mesh.position.set(x, y, z);
  return mesh;
};

function cottage(t) {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(48, 16 / 9, 0.1, 100);
  const interactions = [], retired = [];
  const archAnchors = {
    studioDoor: new T.Group(),
    regInteractive(obj, x, z, radius, label, action) {
      const item = {obj, x, z, radius, label, action};
      interactions.push(item);
      return item;
    }
  };
  // Texture painting is irrelevant to the scene graph and the render hooks.
  const pen = new Proxy({}, {get: () => () => ({addColorStop(){}})});
  globalThis.document = {createElement: () => ({getContext: () => pen})};
  globalThis.window = {__ceramicsEngine: {
    getThreeContext: () => ({THREE:T, scene, camera, threeOK:true, archAnchors}),
    releasePieceMesh: mesh => retired.push(mesh)
  }};
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  const arch = initCottageArchitecture();
  arch.updateRoomCulling(true, {x:0, z:5}, false);
  const renderer = {shadowMap:{enabled:true}};
  function frame(x, z, lookX, lookZ, check) {
    camera.position.set(x, 1.5, z);
    camera.lookAt(lookX, 1, lookZ);
    camera.updateMatrixWorld();
    scene.updateMatrixWorld();
    scene.onBeforeRender(renderer,scene,camera);
    try { check(); } finally { scene.onAfterRender(renderer,scene,camera); }
  }
  return {scene,camera,arch,interactions,retired,frame};
}

test("the workshop arch hides solid-wall details only during drawing, retaining a sightline, lamps and shadows", t => {
  const {scene, frame} = cottage(t);
  const opening = block(17,1,8.2), wall = block(15,1,-1), caster = block(15,1,-1.2);
  const lamp = new T.PointLight();
  lamp.position.copy(wall.position);
  caster.castShadow = true;
  scene.add(wall, opening, caster, lamp);
  frame(0,8.2,16,5, () => {
    assert.equal(wall.visible, false);
    assert.ok(opening.visible && lamp.visible && caster.visible);
  });
  assert.ok(wall.visible);
  frame(12,8.2,15,0, () => assert.ok(wall.visible));
  frame(10.8,8.2,15,0, () => assert.ok(wall.visible));
});

test("both front doors retain the room behind the opening and safely clip furniture behind a solid wall", t => {
  const {scene, frame} = cottage(t);
  for (const x of [-3.4,18]) {
    const visible = block(x, 1, 6), wall = block(x+6,1,7);
    const threshold = block(x+1.55,1,14.98,1);
    scene.add(visible, wall, threshold);
    frame(x,25,x,5, () => {
      assert.ok(visible.visible && threshold.visible);
      assert.equal(wall.visible, false);
    });
    assert.ok(wall.visible);
    frame(x,15.02,x,5, () => assert.ok(wall.visible));
    frame(x,12,x,5, () => assert.ok(wall.visible));
  }
});

test("gallery trim is batched without flattening selectable furniture or the moving bell", t => {
  const {interactions} = cottage(t);
  const counter = interactions.find(i => i.kind === "counter");
  const bell = counter.obj.children.find(o => o.geometry?.type === "SphereGeometry");
  assert.ok(counter.obj.children.length < 15, String(counter.obj.children.length));
  assert.equal(bell.position.y, 2.47);
  counter.action();
  assert.equal(bell.position.y, 2.51);
});

test("both display cases reuse unchanged artwork, replace edited surfaces, and retire owned copies only once", t => {
  const {arch, retired, interactions} = cottage(t);
  const piece = {id:3, name:"杉", profile:[1,2], finish:{fired:0x111111}};
  for (const [slot,label] of [[arch.setPedestalPiece,"东墙展位 1"],[arch.setRoom3CabinetPiece,"典藏展柜 1"]]) {
    const original = interactions.find(i => i.label.startsWith(label)).obj.children.at(-1);
    const copies = [];
    const make = () => {
      const m = block(0,0,0);
      copies.push(m);
      return m;
    };
    assert.ok(slot(0,piece,make));
    assert.ok(slot(0,{...structuredClone(piece), name:"改名"},make));
    assert.equal(copies.length,1);
    assert.equal(original.visible,false);
    assert.ok(slot(0,{...piece, finish:{fired:0x222222}},make));
    assert.equal(copies.length,2);
    assert.equal(retired.at(-1),copies[0]);
    assert.equal(copies[0].parent,null);
    assert.equal(slot(0,{id:27,profile:[]},()=>null),false);
    assert.ok(!copies[1].parent);
    assert.ok(original.visible);
    assert.ok(slot(0,null,make));
    assert.ok(slot(0,null,make));
    assert.ok(original.visible);
    assert.equal(retired.at(-1),copies[1]);
  }
  assert.equal(retired.length,4);
  assert.equal(arch.getPedestalSlots()[0].pieceId,null);
  assert.doesNotMatch(arch.getPedestalSlots()[0].title,/改名|店主展品/);
});

test("the private gallery clips behind the solid wall and retains an oblique view through its unlocked door", t => {
  const {scene, frame, arch} = cottage(t);
  arch.unlockRoom3Gallery();
  arch.updateRoomCulling(true, {x:20, z:4}, false);
  const wall = block(16,1,-5);
  const doorway = block(24,1,-4);
  scene.add(wall, doorway);
  frame(20,4,22.8,-1.6, () => {
    assert.equal(wall.visible,false);
    assert.ok(doorway.visible);
  });
  assert.ok(wall.visible && doorway.visible);
  frame(22.8,-1.6,24,-4, () => assert.ok(wall.visible && doorway.visible));
});

test("static garden instances use independent camera and shadow bounds and retain per-instance pointer hits", async () => {
  const { prepareOutdoorInstances } = await import("../src/core/cottage-view.js");
  const scene = new T.Group(), geo = new T.BoxGeometry(1,1,1), material = new T.MeshBasicMaterial();
  const row = new T.InstancedMesh(geo, material, 2), behind = new T.InstancedMesh(geo, material, 1);
  row.frustumCulled = behind.frustumCulled = false;
  row.setMatrixAt(0, new T.Matrix4().makeTranslation(18,0,-4));
  row.setMatrixAt(1, new T.Matrix4().makeTranslation(20,0,-4));
  behind.setMatrixAt(0, new T.Matrix4().makeTranslation(20,0,4));
  const hinge = new T.Group(), moving = new T.InstancedMesh(geo,material,1);
  moving.frustumCulled = false;
  hinge.add(moving);
  scene.add(row,behind,hinge);
  prepareOutdoorInstances(T,scene);
  scene.updateMatrixWorld();
  const camera = new T.PerspectiveCamera(60,1,0.1,100);
  camera.position.x = 20;
  camera.updateMatrixWorld();
  const beam = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  assert.ok(row.frustumCulled && behind.frustumCulled && beam.intersectsObject(row));
  assert.ok(!beam.intersectsObject(behind));
  assert.equal(row.geometry.attributes.position,geo.attributes.position);
  assert.equal(moving.geometry,geo);
  assert.equal(moving.frustumCulled,false);
  const ray = new T.Raycaster(camera.position,new T.Vector3(0,0,-1));
  const hit = ray.intersectObject(row)[0];
  assert.equal(hit.object,row);
  assert.equal(hit.instanceId,1);
  assert.ok(beam.intersectsObject(row));
});

test("the visible glass doorway keeps the yard loaded on both sides of z=7.5 while hidden views skip it", async t => {
  const {buildCourtyard} = await import("../src/core/cottage-exterior.js");
  const {scene, camera, arch} = cottage(t);
  window.matchMedia = () => ({matches:false});
  delete window.__ceramicsEngine;
  const yard = buildCourtyard({
    T, scene, camera, brickMat:new T.MeshStandardMaterial(),
    ambLight:new T.AmbientLight(), key:new T.DirectionalLight(), isDusk:()=>false
  });
  const exterior = scene.getObjectByName("WorkshopCourtyard");
  for (const aspect of [16/9, .48]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    for (const z of [7.49,7.51,7.49]) {
      const pos = arch.clampExploreCamera(18,-.3,z,18,3.5,z-9.8,{studio:false,shop:false});
      camera.position.set(pos.x,pos.y,pos.z);
      camera.lookAt(18,0,-10);
      camera.updateMatrixWorld();
      camera.lookAt(18,-.3,z);
      yard.tick(100,"off",true,z,{id:"balanced"},[]);
      assert.ok(exterior.visible, "glass door at z="+z);
    }
    camera.lookAt(18,0,-10);
    yard.tick(120,"off",true,7.49,{id:"balanced"},[]);
    assert.equal(exterior.visible,false);
    camera.position.set(-5,1,6);
    camera.lookAt(18,1,15);
    yard.tick(130,"off",true,6,{id:"balanced"},[]);
    assert.equal(exterior.visible,false,"the workshop wall blocks the glass doorway");
  }
});
