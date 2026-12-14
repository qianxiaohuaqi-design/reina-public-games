import test from "node:test";
import assert from "node:assert/strict";
import { initGlbLoader } from "../src/core/glb-loader.js";
import "../public/vendor/three/three.min.js";

// Real Three.js transforms and mixer, with tiny local clips and no WebGL context.
const T = globalThis.THREE;
function character() {
  const scene = new T.Group();
  const bone = name => {
    const node = new T.Bone();
    node.name = name;
    scene.add(node);
    return node;
  };
  const hands = [bone("J_Bip_L_Hand"), bone("J_Bip_R_Hand")];
  const pose = (name, height) => new T.AnimationClip(name, 1, hands.map(hand =>
    new T.NumberKeyframeTrack(hand.name + ".position[y]", [0, 1], [height, height])
  ));
  return { scene, animations: [pose("Idle", 1), pose("CarryWalk", 2)] };
}

async function start(t, { parse, beforeFetch, pending } = {}) {
  const groups = { potter: new T.Group() };
  const THREE = { ...T, GLTFLoader: class {
    parse(bytes, _path, done) {
      const view = new DataView(bytes);
      const gltf = character();
      gltf.scene.name = view.getUint8(13) ? "lite" : "hd";
      if (parse) parse(gltf, () => done(gltf));
      else done(gltf);
    }
  } };
  const window = {
    THREE,
    __ceramicsEngine: { getThreeContext: () => ({ threeOK: true, THREE }) },
    __npcApi: { replaceWithGLB(root, slot) {
      groups[slot].clear().add(root);
      groups[slot].visible = false;
    } }
  };
  const title = {};
  const document = {
    body: { appendChild() {} }, getElementById(id) { return id === "titleModelStatus" ? title : null; },
    createElement: () => ({ style: {}, remove() {}, getContext: () => ({
      createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}
    }) })
  };
  Object.assign(globalThis, { window, document });
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  t.mock.method(globalThis, "fetch", async url => {
    if (beforeFetch) await beforeFetch(url);
    const view = new DataView(new ArrayBuffer(1024));
    view.setUint32(0, 0x46546c67, true);
    view.setUint32(8, view.byteLength, true);
    view.setUint8(12, Number(url.includes("potter")));
    view.setUint8(13, Number(url.includes("-lite")));
    return { ok: true, arrayBuffer: async () => view.buffer };
  });
  const { readyPromise } = initGlbLoader();
  if (!pending) await readyPromise;
  return { ...groups, window, readyPromise, title };
}

test("hidden characters pause and reappear in the current gesture and carrying pose", async t => {
  const { potter, window } = await start(t);
  const hand = potter.getObjectByName("J_Bip_L_Hand");
  const tick = now => window.__glbTickFn(1 / 60, now);
  tick(1000);
  assert.equal(hand.position.y, 0);
  assert.ok(!window.__potterHandAnchor?.valid);

  potter.visible = true;
  tick(1100);
  assert.equal(hand.position.y, 1);

  potter.visible = false;
  window.__potterAnimState = { carrying: true, moveK: 1 };
  tick(2000);
  assert.equal(hand.position.y, 1);
  assert.ok(!window.__potterHandAnchor?.valid);

  potter.position.x = 8;
  potter.visible = true;
  tick(8000);
  assert.equal(hand.position.y, 2);
  assert.equal(window.__potterHandAnchor.x, 8);
  assert.ok(Math.abs(window.__potterHandAnchor.y - 7.04) < 1e-6);

  // Normal transitions stay smooth. A fade interrupted by sitting down
  // must not resume several seconds later with hands still raised.
  window.__potterAnimState = { carrying: false, moveK: 0 };
  tick(8016);
  assert.ok(hand.position.y > 1 && hand.position.y < 2);
  potter.visible = false;
  tick(8032);
  potter.visible = true;
  tick(14000);
  assert.equal(hand.position.y, 1);
});

