import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as m from '../src/model.js'
import { pack, unpack } from '../src/library.js'

test('selectively remove a leaf, then undo and redo without shortening the main stem', () => {
  const h = m.history(m.createWork())
  const before = structuredClone(h.value)
  h.commit((w) => m.prune(w, { id: 1, type: 'leaf', part: 'L2' }))
  assert.deepEqual(h.value.stems[0].pruned, ['L2'])
  assert.equal(h.value.stems[0].y, before.stems[0].y)
  assert.equal(h.value.scraps.length, 1)
  h.undo()
  assert.deepEqual(h.value, before)
  h.redo()
  assert.equal(
    h.commit((w) => m.prune(w, { id: 1, type: 'leaf', part: 'L2' })),
    false,
  )
  assert.equal(h.value.scraps.length, 1)
  h.replace(m.createWork(false))
  assert.equal(h.value.scraps.length, 0)
})
test('rescue a bud, preserve its source, discard all cuttings from public gifts and load old gifts', () => {
  const w = m.createWork()
  w.stems[0].memory = 'me only'
  w.stems[0].source = 'personal'
  const original = pack(w, {})
  m.prune(w, { id: 1, type: 'bloom', part: 'F3' })
  const res = m.replant(w, w.scraps[0].key)
  assert.equal(res.fragment, 'F3')
  assert.equal(res.source, 'personal')
  assert.equal(w.scraps.length, 0)
  const copy = unpack(pack(w, {})).work
  assert.equal(copy.stems.at(-1).fragment, 'F3')
  assert.deepEqual(copy.stems[0].pruned, ['F3'])
  assert.ok(!JSON.stringify(copy).includes('me only'))
  assert.equal(unpack(original).work.stems.length, 4)
})
test('under a moving knife, protect the flower head and aim between samples of a thin stem', async () => {
  const { nearestCut } = await import('../src/shears.js')
  const path = [
    { x: 0, y: 210, h: 0 },
    { x: 40, y: 110, h: 0.2 },
    { x: 54, y: 10, h: 0.4 },
  ]
  const hit = nearestCut(path, 27, 133, 12)
  assert.ok(hit && hit.height > 0.13 && hit.height < 0.17)
  assert.equal(nearestCut(path, 95, 115, 12), null)
  assert.equal(nearestCut(path, 54, 10, 12), null)
})
test('a low, arching grass blade still shortens along its reach', () => {
  const w = m.createWork()
  const f = w.stems[3]
  assert.equal(m.prune(w, { id: f.id, type: 'stem', ratio: 0.62 }), true)
  assert.equal(f.x, 0.246)
  assert.ok(w.scraps.at(-1).length > 0.14)
  const token = pack(w, {})
  assert.equal(unpack(token).work.stems[3].x, f.x)
})
test('clearing one item from a full tray frees a unique slot for the next piece', async () => {
  const { freeSlot } = await import('../src/cuttings.js')
  const taken = [0, 1, 2, 4, 5, 6, 7].map((slot) => ({ slot }))
  assert.equal(freeSlot(taken), 3)
  assert.equal(freeSlot([]), 0)
})
