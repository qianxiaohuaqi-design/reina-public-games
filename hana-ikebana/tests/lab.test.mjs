import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isolate, inspectMask, chooseSeed } from '../src/lab/matte.js'

function photo(w, h, fn) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) data.set(fn(i % w, Math.floor(i / w)), 4 * i)
  return { data, width: w, height: h }
}

test('Picking one pink flower leaves a separate identical flower and a green field transparent', () => {
  const input = photo(220, 144, (x, y) =>
    Math.hypot(x - 160, y - 70) < 27 || Math.hypot(x - 60, y - 70) < 26
      ? [225, 70, 130, 255]
      : [50, 107, 68, 255],
  )
  const seed = chooseSeed(input)
  assert.equal(input.data[4 * (seed.y * 220 + seed.x)], 225)
  const matte = isolate(input, { x: 160, y: 70 })
  assert.equal(matte[70 * 220 + 160], 255)
  assert.equal(matte[70 * 220 + 60], 0)
  assert.equal(matte[70 * 220 + 12], 0)
  const info = inspectMask(input, matte)
  assert.equal(info.color, '#e14682')
  assert.ok(info.w >= 52 && info.w <= 57)
  assert.ok(Math.abs(info.cx - 160) < 1)
})

test('A small ivory flower on dark green can be isolated without borrowing the field', () => {
  const input = photo(220, 210, (x, y) =>
    Math.hypot(x - 110, y - 112) < 11 ? [255, 249, 239, 255] : [60, 125, 80, 255],
  )
  const matte = isolate(input, { x: 110, y: 112 })
  const info = inspectMask(input, matte)
  assert.equal(info.color, '#fff9ef')
  assert.ok(info.total > 340 && info.total < 390)
})

test('Manual crop and original alpha bound the segmentation', () => {
  const input = photo(20, 20, (x, y) => [200, 32, 83, x < 8 ? 0 : 255])
  const matte = isolate(input, { x: 8, y: 13 }, 100, { x: 5, y: 5, w: 10, h: 10 })
  assert.equal(matte[13 * 20 + 7], 0)
  assert.equal(matte[13 * 20 + 9], 255)
  assert.equal(matte[13 * 20 + 15], 0)
  assert.equal(inspectMask(input, new Uint8Array(400)), null)
})

test('Isolating the outer petals also keeps a contrasting flower heart', () => {
  const input = photo(220, 210, (x, y) => {
    const distance = Math.hypot(x - 109, y - 112)
    return distance < 19 ? [240, 183, 10, 255] : distance < 66 ? [218, 51, 99, 255] : [14, 65, 52, 255]
  })
  const matte = isolate(input, { x: 69, y: 116 })
  assert.equal(matte[112 * 220 + 109], 255)
  assert.ok(inspectMask(input, matte).total > 13200)
})

test('A white petal is not merged into a pale backdrop', () => {
  const input = photo(160, 160, (x, y) =>
    Math.hypot(x - 80, y - 80) < 30 ? [254, 252, 249, 255] : [226, 226, 226, 255],
  )
  const info = inspectMask(input, isolate(input, { x: 80, y: 80 }, 58))
  assert.ok(info.total > 2700 && info.total < 2950)
  assert.equal(info.color, '#fefcf9')
})

test('A close pink rose and purple bougainvillea prefer their own reference over a leaf', async () => {
  const { default: sharp } = await import('sharp')
  const { suggest } = await import('../src/lab/match.js')
  for (const [type, px, py, strength] of [
    ['bougainvillea', 0.445, 0.354, 90],
    ['rose', 0.487, 0.458, 64],
  ]) {
    const {
      data,
      info: { width, height },
    } = await sharp('public/photos/' + type + '.webp')
      .resize(448, 448, { fit: 'inside' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    const input = { width, height, data },
      mask = isolate(input, { x: px * width, y: py * height }, strength)
    const recommended = suggest(input, mask)
    assert.equal(recommended, type)
  }
})
