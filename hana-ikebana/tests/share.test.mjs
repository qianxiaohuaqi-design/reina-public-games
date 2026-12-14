import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWork, addStem } from '../src/model.js'
import { pack, unpack } from '../src/library.js'
test('a gift carries only the arrangement and intentionally entered greeting', () => {
  const w = createWork(false)
  w.title = '故乡'
  addStem(w, 'rose', { seed: 13, memory: '只给自己', source: 'private', color: '#ccaaee', x: 0.21 })
  const link = pack(w, { paper: 1, ribbon: 2, message: '花开了', from: '小花' })
  const gift = unpack(link)
  assert.ok(link.length < 1800)
  assert.equal(gift.card.message, '花开了')
  assert.equal(gift.work.stems[0].color, '#ccaaee')
  assert.equal(gift.work.stems[0].x, 0.21)
  assert.equal(gift.work.stems[0].source, '')
  for (const secret of ['只给自己', 'private', '故乡']) assert.ok(!JSON.stringify(gift).includes(secret))
})
test('refuse invalid arrangements before rendering', () => {
  for (const input of ['#', '!', 'a'.repeat(20001), 'junk']) assert.throws(() => unpack(input))
  const w = createWork(false)
  w.stems.push({ kind: 'broken' })
  assert.throws(() => unpack(pack(w, {})))
})
test('removing an earlier flower must not move remaining stems when unwrapped', () => {
  const w = createWork()
  w.stems.shift()
  const { work } = unpack(pack(w, {}))
  assert.deepEqual(
    work.stems.map((f) => f.id),
    [2, 3, 4],
  )
  assert.equal(work.nextId, 5)
})
