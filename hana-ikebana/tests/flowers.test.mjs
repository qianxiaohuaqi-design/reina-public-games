import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3 } from 'three'
import { makeFlower, disposeFlower } from '../src/flowers.js'

const stem = {
  seed: 471,
  x: -0.09,
  y: 0.41,
  z: 0.04,
  bend: 0.25,
  turn: 0.1,
  open: 0.86,
  scale: 1,
  leaves: 0.8,
}
const hitsAt = (object, { x, y, z }) => {
  object.updateMatrixWorld(true)
  return new Raycaster(new Vector3(x, y, z + 1), new Vector3(0, 0, -1)).intersectObject(object, true)
}
test('a poppy has a pickable centre, stem foot and hand-sized cupped corolla', () => {
  const plant = makeFlower({ ...stem, kind: 'poppy' })
  assert.ok(plant.isGroup)
  assert.ok(hitsAt(plant, stem).length)
  assert.ok(hitsAt(plant, { x: 0, y: 0.001, z: 0 }).length)
  const bounds = new Box3().setFromObject(plant)
  assert.ok(bounds.max.y > 0.435 && bounds.max.y < 0.51)
  disposeFlower(plant)
})

const species = [
  'bougainvillea',
  'poppy',
  'peony',
  'tulip',
  'rose',
  'hydrangea',
  'orchid',
  'daisy',
  'eucalyptus',
  'delphinium',
]
const flat = { ...stem, x: 0, z: 0, bend: 0 }
test('the poppy centre has a shaded green ovary, amber anthers and pale pollen even with its petals removed', () => {
  for (const lite of [false, true]) {
    const plant = makeFlower({ ...flat, kind: 'poppy', lite, pruned: ['P0', 'P1', 'P2', 'P3'] })
    const {
      index,
      attributes: { color },
    } = plant.children[0].geometry
    const { start, count } = plant.userData.parts.find((p) => p.id === 'F0')
    const shades = new Set()
    for (let i = 3 * start; i < (start + count) * 3; i++) {
      const j = index.getX(i)
      const r = color.getX(j),
        g = color.getY(j),
        b = color.getZ(j)
      if (g > r * 1.6) shades.add('green')
      if (r > 0.45 && r > g * 3) shades.add('amber')
      if (r > 0.7 && g > 0.48 && b > 0.15) shades.add('cream')
    }
    disposeFlower(plant)
    assert.deepEqual(shades, new Set(['green', 'amber', 'cream']))
  }
})

test('bracts, leaves and grass have thicker bases and more translucent margins', () => {
  for (const [kind, type] of [
    ['bougainvillea', 'petal'],
    ['rose', 'leaf'],
    ['eucalyptus', 'leaf'],
    ['grass', ''],
  ]) {
    const plant = makeFlower({ ...flat, kind })
    const {
      index,
      attributes: { tissue },
    } = plant.children[0].geometry
    const part = plant.userData.parts.find((p) => p.type === type)
    const values = []
    for (let i = 3 * (part?.start ?? 0); i < (part ? 3 * (part.start + part.count) : index.count); i++)
      values.push(tissue.getX(index.getX(i)))
    disposeFlower(plant)
    assert.ok(Math.max(...values) - Math.min(...values) > 0.18, kind)
  }
})

test('catalogue renders ten distinct, pickable plant forms with visible optional foliage', () => {
  const designs = new Set()
  for (const kind of species) {
    const plant = makeFlower({ ...flat, kind, leaves: 1 })
    const pruned = makeFlower({ ...flat, kind, leaves: 0 })
    const [branch] = plant.children
    assert.ok(hitsAt(plant, flat).length, kind + ' centre')
    assert.ok(hitsAt(plant, { x: 0, y: 0.0005, z: 0 }).length, kind + ' foot')
    const coords = branch.geometry.attributes.position.array
    designs.add(coords.join())
    assert.ok(
      coords.length > pruned.children[0].geometry.attributes.position.array.length,
      kind + ' leaf removal',
    )
    disposeFlower(plant)
    disposeFlower(pruned)
  }
  assert.equal(designs.size, species.length)
})

test('each outer rosette petal has an unbroken outline with more samples along the curved lip than at its base', () => {
  for (const kind of ['rose', 'peony']) {
    const plant = makeFlower({ ...flat, kind, open: 1 })
    const {
      index,
      attributes: { uv },
    } = plant.children[0].geometry
    const part = plant.userData.parts.find((p) => p.id === 'P0')
    const edges = new Map()
    for (let i = part.start; i < part.start + part.count; i++) {
      for (let j = 0; j < 3; j++) {
        const a = index.getX(i * 3 + j),
          b = index.getX(i * 3 + ((j + 1) % 3))
        const key = Math.min(a, b) + '/' + Math.max(a, b)
        edges.set(key, (edges.get(key) || 0) + 1)
      }
    }
    const boundary = [...edges].filter(([, n]) => n === 1).map(([key]) => key.split('/').map(Number))
    const nearEdge = (n) => Math.min(Math.abs(n - 0.012), Math.abs(n - 0.488)) < 0.00001
    for (const [a, b] of boundary)
      assert.ok(
        [a, b].every((j) => nearEdge(uv.getX(j)) || nearEdge(uv.getY(j))),
        kind + ' internal seam',
      )
    const lip = boundary.filter((e) => e.every((j) => uv.getY(j) > 0.487))
    const base = boundary.filter((e) => e.every((j) => uv.getY(j) < 0.013))
    disposeFlower(plant)
    assert.ok(lip.length > base.length, kind)
  }
})