test("changing quality releases the replaced rig's shared bone texture and keeps its contact shadow", async t => {
  const { potter, window } = await start(t);
  const oldModel = potter.children[0];
  const disc = potter.getObjectByName("CharacterContactShadow");
  const skeleton = new T.Skeleton([oldModel.getObjectByName("J_Bip_L_Hand")]);
  skeleton.boneTexture = new T.DataTexture();
  let released = 0;
  skeleton.boneTexture.addEventListener("dispose", () => { released++; });
  for (let i = 0; i < 2; i++) {
    const skin = new T.SkinnedMesh();
    skin.skeleton = skeleton;
    oldModel.add(skin);
  }
  await window.__reloadCharacterTier("lite");
  assert.equal(released, 1);
  assert.equal(oldModel.parent, null);
  assert.equal(potter.getObjectByName("CharacterContactShadow"), disc);
  potter.visible = true;
  window.__glbTickFn(1 / 60, 1000);
  assert.equal(potter.getObjectByName("J_Bip_L_Hand").position.y, 1);
});

test("a late lite decode cannot replace the newer HD selection or leak its resources", async t => {
  let finish, released = 0;
  const { potter, window } = await start(t, {
    parse(gltf, done) {
      if (gltf.scene.name !== "lite" || finish) return done();
      const mesh = new T.Mesh();
      mesh.material.map = new T.Texture();
      for (const resource of [mesh.geometry, mesh.material, mesh.material.map]) {
        resource.addEventListener("dispose", () => { released++; });
      }
      gltf.scene.add(mesh);
      finish = done;
    }
  });
  const earlier = window.__reloadCharacterTier("lite");
  await new Promise(setImmediate);
  assert.ok(finish);
  await window.__reloadCharacterTier("hd");
  finish();
  await earlier;
  await window.__reloadCharacterTier("hd");
  assert.equal(potter.children[0].name, "hd");
  assert.equal(released, 3);
});

test("auto downgrade during startup transfers readiness to the latest model when the initial decode is still pending", async t => {
  const requests = [], late = [];
  const { potter, window, title, readyPromise } = await start(t, {
    pending: true,
    beforeFetch(url) {
      requests.push(url);
    },
    parse(gltf, done) {
      if (gltf.scene.name === "hd") late.push(done);
      else done();
    }
  });
  await new Promise(setImmediate);
  assert.equal(late.length, 1);
  let ready = false;
  readyPromise.then(() => { ready = true; });
  await window.__reloadCharacterTier("lite");
  assert.ok(ready);
  late[0]();
  await new Promise(setImmediate);
  assert.equal(requests.length, 2);
  assert.equal(title.textContent, "小陶匠已就绪");
  assert.equal(potter.children[0].name, "lite");
});

test("a failed startup can retry the same tier after the model becomes available", async t => {
  let fail = true;
  const timeouts = [];
  t.mock.method(globalThis, "setTimeout", (fn, delay) => {
    if (delay >= 1400) timeouts.push(fn);
  });
  const { potter, window, title, readyPromise } = await start(t, {
    pending: true,
    beforeFetch(url) {
      if (fail && url.includes("potter.glb")) throw new Error("synthetic failure");
    }
  });
  for (let i = 0; i < 4; i++) {
    await new Promise(setImmediate);
    timeouts.shift()();
  }
  await readyPromise;
  assert.match(title.textContent, /小陶匠载入失败/);
  fail = false;
  await window.__reloadCharacterTier("hd");
  assert.equal(title.textContent, "小陶匠已就绪");
  assert.equal(potter.children[0].name, "hd");
});

test("missing lite asset keeps its existing HD fallback and a same-tier retry repairs that slot", async t => {
  let missing = true;
  const requests = [];
  const { potter, window } = await start(t, {
    beforeFetch(url) {
      requests.push(url);
      if (missing && url.includes("potter-lite")) throw new Error("lite temporarily unavailable");
    }
  });
  t.mock.method(globalThis, "setTimeout", fn => { queueMicrotask(fn); });
  const original = potter.children[0];
  await window.__reloadCharacterTier("lite");
  assert.equal(potter.children[0], original);
  missing = false;
  requests.length = 0;
  await window.__reloadCharacterTier("lite");
  assert.equal(requests.length, 1);
  assert.equal(potter.children[0].name, "lite");
});
