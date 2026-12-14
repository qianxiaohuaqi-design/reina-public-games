import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { makeCourtyardKit } from "../src/core/cottage-kit.js";
import { buildWorkshop } from "../src/core/cottage-workshop.js";
import { buildLandscape } from "../src/core/cottage-landscape.js";
import { buildYardProps } from "../src/core/cottage-yard-props.js";
import { createGardenJournal } from "../src/core/cottage-garden.js";
import { ROOM_BOUNDS } from "../src/core/cottage-layout.js";

// Use the same Three.js geometry, transforms and seeded layout as the renderer.
// Only canvas drawing is stubbed. No WebGL context is required.
const env = { console };
runInNewContext(readFileSync(new URL("../public/vendor/three/three.min.js", import.meta.url), "utf8"), env);
const T = env.THREE;
function buildGarden() {
  const gradient = () => ({ addColorStop() {} });
  const brush = new Proxy({ createRadialGradient: gradient, createLinearGradient: gradient },
    { get: (o, key) => o[key] ?? (() => {}) });
  const prior = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => brush }) };
  try {
    const scene = new T.Scene(), garden = new T.Group(), trees = new Map();
    garden.position.y = ROOM_BOUNDS.floorY;
    scene.add(garden);
    const kit = makeCourtyardKit(T, garden);
    buildWorkshop(kit, scene, new T.MeshStandardMaterial());
    kit.finish(); // Separate the building itself from later exterior instances.
    const house = new Set();
    garden.traverse(o => house.add(o));
    function obstacle(x, z, w, d, label, mesh) {
      if (label === "Tree") trees.set(mesh, { x, z, size: w / .88 });
    }
    const landscape = buildLandscape(kit, obstacle);
    buildYardProps(kit, { obstacle, action() {}, journal: createGardenJournal({ storage: null }) });
    kit.finish();
    landscape.animate(2, true, false, false);
    scene.updateMatrixWorld(true);
    const parts = [];
    garden.traverse(o => {
      if (!o.isMesh || house.has(o) || o === landscape.sky) return;
      for (let i = 0; i < (o.isInstancedMesh ? o.count : 1); i++) {
        const world = new T.Matrix4();
        if (o.isInstancedMesh) o.getMatrixAt(i, world);
        world.premultiply(o.matrixWorld);
        parts.push({ owner: o.parent, geometry: o.geometry, world });
      }
    });
    return { parts, trees };
  } finally {
    if (prior === undefined) delete globalThis.document;
    else globalThis.document = prior;
  }
}
const { parts, trees } = buildGarden();

test("yard objects clear all three interiors and distant scenery also clears the projecting roof", () => {
  const { room1, room2, room3, floorY, ceilY } = ROOM_BOUNDS;
  const rooms = [room1, room2, room3].map(({ minX, maxX, minZ, maxZ }) =>
    new T.Box3(new T.Vector3(minX, floorY, minZ), new T.Vector3(maxX, ceilY, maxZ)));
  const shell = rooms.map(box => box.clone().expandByVector(new T.Vector3(1, 1.5, 1)));
  const bounds = new T.Box3(), face = new T.Triangle(), hits = [];
  for (const { owner, geometry, world } of parts) {
    const volumes = owner.name === "Foothills" ? shell : rooms;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    bounds.copy(geometry.boundingBox).applyMatrix4(world);
    if (!volumes.some(box => box.intersectsBox(bounds))) continue;
    const positions = geometry.attributes.position, index = geometry.index;
    for (let i = 0; i < (index?.count ?? positions.count); i += 3) {
      [face.a, face.b, face.c].forEach((point, n) =>
        point.fromBufferAttribute(positions, index ? index.getX(i + n) : i + n).applyMatrix4(world));
      if (volumes.some(box => box.intersectsTriangle(face))) {
        hits.push([owner.name, ...face.a.toArray().map(v => +v.toFixed(2))]);
        break;
      }
    }
  }
  assert.equal(hits.length, 0, JSON.stringify(hits.slice(0, 4)));
});

test("all four crowns clear the front eaves and keep their six branches joined to the original trunks", () => {
  assert.deepEqual([...trees.values()].map(t => [t.x, t.z]), [[-10.63,25], [-11.15,18.86], [9.73,17.96], [28,26.36]]);
  for (const [tree, { z, size }] of trees) {
    const crown = tree.getObjectByName("Tree canopy"), bounds = new T.Box3(), point = new T.Vector3();
    let branches = 0;
    for (const { owner, geometry, world } of parts) {
      if (owner !== crown) continue;
      const pos = geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) bounds.expandByPoint(point.fromBufferAttribute(pos, i).applyMatrix4(world));
      if (geometry.type !== "CylinderGeometry") continue;
      point.set(0, -.5, 0).applyMatrix4(world);
      if (Math.abs(point.y - ROOM_BOUNDS.floorY - 1.94 * size) > .0001) continue;
      assert.ok(Math.abs(point.z - z - .1 * size) < .0001);
      branches++;
    }
    assert.equal(branches, 6);
    assert.ok(bounds.min.z > 17.3, "crown behind eaves at z=" + bounds.min.z);
    assert.ok(bounds.max.z > z + 2.6 * size, "missing courtyard-facing foliage");
  }
});
