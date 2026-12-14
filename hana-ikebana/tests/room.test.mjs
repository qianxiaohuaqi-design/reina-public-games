import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Vector3, Scene } from 'three'
import { roomStops, collide } from '../src/architecture/walk.js'

test('the table is solid and every room stop is an unobstructed position', () => {
  for (const { pos } of Object.values(roomStops)) {
    const camera = new Vector3(...pos)
    collide(camera)
    assert.deepEqual(camera.toArray(), pos)
  }
  const camera = new Vector3(0, 0.78, 1.1)
  for (let i = 0; i < 48; i++) {
    camera.z -= 0.05
    collide(camera)
  }
  assert.ok(camera.z > 0.525 && camera.z < 0.9)
  assert.equal(camera.y, 0.78)
})
test('garden can only be entered through the sliding doorway, beds and perimeter are solid', () => {
  function walk(start, dx, dz, count) {
    const camera = new Vector3(...start)
    for (let i = 0; i < count; i++) {
      camera.x += dx
      camera.z += dz
      collide(camera)
    }
    return camera
  }
  const w = walk(roomStops.window.pos, -0.05, 0, 64)
  assert.ok(w.x > -2.75 && w.x < -2.3)
  const g = walk([0, 0.78, 1.8], -0.05, 0, 88)
  assert.ok(Math.abs(g.x + 4.4) < 0.005)
  const b = walk(g.toArray(), 0, -0.05, 70)
  assert.ok(b.z > 0.6 && b.z < 1.1)
  const gardenEdge = walk(g.toArray(), -0.05, 0, 220)
  assert.ok(gardenEdge.x > -8.2 && gardenEdge.x < -7.25)
  const t = walk(g.toArray(), 0.05, 0, 180)
  assert.ok(t.x < 2.1 && t.x > 1.7)
  const d = walk(roomStops.display.pos, 0, 0.05, 32)
  assert.ok(d.z < 3 && d.z > 2.5)
})
test('Switching the studio retains interactive flowers, changes a real table and cleans up scene resources', async () => {
  const { createRoom } = await import('../src/room.js')
  const scene = new Scene()
  const room = createRoom(scene)
  const activities = room.targets.map((t) => t.action)
  for (const name of Object.keys(roomStops)) assert.ok(activities.includes(name))
  const harvest = room.targets.filter((t) => t.action === 'pick')
  assert.equal(new Set(harvest.map((t) => t.kind)).size, 10)
  const tables = new Set()
  for (const theme of ['glass', 'court', 'arch']) {
    room.update(1 / 60, 3, {
      theme,
      hour: 10,
      weather: 'sun',
      quality: 3,
      wind: 0.4,
      windowOpen: false,
      motion: true,
      view: 'room',
    })
    const table = room.targets.find((t) => t.action === 'table').object
    tables.add(table)
    let parent = table
    while (parent) {
      assert.ok(parent.visible)
      parent = parent.parent
    }
    assert.ok(room.targets.every((t) => t.object?.parent))
  }
  assert.equal(tables.size, 3)
  assert.equal(room.displaySpot.y, 0.05)
  const meshes = []
  scene.traverse((o) => {
    if (o.isMesh) meshes.push(o)
  })
  for (const mesh of meshes) {
    mesh.geometry.computeBoundingBox()
    assert.ok(Number.isFinite(mesh.geometry.boundingBox.max.y))
  }
  room.dispose()
  assert.equal(scene.children.length, 0)
  assert.equal(scene.fog, null)
  room.dispose()
})
test('garden flowers and displayed work are easy to select without aiming at a petal', async () => {
  const { Raycaster } = await import('three')
  const { createRoom } = await import('../src/room.js')
  const scene = new Scene(),
    room = createRoom(scene)
  scene.updateMatrixWorld()
  const ray = new Raycaster()
  for (const plant of room.targets.filter((t) => t.action === 'pick')) {
    const p = plant.object.getWorldPosition(new Vector3())
    const origin = p.clone().add(new Vector3(0.066, 0.54, p.z > 2 ? -1.37 : 1.37))
    const direction = p
      .clone()
      .add(new Vector3(0.066, 0.226, 0))
      .sub(origin)
      .normalize()
    ray.set(origin, direction)
    assert.ok(ray.intersectObject(plant.object, true).length, plant.label)
  }
  const spot = roomStops.display
  const origin = new Vector3(...spot.pos)
  ray.set(origin, new Vector3(...spot.look).sub(origin).normalize())
  assert.ok(ray.intersectObject(room.targets.find((t) => t.action === 'display').object, true).length)
  room.dispose()
})

