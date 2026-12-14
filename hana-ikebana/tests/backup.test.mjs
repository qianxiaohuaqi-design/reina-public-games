import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readBackup } from '../src/backup.js'
import { createWork } from '../src/model.js'
test('backup preserves a private note, rejects remote images and damaged names', () => {
  const w = createWork()
  w.stems[1].memory = '在湖边'
  const b = {
    version: 1,
    works: [{ id: '1', work: w, at: 1234, cover: 'data:image/jpeg;base64,YWJj' }],
    pictures: [],
  }
  assert.equal(readBackup(JSON.stringify(b)).works[0].work.stems[1].memory, '在湖边')
  b.works[0].cover = 'https://example.org/tracking.gif'
  assert.throws(() => readBackup(JSON.stringify(b)))
  b.works[0].cover = 'data:image/jpeg;base64,YWJj'
  b.works[0].id = 'bad"onclick'
  assert.throws(() => readBackup(JSON.stringify(b)))
})
