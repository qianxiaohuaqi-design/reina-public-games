import test from "node:test";
import assert from "node:assert/strict";
import { batchStaticPropGroup } from "../src/core/mesh-batcher.js";

function makeFakeThree() {
  class Matrix4 {
    constructor() { this.el = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; }
    copy(m) { this.el = m.el.slice(); return this; }
    invert() { return this; }
    multiplyMatrices() { return this; }
  }
  class BufferAttribute {
    constructor(array, itemSize) {
      this.array = array;
      this.itemSize = itemSize;
      this.count = Math.floor(array.length / itemSize);
    }
    getX(i) { return this.array[i * this.itemSize]; }
    getY(i) { return this.array[i * this.itemSize + 1]; }
    getZ(i) { return this.array[i * this.itemSize + 2]; }
  }
  class BufferGeometry {
    constructor() { this.attributes = {}; this.index = null; }
    setAttribute(k, attr) { this.attributes[k] = attr; }
    clone() {
      const g = new BufferGeometry();
      for (const [k, a] of Object.entries(this.attributes)) {
        g.setAttribute(k, new BufferAttribute(new Float32Array(a.array), a.itemSize));
      }
      return g;
    }
    applyMatrix4() { return this; }
    toNonIndexed() { return this; }
    computeVertexNormals() {}
    dispose() {}
  }
  class Group {
    constructor() { this.children = []; this.matrixWorld = new Matrix4(); this.name = ""; }
    add(c) { this.children.push(c); }
    updateMatrixWorld() {}
    traverse(fn) { fn(this); this.children.forEach((c) => c.traverse ? c.traverse(fn) : fn(c)); }
  }
  class Mesh {
    constructor(geo, mat) {
      this.isMesh = true;
      this.geometry = geo;
      this.material = mat;
      this.matrixWorld = new Matrix4();
      this.castShadow = false;
      this.receiveShadow = false;
      this.name = "";
    }
    traverse(fn) { fn(this); }
  }
  return { Matrix4, BufferAttribute, BufferGeometry, Group, Mesh };
}

test("batchStaticPropGroup merges many static meshes sharing materials into one draw call per material", () => {
  const THREE = makeFakeThree();
  const root = new THREE.Group();
  const matBrick = { name: "Brick" };
  const matMortar = { name: "Mortar" };

  for (let i = 0; i < 40; i++) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0,0,0, 1,0,0, 0,1,0]), 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array([0,0,1, 0,0,1, 0,0,1]), 3));
    const mesh = new THREE.Mesh(geo, i % 4 === 0 ? matMortar : matBrick);
    mesh.castShadow = true;
    root.add(mesh);
  }

  const res = batchStaticPropGroup(root, THREE);
  assert.equal(res.batched, true);
  assert.equal(res.beforeMeshes, 40);
  assert.equal(res.afterMeshes, 2);
  assert.equal(res.group.children.length, 2);
  // 30 brick triangles * 3 verts = 90 verts; 10 mortar triangles * 3 verts = 30 verts
  const counts = res.group.children.map((m) => m.geometry.attributes.position.count).sort((a, b) => a - b);
  assert.deepEqual(counts, [30, 90]);
});