test('the daisy disk keeps pale floret tips above the amber base at each detail level', () => {
  for (const lite of [false, true]) {
    const plant = makeFlower({ ...flat, kind: 'daisy', lite })
    const {
      index,
      attributes: { color },
    } = plant.children[0].geometry
    const part = plant.userData.parts.find((p) => p.id === 'F0')
    const grains = new Set()
    for (let i = 3 * part.start; i < 3 * (part.start + part.count); i++) {
      const j = index.getX(i)
      if (color.getX(j) > 0.74 && color.getY(j) > 0.53 && color.getZ(j) > 0.09) grains.add(j)
    }
    disposeFlower(plant)
    assert.ok(grains.size > 25)
  }
})

test('saved specimens rebuild without reseeding, including pigmentation and bends', () => {
  const s = { ...stem, kind: 'bougainvillea', color: '#de725d' }
  const first = makeFlower(s),
    repeat = makeFlower({ ...s })
  const recolored = makeFlower({ ...s, color: '#9B6ADE' })
  const changed = makeFlower({ ...s, bend: -0.27 })
  const data = (g) => g.children[0].geometry.attributes
  assert.deepEqual(data(first).position.array, data(repeat).position.array)
  assert.deepEqual(data(first).color.array, data(repeat).color.array)
  assert.notDeepEqual(data(first).color.array, data(recolored).color.array)
  assert.notDeepEqual(data(first).position.array, data(changed).position.array)
  ;[first, repeat, recolored, changed].forEach(disposeFlower)
})

test('at full edits both LODs stay finite, under budget, and touch the stem origin', () => {
  for (const kind of species) {
    for (const lite of [false, true]) {
      const plant = makeFlower({
        kind,
        lite,
        seed: 12732,
        x: 0.5,
        y: 0.12,
        z: -0.32,
        turn: -Math.PI,
        bend: 1,
        open: 0,
        scale: 1.6,
        leaves: 1,
      })
      assert.equal(plant.children.length, 1, kind + ' calls')
      const { geometry: g } = plant.children[0]
      assert.ok(g.index.count / 3 <= (lite ? 4000 : 18000), kind + ' budget ' + g.index.count / 3)
      for (const attr of Object.values(g.attributes)) assert.ok(attr.array.every(Number.isFinite), kind)
      const root = new Vector3()
      const a = g.attributes.position
      let distance = Infinity
      for (let i = 0; i < a.count; i++)
        distance = Math.min(distance, root.fromBufferAttribute(a, i).length())
      assert.ok(distance < 0.004, kind)
      disposeFlower(plant)
    }
  }
})

test('removing flowers releases one geometry at a time and disposes the atlas with its last user', () => {
  const a = makeFlower({ ...stem, kind: 'poppy' }),
    b = makeFlower({ ...stem, kind: 'rose' })
  let atlas = 0,
    material = 0,
    geometries = 0
  const mat = a.children[0].material
  assert.equal(mat, b.children[0].material)
  mat.map.addEventListener('dispose', () => atlas++)
  mat.addEventListener('dispose', () => material++)
  for (const f of [a, b]) f.children[0].geometry.addEventListener('dispose', () => geometries++)
  disposeFlower(a)
  disposeFlower(a)
  assert.deepEqual([atlas, material, geometries], [0, 0, 1])
  disposeFlower(b)
  assert.deepEqual([atlas, material, geometries], [1, 1, 2])
})

test('veins carry relief, pigment and transmission independently in the shared 1 MiB atlas', () => {
  const plant = makeFlower({ ...stem, kind: 'poppy' })
  const { material } = plant.children[0]
  try {
    assert.equal(material.transparent, false)
    const { data, width, height } = material.map.image
    assert.ok(data.byteLength <= 1024 ** 2)
    // Sample the interiors of the four tissues, avoiding the padded boundaries.
    for (const tile of [0, 1, 2, 3]) {
      const relief = new Set(),
        tint = new Set(),
        transmission = new Set()
      let independent = 0
      for (let i = 10; i < 240; i++) {
        const y = (tile >> 1) * (height / 2) + 122
        const p = 4 * (y * width + (tile % 2) * (width / 2) + i)
        relief.add(data[p])
        tint.add(data[p + 1])
        transmission.add(data[p + 2])
        if (data[p] !== data[p + 1]) independent++
      }
      assert.ok(independent > 100 && relief.size > 20 && tint.size > 20, 'tissue ' + tile)
      if (tile < 3) assert.ok(transmission.size > 12, 'thin tissue ' + tile)
    }
  } finally {
    disposeFlower(plant)
  }
})

test('the accent blade is one continuous arch passing through the authored tip', () => {
  const spec = { ...stem, x: 0.43, y: 0.12, z: 0.01, bend: 0.04, kind: 'grass', open: 1 }
  const grass = makeFlower(spec)
  const bounds = new Box3().setFromObject(grass)
  assert.ok(bounds.max.y > 0.17 && bounds.max.y < 0.24)
  assert.ok(Math.abs(bounds.max.x - 0.43) < 0.001)
  assert.ok(bounds.max.z - bounds.min.z < 0.035)
  disposeFlower(grass)
})
