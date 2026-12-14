import { Group } from 'three'
import { makeFlower, disposeFlower } from './flowers.js'
import { makeKit } from './architecture/material.js'
import { buildings } from './architecture/buildings.js'
import { garden } from './architecture/garden.js'
import { furnishings } from './architecture/furnishings.js'
import { atmosphere } from './architecture/atmosphere.js'
import { collide } from './architecture/walk.js'
export { roomStops } from './architecture/walk.js'

const defaults = {
  theme: 'glass',
  weather: 'sun',
  hour: 10,
  wind: 0.32,
  quality: 3,
  windowOpen: false,
  view: 'edit',
  motion: true,
}

export function createRoom(scene) {
  const targets = [],
    specimens = []
  const kit = makeKit()
  const root = new Group()
  root.name = 'Atelier'
  scene.add(root)
  function flower(spec) {
    const plant = makeFlower({ open: 1, bend: 0, leaves: 1, scale: 1, lite: true, ...spec })
    plant.traverse((m) => {
      m.castShadow = false
      m.receiveShadow = false
    })
    specimens.push(plant)
    return plant
  }
  const interior = buildings(root, kit, targets)
  const displaySpot = furnishings(root, kit.m, targets, flower)
  const outdoor = garden(root, kit, targets, flower)
  const light = atmosphere(root, scene, kit, interior.panes)
  const config = { ...defaults }
  let disposed = false
  function update(dt, time, settings = {}) {
    if (disposed) return
    Object.assign(config, settings)
    const t = config.motion ? time : 0
    const intensity = light.update(config, t)
    interior.updateRoom(config, t, config.motion ? dt : 5, intensity)
    outdoor(config, t)
  }
  update(0, 0)
  function dispose() {
    if (disposed) return
    disposed = true
    root.removeFromParent()
    for (const plant of specimens) disposeFlower(plant)
    const extras = new Set()
    const managed = new Set(Object.values(kit.m))
    root.traverse((m) => {
      if (m.geometry) m.geometry.dispose()
      if (m.isInstancedMesh) m.dispose()
      if (m.material && !managed.has(m.material)) extras.add(m.material)
    })
    for (const mat of extras) mat.dispose()
    kit.dispose()
    light.dispose()
    targets.length = 0
  }
  return { update, targets, displaySpot, collide, dispose }
}
