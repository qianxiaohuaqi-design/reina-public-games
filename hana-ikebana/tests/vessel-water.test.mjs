import { Box3 } from 'three'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWork } from '../src/model.js'
import { makeVessel } from '../src/vessel.js'

test('two disturbances expand independently from their contact points, lose energy and vanish', () => {
  const v = makeVessel(createWork())
  const { water } = v
  assert.equal(water.waves.length, 0)
  water.disturb(-0.07, 0.01)
  water.update(0.12, 0.12)
  const before = water.waves[0].clone()
  water.disturb(0.08, -0.02, 1.2)
  water.update(0.06, 0.18)
  const [first, second] = water.waves
  assert.deepEqual([first.x, first.y, second.x, second.y], [-0.07, 0.01, 0.08, -0.02])
  assert.ok(first.z > before.z && before.z > second.z && second.z > 0)
  assert.ok(first.w < before.w && first.w > 0)
  water.update(4, 4.18)
  assert.equal(water.waves.length, 0)
  v.dispose()
})

test('a dry vase and reduced motion never leave hidden ripples to replay later', () => {
  const v = makeVessel(createWork())
  const { water } = v
  water.disturb()
  water.update(0.02, 0.02, false)
  assert.equal(water.waves.length, 0)
  water.update(0.02, 0.04)
  water.disturb()
  v.fill(0)
  water.disturb()
  v.fill(0.75)
  assert.equal(water.waves.length, 0)
  v.dispose()
})

test('a submerged stem tracks the entering flower and reaches the floor when seated', () => {
  const w = { ...createWork(), vessel: 'glass', size: 1.4 }
  const v = makeVessel(w)
  const id = w.stems[0].id
  v.setInsertion(id, 0)
  const stem = v.g.children.find((mesh) => mesh.userData.submerged === id)
  assert.equal(stem.visible, false)
  v.setInsertion(id, 0.5, { x: 0, y: 0.32, z: 0 })
  assert.equal(stem.visible, true)
  v.g.updateMatrixWorld(true)
  const part = new Box3().setFromObject(stem, true)
  assert.ok(part.min.y > 0.09 && part.max.y >= 0.319)
  v.setInsertion(id, 1)
  v.g.updateMatrixWorld(true)
  const end = new Box3().setFromObject(stem, true)
  assert.ok(end.min.y < 0.03 && end.max.y > 0.26)
  v.dispose()
})

test('pouring into a dry bowl disturbs the water only once the level rises', () => {
  const v = makeVessel({ ...createWork(), water: 0 })
  v.fill(0.28, true)
  assert.equal(v.water.waves.length, 0)
  v.water.update(0.1, 0.1)
  assert.equal(v.water.waves.length, 1)
  v.water.update(0.5, 0.6)
  assert.equal(v.water.waves.length, 1)
  v.fill(0)
  v.fill(0.28, true)
  v.water.update(0.1, 0.7, false)
  assert.equal(v.water.waves.length, 0)
  v.dispose()
})
