import test from "node:test";
import assert from "node:assert/strict";
import "../public/vendor/three/three.min.js";
import { makeCourtyardKit } from "../src/core/cottage-kit.js";
import { buildWorkshop } from "../src/core/cottage-workshop.js";

const T = globalThis.THREE;
function garden(t) {
  const brush = new Proxy({}, {get: () => () => ({addColorStop(){}})});
  const prior = globalThis.document;
  globalThis.document = {createElement: () => ({getContext: () => brush})};
  t.after(() => {
    if (prior === undefined) delete globalThis.document;
    else globalThis.document = prior;
  });
  const scene = new T.Scene(), garden = new T.Group();
  scene.add(garden);
  garden.position.y = -2.6;
  return {scene, garden, kit: makeCourtyardKit(T, garden)};
}

test("painted timber keeps its long grain and original dimensions even on slanted uprights", t => {
  const {garden: root, kit: k} = garden(t);
  const sizes = [[3,.17,.43], [.18,4,.51], [.32,.5,6]];
  for (const size of sizes) k.box(root, k.wood, 0, 0, 0, ...size, .17, .4, -.3);
  k.finish();
  const [batch] = root.children.filter(o => o.isInstancedMesh);
  assert.equal(batch.count, 3);
  assert.equal(batch.material, k.timber);
  assert.equal(batch.material.map.encoding, T.sRGBEncoding);
  const original = new T.Matrix4().makeRotationFromEuler(new T.Euler(.17,.4,-.3,"YXZ"));
  const matrix = new T.Matrix4(), cube = new T.Box3().setFromBufferAttribute(batch.geometry.attributes.position);
  for (const [i,size] of sizes.entries()) {
    batch.getMatrixAt(i, matrix);
    const grain = new T.Vector3().setFromMatrixColumn(matrix, 0);
    const expected = new T.Vector3().setFromMatrixColumn(original, i);
    assert.ok(Math.abs(Math.abs(grain.dot(expected)) - size[i]) < .00001);
    const before = cube.clone().applyMatrix4(original.clone().scale(new T.Vector3(...size)));
    const after = cube.clone().applyMatrix4(matrix);
    assert.ok(before.min.distanceTo(after.min) < .00001 && before.max.distanceTo(after.max) < .00001);
  }
});

test("all three fired silhouettes have a lit inner lip and share their glaze without a separate hoop", t => {
  const {garden: root, kit: k} = garden(t);
  for (let i=0; i<3; i++) k.vessel(root, i, k.teal, i, 0, 0, 1);
  k.finish();
  const shapes = root.children.filter(o => o.isInstancedMesh);
  assert.equal(shapes.length, 3);
  assert.equal(new Set(shapes.map(o => o.material)).size, 1);
  for (const {geometry,material} of shapes) {
    assert.equal(geometry.type, "LatheGeometry");
    assert.ok(material.roughness <= .38 && material.clearcoat > 0);
    assert.equal(geometry.attributes.color.count, geometry.attributes.position.count);
    assert.ok(geometry.attributes.normal.array.some(v => v > .95));
  }
});

test("window ceramics rest on the sill and clear the frames, neighbours and hanging planters", t => {
  const {scene, garden: root, kit} = garden(t);
  buildWorkshop(kit, scene, new T.MeshStandardMaterial());
  kit.finish();
  const pots = [], timber = [], planters = [], awnings = [];
  const matrix = new T.Matrix4();
  for (const batch of root.children.filter(o => o.isInstancedMesh)) {
    const g = batch.geometry;
    const parts = g.type === "LatheGeometry" ? pots : g === kit.cube ? timber :
      batch.material === kit.cloth ? awnings : [kit.pot,kit.ring,kit.leaf].includes(g) ? planters : null;
    if (!parts) continue;
    g.computeBoundingBox();
    for (let i=0; i<batch.count; i++) {
      batch.getMatrixAt(i, matrix);
      parts.push(g.boundingBox.clone().applyMatrix4(matrix));
    }
  }
  assert.equal(pots.length, 14);
  assert.equal(awnings.length, 2);
  assert.ok(Math.max(...planters.map(p => p.max.y)) < Math.min(...awnings.map(a => a.min.y)),
    "hanging flowers rise into the scalloped awnings");
  for (const pot of pots) {
    const location = pot.getCenter(new T.Vector3()).toArray().map(n => n.toFixed(2)).join(", ");
    const inside = pot.clone().expandByScalar(-.0001);
    const obstruction = [...timber, ...planters, ...pots].find(other =>
      other !== pot && other.intersectsBox(inside));
    assert.ok(!obstruction, "ceramic intersects another object at " + location);
    const shelf = timber.find(b => Math.abs(b.max.y - pot.min.y) < .0001 &&
      b.min.x < pot.min.x && b.max.x > pot.max.x && b.min.z < pot.min.z && b.max.z > pot.max.z);
    assert.ok(shelf, "unsupported or overhanging ceramic at " + location);
  }
});

test("door and both curtained windows share night shading, without extra lights or individual tiles", t => {
  const {scene, kit} = garden(t);
  const house = buildWorkshop(kit, scene, new T.MeshStandardMaterial());
  kit.finish();
  assert.deepEqual(house.door.position.toArray(), [-3.4,.9,15.04]);
  assert.equal(house.door.parent, scene);
  let draws = 0, triangles = 0, panels = 0, lights = 0;
  const maps = new Set();
  scene.traverse(o => {
    if (o.isLight) lights++;
    if (!o.isMesh && !o.isSprite) return;
    draws++;
    const count = o.isInstancedMesh ? o.count : 1;
    triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) * count / 3;
    if (o.material.map) maps.add(o.material.map);
    if (o.material === kit.pane) panels += count;
  });
  assert.equal(panels, 3);
  assert.equal(kit.pane.map, kit.pane.emissiveMap);
  assert.equal(lights, 0);
  // Previous facade had 40 renderable objects and 41014 source triangles.
  assert.ok(draws <= 40 && triangles <= 41014, JSON.stringify({draws, triangles}));
  assert.ok(maps.size <= 8);
  assert.equal(kit.random(), 0.5311823429074138, "new finishes must leave landscape placement intact");
});

test("chimney keeps six moving wisps in one batch and leaves the buffer alone in fast mode", t => {
  const {scene, kit} = garden(t);
  const house = buildWorkshop(kit, scene, new T.MeshStandardMaterial());
  kit.finish();
  assert.equal(house.smoke.children.length, 1);
  const [puffs] = house.smoke.children;
  assert.equal(puffs.count, 6);
  const start = new T.Matrix4(), end = new T.Matrix4();
  house.animateSmoke(0, false);
  puffs.getMatrixAt(0,start);
  house.animateSmoke(1, false);
  puffs.getMatrixAt(0,end);
  assert.ok(end.elements[13] > start.elements[13]);
  const version = puffs.instanceMatrix.version;
  house.animateSmoke(2, true);
  assert.equal(house.smoke.visible, false);
  assert.equal(puffs.instanceMatrix.version, version);
  house.animateSmoke(0, false);
  puffs.getMatrixAt(0,end);
  assert.deepEqual(end.elements, start.elements);
});
