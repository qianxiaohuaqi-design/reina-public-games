import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3, Raycaster } from 'three'
import { makeFlower, disposeFlower, updateBotany } from '../src/flowers.js'

const sample = { seed: 335, x: 0.13, y: 0.41, z: -0.041, open: 0.79, leaves: 1, scale: 1.1, bend: -0.24 }
const species = [
  'poppy',
  'bougainvillea',
  'peony',
  'rose',
  'tulip',
  'orchid',
  'hydrangea',
  'daisy',
  'delphinium',
  'eucalyptus',
  'grass',
]
const ids = (plant) => plant.userData.parts.map((x) => x.id)
function points(plant, part) {
  const result = []
  const g = plant.children[0].geometry
  for (let i = 3 * part.start; i < 3 * (part.start + part.count); i++) {
    const p = new Vector3().fromBufferAttribute(g.attributes.position, g.index.getX(i))
    result.push(p.x, p.y, p.z)
  }
  return result
}

test('cutting an outer poppy petal preserves the centre, other petals and growth line', () => {
  const a = makeFlower({ ...sample, kind: 'poppy' })
  const petal = a.userData.parts.find((p) => p.type === 'petal')
  const b = makeFlower({ ...sample, kind: 'poppy', pruned: [petal.id] })
  assert.deepEqual(
    ids(b),
    ids(a).filter((id) => id !== petal.id),
  )
  for (const part of b.userData.parts) {
    assert.deepEqual(
      points(b, part),
      points(
        a,
        a.userData.parts.find((q) => q.id === part.id),
      ),
    )
  }
  assert.deepEqual(a.userData.path, b.userData.path)
  assert.equal(a.children[0].geometry.index.count - b.children[0].geometry.index.count, 3 * petal.count)
  ;[a, b].forEach(disposeFlower)
})
test('both resolutions expose the same distinct cut targets in triangle units and local paths', () => {
  for (const kind of species) {
    const a = makeFlower({ ...sample, kind }),
      b = makeFlower({ ...sample, kind, lite: true })
    assert.deepEqual(ids(a), ids(b), kind)
    assert.equal(new Set(ids(a)).size, ids(a).length, kind)
    for (const g of [a, b]) {
      const { parts, path } = g.userData
      assert.ok(path.length >= 20 && path.every((x) => x.isVector3))
      assert.ok(path[0].length() < 1e-6)
      assert.ok(path.at(-1).distanceTo(new Vector3(sample.x, sample.y, sample.z)) < 1e-6)
      let end = 0
      const idsSeen = new Set()
      for (const part of parts) {
        assert.match(part.id, /^[a-zA-Z0-9]{1,12}$/)
        assert.ok(!part.parent || idsSeen.has(part.parent), kind + ' parent ' + part.id)
        idsSeen.add(part.id)
        assert.ok(part.start >= end && part.count > 0, kind + ' face range ' + part.id)
        end = part.start + part.count
        assert.ok(end <= g.children[0].geometry.index.count / 3)
        assert.ok(part.point.length === 3 && part.point.every(Number.isFinite))
      }
      if (kind !== 'grass')
        assert.ok(
          parts.some((x) => x.type === 'leaf'),
          kind,
        )
      if (!['grass', 'eucalyptus'].includes(kind))
        assert.ok(
          parts.some((x) => x.type === 'bloom'),
          kind,
        )
      disposeFlower(g)
    }
  }
})
test('a woody side branch carries its own blooms and leaves through a cut and graft', () => {
  const spec = { ...sample, kind: 'bougainvillea' }
  const plant = makeFlower(spec)
  const parts = plant.userData.parts
  const id = parts.find((x) => x.type === 'branch').id
  const branch = new Set([id])
  for (const part of parts) if (branch.has(part.parent)) branch.add(part.id)
  const detached = parts.filter((x) => branch.has(x.id))
  assert.ok(detached.some((x) => x.type === 'bloom') && detached.some((x) => x.type === 'leaf'))
  const trimmed = makeFlower({ ...spec, pruned: [id] })
  assert.deepEqual(
    ids(trimmed),
    ids(plant).filter((x) => !branch.has(x)),
  )
  const graft = makeFlower({ ...spec, y: 0.19, fragment: id })
  assert.deepEqual(ids(graft), Array.from(branch))
  assert.ok(graft.userData.path.at(-1).distanceTo(new Vector3(...graft.userData.parts[0].point)) < 1e-7)
  const blossom = detached.find((x) => x.type === 'bloom')
  const stalk = makeFlower({ ...spec, fragment: blossom.id, y: 0.15, pruned: [id] })
  assert.equal(stalk.userData.parts[0].id, blossom.id)
  assert.ok(stalk.userData.parts.every((x) => x.id === blossom.id || x.parent === blossom.id))
  ;[plant, trimmed, graft, stalk].forEach(disposeFlower)
})
test('rose and peony have a high, curled cup and a visibly narrower bud', () => {
  for (const kind of ['rose', 'peony']) {
    const spec = { ...sample, kind, x: 0, z: 0, scale: 1 }
    const bloom = makeFlower({ ...spec, open: 1 }),
      bud = makeFlower({ ...spec, open: 0 })
    assert.deepEqual(ids(bloom), ids(bud))
    const q = new Vector3(0, sample.y, 0)
    const tips = (g) =>
      g.userData.parts
        .filter((x) => x.type === 'petal')
        .flatMap((x) => {
          const list = points(g, x),
            result = []
          for (let i = 0; i < list.length; i += 3) result.push(new Vector3(...list.slice(i, i + 3)).sub(q))
          return result
        })
    const dimensions = (g) => {
      const out = tips(g)
      assert.ok(out.length > 1000, kind)
      const axis = out.reduce((sum, x) => sum.add(x), new Vector3()).normalize()
      let height = 0,
        radius = 0
      for (const x of out) {
        height = Math.max(height, x.dot(axis))
        radius = Math.max(radius, x.cross(axis).length())
      }
      return { height, radius }
    }
    const mature = dimensions(bloom),
      tight = dimensions(bud)
    assert.ok(mature.height > 0.048, kind + ' side depth ' + mature.height)
    assert.ok(tight.radius < mature.radius * 0.71, kind + ' bud ' + tight.radius)
    ;[bloom, bud].forEach(disposeFlower)
  }
})
test('a graft can be clipped again without regenerating the detached head', () => {
  const spec = { ...sample, kind: 'bougainvillea', fragment: 'F1' }
  const a = makeFlower(spec),
    b = makeFlower({ ...spec, pruned: ['F1'] })
  assert.ok(a.userData.parts.length > 0)
  assert.equal(b.userData.parts.length, 0)
  assert.ok(b.children[0].geometry.index.count > 0)
  ;[a, b].forEach(disposeFlower)
})
test('an exposed flower centre can be cut using a face picked from the front', () => {
  for (const kind of species.filter((k) => !['grass', 'eucalyptus'].includes(k))) {
    const plant = makeFlower({ kind, seed: 471, open: 0.86 })
    const ray = new Raycaster(),
      v = new Vector3(0, -0.16, -1).normalize()
    let seen = false
    for (let i = 0; i < 7 && !seen; i++)
      for (let j = -2; j <= 2 && !seen; j++) {
        ray.set(new Vector3(j * 0.009, 0.55 + i * 0.008, 1), v)
        const hit = ray.intersectObject(plant, true)[0]
        seen =
          hit &&
          plant.userData.parts.some(
            (part) =>
              part.type === 'bloom' && part.start <= hit.faceIndex && part.start + part.count > hit.faceIndex,
          )
      }
    assert.ok(seen, kind)
    disposeFlower(plant)
  }
})
test('local motion uses one clock per scene and a zero-wind state', () => {
  const p = makeFlower({ ...sample, kind: 'poppy' })
  const { geometry, material } = p.children[0]
  const shader = {
    uniforms: {},
    vertexShader: '#include <begin_vertex>',
    fragmentShader: '#include <lights_physical_pars_fragment>',
  }
  material.onBeforeCompile(shader)
  assert.match(shader.fragmentShader, /vec3 scattered/)
  assert.ok(geometry.attributes.flutter.array.some((n) => n > 0))
  updateBotany(3, 0.8)
  assert.equal(shader.uniforms.botanyWind.value, 0.8)
  assert.equal(shader.uniforms.botanyTime.value, 3)
  updateBotany(0, 0)
  assert.equal(shader.uniforms.botanyWind.value, 0)
  disposeFlower(p)
})
