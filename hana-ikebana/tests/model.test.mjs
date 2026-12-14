import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWork, history, addStem, alterStem, rootPoint, trimStem } from '../src/model.js'

test('turn three drag previews into one reversible placement and allow a new branch after undo', () => {
  const h = history(createWork(false))
  h.commit((w) => addStem(w, 'poppy', { x: 0.1, y: 0.3, z: 0.11 }))
  const id = h.value.stems[0].id
  h.begin()
  for (let x of [0.17, 0.23, 0.29]) h.preview((w) => alterStem(w, id, { x }))
  h.finish()
  assert.equal(h.value.stems[0].x, 0.29)
  h.undo()
  assert.equal(h.value.stems[0].x, 0.1)
  h.redo()
  assert.equal(h.value.stems[0].x, 0.29)
  h.undo()
  h.commit((w) => trimStem(w, id, 0.7))
  assert.equal(h.value.stems[0].y, 0.21)
  assert.ok(!h.canRedo)
  h.undo()
  h.undo()
  assert.equal(h.value.stems.length, 0)
})
