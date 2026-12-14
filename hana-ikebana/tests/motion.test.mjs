import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pagePoint } from '../src/motion.js'
test('pages lift free of the cover, turn around the bound edge and land on the other side', () => {
  for (const d of [-1, 1]) {
    const end = pagePoint(d, 0.193, 0.1, 1)
    assert.equal(Math.sign(end.x), -d)
    assert.ok(end.y > 0.021 && end.y < 0.045)
    for (let i = 0; i <= 10; i++) {
      const joint = pagePoint(d, 0, -0.15, i / 10)
      assert.ok(Math.abs(joint.x) < 0.0001 && Math.abs(joint.y - 0.026) < 0.001)
      assert.ok(pagePoint(d, 0.225, 0.15, i / 10).y > 0.02)
    }
    assert.ok(pagePoint(d, 0.21, 0.15, 0.5).y > 0.19)
  }
})
import { Vector3, Ray, Quaternion } from 'three'
import { guideFlower, placeFlower, advancePlacement, bendStem } from '../src/placing.js'
const V = (...a) => new Vector3(...a)
const F = { kind: 'poppy', id: 7, x: 0.16, y: 0.35, z: -0.08, seed: 1401, scale: 1 }
const root = V(-0.089, 0.015, 0.013)
const eye = V(-0.2, 0.96, 1.36)
const ray = new Ray(eye, root.clone().add(F).sub(eye).normalize())
const point = V(-0.37, 0.045, 0.13)
test('the drag pose and first free pose have the same root and petal, with no scale pop', () => {
  const held = guideFlower(ray, F, root, 'basin', 1)
  const tip = V().copy(F).applyQuaternion(held.rotation).add(held.position)
  assert.ok(ray.distanceToPoint(tip) < 1e-6)
  assert.ok(held.position.y > 0.054)
  const plan = placeFlower(F, root, 'basin', 1, held)
  const start = advancePlacement(plan, 0, 0.044)
  assert.ok(held.position.distanceTo(start.position) < 1e-6)
  assert.ok(held.rotation.angleTo(start.rotation) < 1e-6)
  assert.equal(start.scale, 1)
})
test('the click starts at the photo. Water entry precedes a single seat impulse and the stalk stays planted', () => {
  for (const kind of ['basin', 'stone', 'glass', 'celadon']) {
    const r = V(-0.01, { basin: 0.015, stone: 0.015, glass: 0.19, celadon: 0.22 }[kind], 0.01)
    const plan = placeFlower(F, r, kind, 1, point)
    const first = advancePlacement(plan, 0, 0.041)
    assert.ok(
      V()
        .copy(F)
        .multiplyScalar(first.scale)
        .applyQuaternion(first.rotation)
        .add(first.position)
        .distanceTo(point) < 1e-5,
    )
    const events = []
    for (let i = 1; i <= 85; i++) {
      const p = advancePlacement(plan, i * 0.013, 0.041)
      if (p.wet) events.push('water')
      if (p.seat) events.push('seat')
      if (i * 0.013 > 0.8) assert.ok(p.position.distanceTo(r) < 1e-6)
    }
    assert.deepEqual(events, ['water', 'seat'])
  }
})
test('near-horizontal views keep the stem continuous as it crosses the camera plane', () => {
  const flower = { ...F, z: -0.13 * F.y }
  const tip = root.clone().add(flower)
  let previous
  for (let i = -4; i <= 4; i++) {
    const direction = V(0, -0.13 + i * 0.0001, -1).normalize()
    const line = new Ray(tip.clone().addScaledVector(direction, -1.5), direction)
    const held = guideFlower(line, flower, root, 'basin', 1)
    const crown = V().copy(flower).applyQuaternion(held.rotation).add(held.position)
    assert.ok(line.distanceToPoint(crown) < 1e-6)
    if (previous) {
      assert.ok(previous.position.distanceTo(held.position) < 0.001)
      assert.ok(previous.rotation.angleTo(held.rotation) < 0.004)
    }
    previous = held
  }
})

test('dry bowls and reduced motion skip the splash even across a long frame', () => {
  for (const [water, motion] of [
    [null, true],
    [0.043, false],
  ]) {
    const plan = placeFlower(F, root, 'basin', 1, point)
    const p = advancePlacement(plan, 2, water, motion)
    assert.ok(!p.wet && p.done && p.position.equals(root) && p.scale === 1)
  }
})
test('stem bend pins the foot and moves the flower head as a solid piece', () => {
  const g = {
    attributes: {
      position: { array: Float32Array.of(0, 0, 0, 0, 0.15, 0, 0, 0.31, 0, 0, 0.34, 0), count: 4 },
    },
  }
  const flex = bendStem(g, { x: 0, y: 0.31, z: 0 })
  flex(0.009, 0.002)
  const { array: a } = g.attributes.position
  assert.equal(a[0], 0)
  assert.ok(a[3] > 0 && a[3] < 0.008)
  assert.ok(Math.abs(a[6] - 0.009) < 0.00001 && Math.abs(a[6] - a[9]) < 1e-6)
  flex(0, 0)
  assert.equal(a[3], 0)
})
test('the projected butt of the stem drops into the pin instead of sliding back from the front of the bowl', () => {
  const pose = guideFlower(ray, F, root, 'basin', 1)
  assert.ok(Math.hypot(pose.position.x - root.x, pose.position.z - root.z) < 0.025)
  const plan = placeFlower(F, root, 'basin', 1, pose)
  const p = advancePlacement(plan, 0.21, 0.044)
  assert.ok(p.position.y < pose.position.y && p.position.y > root.y)
})
test('a lifted stem keeps its shape, lands once and rests flush on its pin', () => {
  const plan = placeFlower(F, root, 'basin', 1)
  const start = advancePlacement(plan, 0, 0.04)
  const impact = advancePlacement(plan, 0.5, 0.04)
  const end = advancePlacement(plan, 0.85, 0.04)
  assert.equal(start.scale, 1)
  assert.ok(start.position.y > root.y)
  assert.ok(impact.position.equals(root) && impact.seat)
  assert.ok(end.position.equals(root) && !end.seat)
  assert.equal(end.scale, 1)
  assert.ok(advancePlacement(placeFlower(F, root, 'basin', 1), 0.03, 0.04, false).position.equals(root))
})

test('bottle extensions start at the lip without appearing through a wall', () => {
  for (const kind of ['glass', 'celadon']) {
    const r = V(-0.006, kind === 'glass' ? 0.19 : 0.22, 0.002)
    for (const source of [
      { position: V(-0.182, 0.08, 0.26), rotation: new Quaternion(), scale: 1 },
      point,
      null,
    ]) {
      const plan = placeFlower(F, r, kind, 1, source)
      for (let i = 1; i <= 64; i++) {
        const p = advancePlacement(plan, (i / 64) * plan.duration, 0.111)
        if (p.progress > 0) assert.ok(p.position.distanceTo(r) < 1e-6)
        if (p.wet) assert.ok(p.progress > 0 && !p.done)
      }
    }
  }
})
