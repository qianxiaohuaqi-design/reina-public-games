import assert from "node:assert/strict";
import test from "node:test";

import { initGlbLoader } from "../src/core/glb-loader.js";

function element() {
  const selectors = new Map();
  return {
    children: [],
    style: {},
    classList: { add() {}, remove() {}, toggle() {} },
    querySelector(selector) {
      if (!selectors.has(selector)) selectors.set(selector, element());
      return selectors.get(selector);
    },
    appendChild(child) { this.children.push(child); },
    setAttribute() {},
    addEventListener(type, handler) { this[type] = handler; },
    remove() {}
  };
}

function installGlobals(t, globals) {
  for (const [name, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }
}

test("only the potter model is requested and mounted", async (t) => {
  const requests = [];
  const mounted = [];
  const title = element();
  const document = { body: element(), createElement: element, getElementById: () => title };
  document.body.classList.contains = () => true;
  const THREE = {
    GLTFLoader: class {
      parse(_, __, onLoad) {
        onLoad({ scene: { traverse() {}, updateMatrixWorld() {}, position: { y: 0 }, scale: { y: 1, multiplyScalar() {} } } });
      }
    },
    Box3: class {
      min = { y: 0 };
      setFromObject() { return this; }
      getSize(size) { size.y = 5; }
    },
    Vector3: class {}
  };
  const bytes = new ArrayBuffer(1024);
  const header = new DataView(bytes);
  header.setUint32(0, 0x46546c67, true);
  header.setUint32(4, 2, true);
  header.setUint32(8, bytes.byteLength, true);
  const response = { ok: true, arrayBuffer: async () => bytes };
  let finishDownloads;
  const downloads = new Promise((resolve) => { finishDownloads = resolve; });
  installGlobals(t, {
    document,
    window: {
      THREE,
      __ceramicsEngine: { getThreeContext: () => ({ threeOK: true, THREE }) },
      __npcApi: { replaceWithGLB: (_, slot) => mounted.push(slot) }
    },
    fetch(url) { requests.push(url); return downloads; }
  });

  const { readyPromise } = initGlbLoader();
  await new Promise(setImmediate);
  const started = requests.slice();
  finishDownloads(response);
  await readyPromise;

  assert.deepEqual(started.map((url) => url.split("?")[0].split("/").at(-1)).sort(), ["potter.glb"]);
  assert.deepEqual(mounted.sort(), ["potter"]);
  assert.equal(title.textContent, "小陶匠已就绪");
});
