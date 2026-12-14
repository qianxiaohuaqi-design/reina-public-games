import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { createWork, vessels } from '../src/model.js'
import { makeVessel } from '../src/vessel.js'
import { createStage } from '../src/stage.js'

function pot(kind, water = 0.5) {
  const w = createWork()
  return makeVessel({ ...w, vessel: kind, water })
}
test('water in all vessels starts level, stays bounded and responds to immediate edits', () => {
  for (const kind of Object.keys(vessels)) {
    const v = pot(kind, 0)
    const { m } = v.water
    assert.equal(m.visible, false)
    const low = m.position.y
    v.fill(1)
    const high = m.position.y
    assert.ok(high > low)
    assert.ok(m.visible)
    assert.ok(m.scale.x > 0 && m.scale.y > 0)
    v.fill(1.7)
    assert.equal(m.position.y, high)
    v.fill(0.33)
    assert.ok(Math.abs((m.position.y - low) / (high - low) - 0.33) < 1e-6)
    v.fill(-0.4)
    assert.equal(m.position.y, low)
    assert.equal(m.visible, false)
    v.dispose()
  }
})
test('animated pouring moves smoothly, can reverse and is interrupted by instant edits', () => {
  const v = pot('glass', 0),
    m = v.water.m
  const start = m.position.y
  v.fill(1, true)
  assert.equal(m.position.y, start)
  v.water.update(0.23, 0.23, true)
  const middle = m.position.y
  assert.ok(middle > start)
  assert.ok(m.visible)
  v.fill(1, true)
  v.water.update(0.13, 0.36, true)
  assert.ok(m.position.y > middle)
  v.fill(0, true)
  v.water.update(2, 2.36, true)
  assert.equal(m.position.y, start)
  assert.equal(m.visible, false)
  v.fill(0.92, true)
  v.water.update(0.16, 2.52, true)
  v.fill(0.25)
  const held = m.position.y
  v.water.update(3, 5.52, true)
  assert.equal(m.position.y, held)
  v.fill(1, true)
  v.water.update(0.025, 5.545, false)
  const quiet = m.position.y
  v.fill(1)
  assert.equal(m.position.y, quiet)
  assert.ok(middle < quiet)
  v.dispose()
})
test('real meshes can be reused in a gallery, then all owned texture and geometry handles close exactly once', () => {
  for (const kind of Object.keys(vessels)) {
    const scene = new Scene(),
      v = pot(kind)
    scene.add(v.g)
    const refs = new Map()
    function observe(obj) {
      if (!obj || refs.has(obj)) return
      refs.set(obj, 0)
      obj.addEventListener('dispose', () => refs.set(obj, refs.get(obj) + 1))
    }
    v.g.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.computeBoundingBox()
      assert.ok(Number.isFinite(o.geometry.boundingBox.max.y))
      observe(o.geometry)
      observe(o.material)
      for (const p of Object.values(o.material)) if (p?.isTexture) observe(p)
      if (o.isInstancedMesh) observe(o)
    })
    v.dispose()
    v.dispose()
    assert.equal(scene.children.length, 0)
    for (const [resource, count] of refs) assert.equal(count, 1, resource.type)
  }
})
test('white studio has an alpha-compatible shadow catcher, stable light and table lights follow weather', () => {
  const scene = new Scene(),
    update = createStage(scene)
  const cfg = { theme: 'glass', weather: 'sun', hour: 9, motion: true, wind: 0.45, quality: 3 }
  update(cfg, 0, false)
  const key = scene.children.find((o) => o.isDirectionalLight && o.castShadow)
  const receiver = scene.children.find((o) => o.isMesh && o.receiveShadow)
  const sun = key.intensity
  update({ ...cfg, weather: 'rain' }, 2, false)
  assert.ok(key.intensity < sun)
  update(cfg, 3, true)
  assert.ok(receiver.material.isShadowMaterial)
  const direction = key.position.clone()
  const lux = key.intensity
  scene.background = null
  update({ ...cfg, weather: 'storm', hour: 22, quality: 1 }, 4, true)
  assert.equal(scene.background, null)
  assert.ok(direction.distanceTo(key.position) < 0.0001)
  assert.equal(key.intensity, lux)
  update(cfg, 5, false)
  assert.equal(receiver.material.isShadowMaterial, undefined)
  update.dispose()
  assert.equal(scene.children.length, 0)
})
