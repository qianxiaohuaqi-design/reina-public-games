import * as T from 'three'
import { clamp, stemMeasure, minMeasure } from './model.js'

const vec = (...a) => new T.Vector3(...a)
const lerp = T.MathUtils.lerp
const labels = { leaf: '剪下叶片', petal: '剪下花瓣', branch: '剪下侧枝', bloom: '剪下花头' }
export function nearestCut(path, x, y, tolerance) {
  let best = null
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i]
    const dx = b.x - a.x,
      dy = b.y - a.y
    const u = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1)
    const px = a.x + dx * u,
      py = a.y + dy * u
    const distance = Math.hypot(x - px, y - py)
    const height = lerp(a.h, b.h, u)
    if (distance > tolerance || (best && best.distance <= distance) || height > path.at(-1).h - 0.006)
      continue
    best = { distance, x: px, y: py, height, angle: Math.atan2(dx, -dy), i, u }
  }
  return best
}

export function cuttingTarget(items, ray, project, x, y, touch, fine) {
  let best = null,
    front = null
  for (const o of items.values()) {
    const hit = ray.intersectObject(o.g, true)[0]
    if (hit && (!front || hit.distance < front.hit.distance)) front = { o, hit }
  }
  // Use the actual hit triangle. A broad proximity hit on a blossom must not shorten its stem.
  if (front) {
    const { o, hit } = front
    const parts = o.g.userData.parts || []
    const p = parts.find((p) => hit.faceIndex >= p.start && hit.faceIndex < p.start + p.count)
    if (p && labels[p.type]) {
      const protectedBloom = p.type === 'petal' || p.type === 'bloom'
      if (!fine && protectedBloom) return { blocked: true, x, y, label: '花朵受保护 · 可切换精剪' }
      const point = o.g.localToWorld(vec(...p.point))
      const tip = project(point)
      return { type: p.type, id: o.id, part: p.id, point, ...tip, label: labels[p.type] }
    }
  }
  for (const o of items.values()) {
    if (front && front.o !== o) continue
    const path = o.g.userData.path || [vec(), vec(o.f.x, o.f.y, o.f.z)]
    const span = stemMeasure(o.f),
      min = minMeasure(o.f),
      grass = o.f.kind === 'grass'
    const screen = path.map((v, i) => {
      const p = v.clone().applyMatrix4(o.g.matrixWorld)
      return { ...project(p), p, h: grass ? (span * i) / (path.length - 1) : v.y }
    })
    const cut = nearestCut(screen, x, y, touch ? 21 : 13)
    if (!cut || (best && best.distance <= cut.distance)) continue
    if (!front && o.f.kind !== 'grass' && Math.hypot(x - screen.at(-1).x, y - screen.at(-1).y) < 9) continue
    const point = screen[cut.i - 1].p.clone().lerp(screen[cut.i].p, cut.u)
    const ratio = clamp(cut.height / (span || 1), min / (span || 1), 1)
    const blocked = span <= min + 0.0005 || ratio >= 1 || cut.height < min - 0.004
    best = {
      ...cut,
      point,
      blocked,
      ratio,
      id: o.id,
      type: 'stem',
      label: blocked
        ? span <= min + 0.0005
          ? '已到最短长度'
          : '请在 ' + Math.round(min * 100) + ' cm 以上修剪'
        : (grass ? '留宽 ' : '留高 ') + Math.round(ratio * span * 100) + ' cm',
    }
  }
  return best
}

