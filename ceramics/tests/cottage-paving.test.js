import test from "node:test";
import assert from "node:assert/strict";
import "../public/vendor/three/three.min.js";
import { makeCourtyardKit } from "../src/core/cottage-kit.js";
import { buildLandscape } from "../src/core/cottage-landscape.js";
import { buildYardProps } from "../src/core/cottage-yard-props.js";
import { createGardenJournal } from "../src/core/cottage-garden.js";

const T = globalThis.THREE;
function build() {
  const gradient = () => ({ addColorStop() {} });
  const brush = new Proxy({ createRadialGradient: gradient, createLinearGradient: gradient },
    { get:(obj,key) => obj[key] ?? (() => {}) });
  const prior = globalThis.document;
  globalThis.document = { createElement:() => ({getContext:() => brush}) };
  try {
    const yard = new T.Group(), all = [], calls = [];
    const k = makeCourtyardKit(T,yard);
    buildLandscape(k,()=>{});
    buildYardProps(k,{obstacle(){}, action(obj,x,z,r,label,act){all.push({obj,x,z,act});},
      journal:createGardenJournal({storage:null}), show(){}, offer(){}, petCat(){}, toggleTime(){}});
    k.finish();
    yard.updateMatrixWorld();
    yard.traverse(mesh => {
      if (!mesh.isInstancedMesh) return;
      const geo = mesh.geometry;
      if (geo.name !== "Limestone paver" && geo.parameters?.radiusBottom !== 1.06) return;
      const matrix = new T.Matrix4();
      for (let i=0; i<mesh.count; i++) {
        mesh.getMatrixAt(i,matrix);
        const box = new T.Box3().setFromBufferAttribute(geo.attributes.position).applyMatrix4(matrix);
        calls.push(box);
      }
    });
    return {yard, actions:all, pavers:calls};
  } finally {
    if (prior === undefined) delete globalThis.document;
    else globalThis.document=prior;
  }
}

const {yard,actions,pavers}=build();
test("the two entrance paths keep dry joints between limestone pavers, including the junction and porch edges", () => {
  assert.ok(pavers.length >= 36);
  for (const [i,box] of pavers.entries()) {
    assert.ok(Math.abs(box.max.y-.08)<.0001, "paver height must match the walking shadow");
    for (const other of pavers.slice(i+1)) assert.ok(!box.intersectsBox(other), "overlapping paver "+i);
    const center=box.getCenter(new T.Vector3());
    if (Math.abs(center.x+3.4)<1.8) assert.ok(box.min.z>16.88);
    if (Math.abs(center.x-18)<1.8) assert.ok(box.min.z>17.2);
  }
});

test("faded canopy materials return unchanged and the table, swing, wheel and display keep their interactive roots", () => {
  const trees=yard.children.filter(obj=>obj.userData.canopy);
  assert.equal(trees.length,4);
  for(const tree of trees) {
    const crown=tree.getObjectByName("Tree canopy");
    const materials=crown.children.map(obj=>obj.material);
    tree.userData.canopy.setOpacity(.5);
    tree.userData.canopy.setOpacity(0);
    assert.equal(crown.visible,false);
    tree.userData.canopy.setOpacity(1);
    assert.ok(crown.visible && crown.children.every((obj,i)=>obj.material===materials[i]));
  }
  for (const name of ["Afternoon tea","Cherry swing","Garden wheel","Courtyard exhibition"]) {
    const obj=yard.getObjectByName(name);
    const item=actions.find(a=>a.obj===obj);
    assert.ok(obj?.children.length && item?.act);
    assert.deepEqual([obj.position.x,obj.position.z],[item.x,item.z]);
  }
});

test("the fountain uses one repeated water curve, with no opaque water shadow, and can still stop or resume", () => {
  const water=yard.getObjectByName("Fountain streams");
  const jet=water.children.find(o=>o.geometry.type==="TubeGeometry");
  assert.equal(jet.count,9);
  assert.ok(water.children.every(o=>!o.castShadow));
  const toggle=actions.find(a=>a.obj===water.parent).act;
  toggle();
  assert.equal(water.visible,false);
  toggle();
  assert.equal(water.visible,true);
});
