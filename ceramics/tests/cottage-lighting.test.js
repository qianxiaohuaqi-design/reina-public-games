import test from "node:test";
import assert from "node:assert/strict";
import "../public/vendor/three/three.min.js";
import { createCottageLighting } from "../src/core/cottage-lighting.js";

const T = globalThis.THREE;
test("one point-light count across title, door, wheel and unlocked rooms, even with lamps switched off", () => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  const gallery = new T.Group();
  scene.add(gallery);
  const lamps = Array.from({length:9}, (_,i) => {
    const lamp = new T.PointLight(0xffe8c4, .7, 12, 2);
    lamp.position.set(i*3,4,0);
    (i>=4 ? gallery : scene).add(lamp);
    return lamp;
  });
  lamps[0].layers.enable(27);
  const draw = createCottageLighting(T,scene,camera);
  const lit = [];
  const renderer = {render(s,c) {
    lit.length = 0;
    s.traverseVisible(o=>{if (o.isPointLight && o.layers.test(c.layers)) lit.push([o.position.x,o.intensity])});
  }};
  camera.layers.set(27);
  let compiled = 0;
  renderer.compile = (s,c) => {
    compiled++;
    renderer.render(s,c);
    assert.equal(lit.length,4);
    lit.length=0;
  };
  draw(renderer, camera.position, false, true);
  assert.equal(compiled, 1);
  draw(renderer, camera.position, false);
  assert.equal(lit.length,4);
  assert.deepEqual(lit.filter(l=>l[1]),[[0,.7]]);
  camera.layers.set(0);
  gallery.visible=false;
  lamps[0].visible=false;
  draw(renderer,camera.position,false);
  assert.equal(lit.length,4);
  assert.deepEqual(lit.filter(l=>l[1]),[[3,.7],[6,.7],[9,.7]]);
  gallery.visible=true;
  draw(renderer,{x:24,z:0},false);
  assert.equal(lit.length,4);
  assert.ok(lit.some(l=>l[0]===24 && l[1]===.7));
  assert.ok(!lit.some(l=>l[0]===3 && l[1]));
  assert.equal(compiled, 1);
  assert.equal(lamps[0].visible,false);
  assert.ok(lamps.slice(1).every(l=>l.visible && l.intensity===.7));
  draw(renderer,camera.position,true);
  assert.equal(lit.length,1);
  assert.throws(()=>draw({render(){throw Error("interrupted")}},camera.position,false),/interrupted/);
  assert.ok(lamps.slice(1).every(l=>l.visible && l.intensity===.7));
});

test("a shader warmup failure still draws the title", () => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  let frames = 0;
  createCottageLighting(T,scene,camera)({
    compile() { throw new Error("unsupported"); },
    render() { frames++; }
  }, camera.position, false, true);
  assert.equal(frames,1);
});