// Position the physical scissors in a camera-facing plane with the cut line at the pointer.
// The handle stays on screen near the right edge and the blade tips remain visible over the plant.
export function createShears(tools, camera, canvas, settings) {
  const { sc } = tools
  let on = false,
    warm = false,
    progress = 0,
    heat = 0,
    pointer = null,
    aim = null,
    angle = 0,
    closing = 0,
    flip = false
  const parked = vec(),
    q0 = new T.Quaternion().setFromEuler(new T.Euler(0, -0.33, 0))
  const turn = new T.Quaternion(),
    lift = new T.Quaternion().setFromAxisAngle(vec(1, 0, 0), Math.PI / 2)
  const contact = tools.contact
  const metal = []
  sc.traverse((o) => {
    if (o.isMesh && o !== contact) metal.push(o)
  })
  function set(active) {
    if (active === on) return
    on = active
    warm = false
    aim = null
    for (const part of metal) part.castShadow = !active
    if (active) pointer = null
    else closing = 0
  }
  let last = null
  function move(x, y, target) {
    pointer = { x, y }
    aim = target
  }
  function strike(target) {
    if (!on) return
    closing = 0.12
    last = target
    aim = null
  }
  function step(dt, home, small) {
    const edit = settings.view === 'edit'
    if (!edit && settings.view !== 'white') {
      progress = 0
      sc.visible = settings.view === 'room'
      sc.position.copy(home)
      sc.quaternion.copy(q0)
      sc.scale.setScalar(0.94)
      tools.grip = 0
      contact.visible = true
      return
    }
    const limit = settings.motion ? dt : 1
    progress = clamp(progress + ((on ? 1 : -1) * limit) / 0.2, 0, 1)
    heat = T.MathUtils.damp(heat, warm && !on ? 1 : 0, 22, limit)
    const a = progress * progress * (3 - 2 * progress)
    const rest = small ? 0.64 : 0.94
    parked.copy(home)
    parked.y += heat * 0.008
    if (contact) {
      contact.visible = a < 0.025
      contact.material.opacity = 0.23 - heat * 0.1
    }
    tools.grip = a
    if (!on && a === 0) {
      sc.position.copy(parked)
      sc.quaternion.copy(q0)
      sc.scale.setScalar(rest)
      return
    }
    sc.visible = true
    const w = canvas.clientWidth || 1,
      h = canvas.clientHeight || 1
    const t = closing > 0 ? last : aim
    if (closing > 0) closing = Math.max(0, closing - dt)
    const x = t?.x ?? pointer?.x ?? w * 0.69,
      y = t?.y ?? pointer?.y ?? h * 0.54
    let d = t?.point
      ? -t.point.clone().applyMatrix4(camera.matrixWorldInverse).z - 0.085
      : camera.position.distanceTo(vec(0, 0.21, 0)) - 0.22
    // Project the hand in front of the table and pot, including near the bottom of a portrait view.
    d = clamp(Math.min(d, camera.position.distanceTo(vec(0, 0.21, 0)) * 0.64), 0.16, 6)
    const worldPerPixel = (2 * d * Math.tan((camera.fov * Math.PI) / 360)) / h
    const at = vec((x / w) * 2 - 1, 1 - (y / h) * 2, 0).unproject(camera)
    at.sub(camera.position)
      .normalize()
      .multiplyScalar(d / at.dot(camera.getWorldDirection(vec())))
      .add(camera.position)
    if (x > w - 138) flip = true
    if (x < w - 196) flip = false
    let theta = t?.angle || 0.18
    if (theta > Math.PI / 2) theta -= Math.PI
    if (theta < -Math.PI / 2) theta += Math.PI
    const goal = clamp(-theta, -0.95, 0.95) + (flip ? Math.PI : 0)
    angle += Math.atan2(Math.sin(goal - angle), Math.cos(goal - angle)) * (1 - Math.exp(-limit * 26))
    turn
      .copy(camera.quaternion)
      .multiply(new T.Quaternion().setFromAxisAngle(vec(0, 0, 1), angle))
      .multiply(lift)
    const scale = (worldPerPixel * (small ? 92 : 142)) / 0.174
    const local = at.sub(vec(-0.048, 0.006, 0).multiplyScalar(scale).applyQuaternion(turn))
    sc.position.copy(parked).lerp(local, a)
    sc.position.y += 0.043 * Math.sin(a * Math.PI)
    sc.quaternion.copy(q0).slerp(turn, a)
    sc.scale.setScalar(lerp(rest, scale, a))
  }
  return {
    set,
    move,
    strike,
    step,
    get held() {
      return on
    },
    hover(v) {
      warm = v
    },
  }
}