test('the initial sightline at each stop hits its intended action, even with the window open', async () => {
  const { Raycaster } = await import('three')
  const { createRoom } = await import('../src/room.js')
  const scene = new Scene(),
    room = createRoom(scene)
  for (const theme of ['glass', 'court', 'arch']) {
    for (const windowOpen of [true, false]) {
      room.update(4, 0, { theme, windowOpen })
      scene.updateMatrixWorld()
      for (const [name, { pos, look }] of Object.entries(roomStops)) {
        const origin = new Vector3(...pos)
        const ray = new Raycaster(origin, new Vector3(...look).sub(origin).normalize())
        const hits = room.targets
          .map(({ object, action }) => ({
            action,
            distance: ray.intersectObject(object, true)[0]?.distance,
          }))
          .filter((t) => t.distance !== undefined)
          .sort((a, b) => a.distance - b.distance)
        assert.equal(hits[0]?.action, name === 'garden' ? 'pick' : name, name + ' in ' + theme)
      }
    }
  }
  room.dispose()
})
test('a walker approaching the arch and its open casement cannot pass through the curtain', () => {
  for (const x of [-1.8, -2.24]) {
    const p = new Vector3(x, 0.78, 1)
    for (let i = 0; i < 50; i++) {
      p.z -= 0.05
      collide(p)
    }
    assert.ok(p.z > -1.145)
  }
})

test('rain moves with a sliding pane, snow stops wet glass, and quiet mode holds the view', async () => {
  const { createRoom } = await import('../src/room.js')
  const scene = new Scene(),
    initial = scene.environmentIntensity,
    room = createRoom(scene)
  const panes = []
  let rain
  scene.traverse((obj) => {
    if (obj.name === 'rain on glass') panes.push(obj)
    if (obj.isPoints) rain = obj
  })
  assert.equal(panes.length, 2)
  assert.ok(panes.every((p) => !p.visible))
  room.update(1, 5, { weather: 'storm', windowOpen: false, hour: 10 })
  const dayLight = scene.environmentIntensity
  const z = panes.map((p) => p.getWorldPosition(new Vector3()).z)
  assert.ok(panes.every((p) => p.visible))
  assert.ok(Math.abs(z[0] - z[1]) > 1)
  room.update(1, 5.2, { weather: 'rain', windowOpen: true, motion: false })
  const moved = panes.map((p) => p.getWorldPosition(new Vector3()).z)
  assert.ok(Math.abs(moved[0] - moved[1]) < 0.04)
  room.update(1, 12, { weather: 'snow', windowOpen: false, hour: 21 })
  assert.ok(scene.environmentIntensity < dayLight)
  assert.ok(panes.every((p) => !p.visible))
  assert.ok(rain.visible)
  const clock = rain.material.uniforms.clock.value
  room.update(1, 37, {})
  assert.equal(rain.material.uniforms.clock.value, clock)
  room.update(1, 46, { weather: 'sun' })
  assert.equal(rain.visible, false)
  room.dispose()
  assert.equal(scene.environmentIntensity, initial)
})

test('lower detail reduces garden foliage but preserves every collection target', async () => {
  const { createRoom } = await import('../src/room.js')
  const scene = new Scene(),
    room = createRoom(scene)
  function detail(quality) {
    room.update(0, 0, { quality })
    let triangles = 0
    scene.traverse((o) => {
      if (o.isInstancedMesh)
        triangles += (o.count * (o.geometry.index?.count ?? o.geometry.attributes.position.count)) / 3
    })
    assert.equal(room.targets.filter((t) => t.action === 'pick' && t.object.visible).length, 10)
    return triangles
  }
  const full = detail(4)
  assert.ok(detail(0) < full * 0.66)
  assert.ok(detail(1) < full * 0.85)
  assert.equal(detail(4), full)
  room.dispose()
})
