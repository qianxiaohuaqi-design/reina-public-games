import * as T from 'three'
import { makeFlower, disposeFlower } from './flowers.js'
import { acquireSurface, releaseSurface } from './botany/surface.js'
import { clamp } from './model.js'
import { shadow } from './vessel.js'
const v = (...a) => new T.Vector3(...a)
function collect(part) {
  if (part.type === 'stem') {
    const L = clamp(part.length, 0.025, 0.13)
    const stem = new T.CylinderGeometry(0.0018, 0.0024, L, 9)
    stem.rotateZ(Math.PI / 2)
    return new T.Mesh(
      stem,
      new T.MeshStandardMaterial({
        color: part.stem.kind === 'bougainvillea' ? 0x805541 : 0x7b9448,
        roughness: 0.78,
      }),
    )
  }
  const flower = makeFlower({ ...part.stem, lite: false })
  try {
    const geo = flower.children[0].geometry
    const parts = flower.userData.parts || []
    const ids = new Set([part.part])
    for (let i = 0; i < 5; i++) for (const p of parts) if (ids.has(p.parent)) ids.add(p.id)
    const ranges = parts.filter((p) => ids.has(p.id) && p.count > 0)
    if (!ranges.length) return null
    const attr = new T.BufferGeometry(),
      indices = [],
      orient = new Map(),
      order = []
    for (const { start, count } of ranges)
      for (let i = start * 3; i < (start + count) * 3; i++) {
        const j = geo.index.getX(i)
        if (!orient.has(j)) {
          orient.set(j, order.length)
          order.push(j)
        }
        indices.push(orient.get(j))
      }
    for (const [key, a] of Object.entries(geo.attributes)) {
      const data = new Float32Array(order.length * a.itemSize)
      for (let i = 0; i < order.length; i++)
        for (let k = 0; k < a.itemSize; k++) data[i * a.itemSize + k] = a.array[order[i] * a.itemSize + k]
      attr.setAttribute(key, new T.BufferAttribute(data, a.itemSize))
    }
    attr.setIndex(indices)
    attr.center()
    const out = new T.Mesh(attr, acquireSurface())
    out.userData.shared = true
    return out
  } finally {
    disposeFlower(flower)
  }
}

export function freeSlot(occupied) {
  const taken = new Set(Array.from(occupied, (item) => item.slot))
  let i = 0
  while (taken.has(i)) i++
  return i
}
export function createCuttings(parent, settings) {
  const group = new T.Group(),
    pieces = new Map()
  group.name = 'Cuttings'
  parent.add(group)
  let initial = null
  function sync(work) {
    const scraps = work.scraps || []
    for (const [key, p] of pieces) {
      if (scraps.find((s) => s.key === key && JSON.stringify(s) === p.tag)) continue
      p.m.removeFromParent()
      p.m.geometry.dispose()
      if (p.m.userData.shared) releaseSurface()
      else p.m.material.dispose()
      p.sh.removeFromParent()
      p.sh.geometry.dispose()
      p.sh.material.map.dispose()
      p.sh.material.dispose()
      pieces.delete(key)
    }
    for (const part of scraps) {
      if (pieces.has(part.key)) continue
      const m = collect(part)
      if (!m) continue
      const q = part.key
      m.castShadow = m.receiveShadow = true
      group.add(m)
      const reusable = ['branch', 'bloom'].includes(part.type)
      const size = reusable ? 0.136 : 0.082
      const sh = shadow(group, size, size * 0.77, 0, 0, 0.18)
      const rotation = new T.Euler(-1.32 + Math.sin(q * 2) * 0.25, q * 2.4, 0.28 * Math.cos(q))
      const points = m.geometry.attributes.position,
        t = v()
      let floor = 0
      for (let i = 0; i < points.count; i++)
        floor = Math.max(floor, -t.fromBufferAttribute(points, i).applyEuler(rotation).y)
      pieces.set(q, {
        m,
        sh,
        slot: freeSlot(pieces.values()),
        entry: { ...part.stem, fragment: part.part },
        tag: JSON.stringify(part),
        reusable,
        rotation,
        base: floor + 0.001,
        age: initial && settings.motion ? 0 : 2,
        start: initial || v(),
        duration: reusable ? 0.54 : 0.74,
      })
    }
    initial = null
  }
  function update(dt, small, center) {
    group.visible = settings.view === 'edit'
    if (!group.visible) return
    for (const [k, p] of pieces) {
      p.age += dt
      const a = settings.motion ? clamp(p.age / p.duration, 0, 1) : 1
      const x = small ? -0.216 + (p.slot % 4) * 0.1 : center.x - 0.12 + (p.slot % 4) * 0.086
      const z = small ? (p.slot < 4 ? 0.123 : 0.463) : p.slot < 4 ? 0.219 : 0.261
      const end = v(x, p.base, z)
      const blend = 1 - Math.pow(1 - a, 1.7)
      const wave = Math.sin(Math.PI * a)
      p.m.position.copy(p.start).lerp(end, blend)
      p.m.position.y = lerpHeight(p.start.y, p.base, a) + wave * 0.03
      p.m.position.x += wave * 0.034 * Math.sin(a * 7 + k)
      p.m.rotation.copy(p.rotation)
      p.m.rotation.x += 1.35 * (1 - a)
      p.m.rotation.z += wave * (p.reusable ? 0.33 : 0.99)
      p.sh.position.set(p.m.position.x, 0.0012, p.m.position.z)
      p.sh.material.opacity = a * 0.22
    }
  }
  function lerpHeight(y, base, t) {
    return (y - base) * (1 - t * t) + base
  }
  function targets() {
    if (!group.visible) return []
    return Array.from(pieces, ([key, p]) => ({
      action: 'scrap',
      key,
      entry: p.entry,
      object: p.m,
      reusable: p.reusable,
      label: p.reusable ? '拾起 · 重新插入' : '清理碎叶',
    }))
  }
  return {
    group,
    sync,
    update,
    targets,
    drop(point) {
      initial = point?.clone() || null
    },
  }
}
