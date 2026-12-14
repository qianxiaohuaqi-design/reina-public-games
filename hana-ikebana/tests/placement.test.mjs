import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as model from '../src/model.js'
test('the straight section extends past the lip for narrow vases at all scales', () => {
  for (const [vessel, lip] of [
    ['glass', 0.182],
    ['celadon', 0.212],
  ])
    for (const size of [0.72, 1, 1.35]) {
      const w = { ...model.createWork(), vessel, size }
      const [x, y, z] = model.rootPoint(w, 5)
      assert.ok(y > lip * size && Math.hypot(x, z) < 0.011 * size)
    }
})
test('settle a new flower away from a coincident head in one reversible edit', () => {
  const w = model.createWork(false)
  const a = model.addStem(w, 'rose', { x: 0.1, y: 0.32, z: 0.04 })
  const [x, y, z] = model.rootPoint(w, 1),
    [x2, y2, z2] = model.rootPoint(w, 2)
  const h = model.history(w)
  h.commit((d) => {
    const b = model.addStem(d, 'rose', { x: 0.1 + x - x2, y: 0.32 + y - y2, z: 0.04 + z - z2 })
    model.settle(d, b.id)
  })
  const b = h.value.stems[1]
  assert.ok(Math.hypot(a.x + x - b.x - x2, a.y + y - b.y - y2, a.z + z - b.z - z2) > 0.055)
  assert.deepEqual(a, h.value.stems[0])
  h.undo()
  assert.equal(h.value.stems.length, 1)
  h.redo()
  assert.deepEqual(h.value.stems[1], b)
})
test('separated heads retain exact requested placement', () => {
  const w = model.createWork(false)
  model.addStem(w, 'tulip', { y: 0.51 })
  model.addStem(w, 'daisy', { y: 0.13 })
  const copy = structuredClone(w)
  model.settle(w, 2)
  assert.deepEqual(w, copy)
})
