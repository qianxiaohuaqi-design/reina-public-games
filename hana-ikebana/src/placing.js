import { Euler, MathUtils, Quaternion, Vector3 } from 'three'

const V = (...args) => new Vector3(...args)
const still = new Quaternion()
const part = (n) => MathUtils.clamp(n, 0, 1)
const smooth = (t) => MathUtils.smoothstep(t, 0, 1)
const gap = { basin: 0.056, stone: 0.106, glass: 0.048, celadon: 0.05 }
const narrow = (kind) => kind === 'glass' || kind === 'celadon'

// The pointer holds the corolla. Intersect its ray with the sphere swept by
// the flower as the cut end hovers above the chosen pin. When the pointer is
// out of reach (e.g. near the page), carry the stem with it instead.
export function guideFlower(ray, f, root, vessel, size) {
  const axis = V().copy(f)
  const base = root.clone()
  base.y += gap[vessel] * size
  const centre = ray.closestPointToPoint(base, V())
  const slack = axis.lengthSq() - centre.distanceToSquared(base)
  const target = centre.clone()
  const reach = Math.sqrt(Math.max(0, slack))
  const sign = MathUtils.clamp(axis.dot(ray.direction) / 0.04, -1, 1)
  target.addScaledVector(ray.direction, sign * reach)
  const direction = target.clone().sub(base).normalize()
  const rotation = new Quaternion().setFromUnitVectors(axis.clone().normalize(), direction)
  // Avoid a sudden half-turn on nearly horizontal views.
  const swing = still.angleTo(rotation)
  if (swing > 0.53) rotation.slerp(still, 1 - 0.53 / swing)
  const rotated = axis.applyQuaternion(rotation)
  const position = target.sub(rotated)
  if (slack < 0 || swing > 0.53) {
    const t = base.y + rotated.y
    const inclination = MathUtils.smoothstep(-ray.direction.y, 0.05, 0.22)
    const shift = MathUtils.clamp(
      (t - (position.y + rotated.y)) / Math.min(-0.05, ray.direction.y),
      -0.27,
      0.27,
    )
    position.addScaledVector(ray.direction, shift * inclination)
  }
  return { position, rotation, scale: 1 }
}

export function placeFlower(f, root, vessel, size, source = null) {
  const tall = narrow(vessel)
  const side = f.x < 0 ? -1 : 1
  const crown = V().copy(f)
  const hover = root.clone().add(V(0.014 * side, gap[vessel] * size, 0.019))
  const page = !!source?.isVector3
  let start = source
  if (page) {
    const axis = V(0.68, 0.075, -0.72)
      .normalize()
      .applyAxisAngle(V(0, 1, 0), -(source.yaw || 0))
    const rotation = new Quaternion().setFromUnitVectors(crown.clone().normalize(), axis)
    const scale = Math.min(0.52, 0.105 / crown.length())
    start = { position: source.clone().addScaledVector(axis, -crown.length() * scale), rotation, scale }
  } else if (!source) {
    start = {
      position: hover,
      rotation: new Quaternion().setFromEuler(new Euler(0.045, 0.08, -side * 0.07)),
      scale: 1,
    }
  }
  return {
    start,
    root: root.clone(),
    height: gap[vessel] * size,
    tall,
    size,
    id: f.id,
    side,
    page,
    offAxis: Math.hypot(start.position.x - root.x, start.position.z - root.z) > (tall ? 0.018 : 0.076) * size,
    duration: page ? 0.59 : tall ? 0.51 : source ? 0.38 : 0.43,
    age: 0,
    wet: false,
    seated: false,
  }
}

// Sample by absolute time. Crossing a boundary emits each cue only once,
// even if a slow frame crosses both the waterline and the seat.
export function advancePlacement(plan, age, line, motion = true) {
  const { start, root, page, tall, side, height, size } = plan
  const t = motion ? part(age / plan.duration) : 1
  const lip = page ? 0.73 : 0.62
  const clearRim = plan.offAxis || page
  const travel = clearRim
    ? smooth((t - (page ? 0 : 0.09)) / (tall ? lip - 0.13 : 0.56))
    : tall
      ? smooth(t / lip)
      : smooth(t)
  const scale = MathUtils.lerp(start.scale, 1, smooth(t / 0.61))
  const position = start.position.clone().lerp(root, travel)
  const rotation = start.rotation.clone().slerp(still, page ? smooth(t / 0.69) : smooth(t))
  const progress = tall ? smooth((t - lip) / (1 - lip)) : 1
  if (clearRim) {
    // Align the cut end before the extension inside the bottle begins.
    const lift = height + (tall ? 0.003 : 0.018)
    const rise = smooth(t / (page ? 0.45 : 0.25))
    const descent = tall ? smooth((t - (lip - 0.29)) / 0.29) : smooth((t - 0.57) / 0.43)
    position.y = MathUtils.lerp(start.position.y, root.y + lift, rise) - lift * descent
    rotation.premultiply(
      new Quaternion()
        .setFromEuler(new Euler(0.075, 0, side * 0.085))
        .slerp(still, 1 - Math.sin(Math.PI * t)),
    )
  } else {
    // Follow the same ray for most of the stroke. A small change in pitch
    // lets the eye see the stem entering, without kicking the flower up.
    rotation.premultiply(new Quaternion().setFromEuler(new Euler(0.025 * Math.sin(Math.PI * t), 0, 0)))
  }
  if (t === 1) {
    position.copy(root)
    rotation.identity()
  }
  let footprint = position
  if (tall) {
    const foot = V(0.033 * Math.sin(plan.id), 0.017, 0.031 * Math.cos(plan.id)).multiplyScalar(size)
    footprint = root.clone().lerp(foot, progress)
  }
  let wet = null
  if (
    motion &&
    !plan.wet &&
    !plan.seated &&
    line != null &&
    (!clearRim || t > (tall ? lip : 0.57)) &&
    footprint.y <= line
  ) {
    plan.wet = true
    wet = footprint.clone().divideScalar(size)
  }
  const seat = t >= 1 && !plan.seated
  if (seat) plan.seated = true
  return { position, rotation, scale, progress, wet, seat, done: t >= 1 }
}

// Bending is strongest along the upper stem. A rigid flower head and fixed
// foot keep the detail intact. This short-lived buffer is released on rest.
export function bendStem(geometry, stem) {
  const p = geometry.attributes.position,
    a = p.array,
    rest = a.slice()
  const weight = new Float32Array(p.count)
  const inv = 1 / (0.88 * (stem.x ** 2 + stem.y ** 2 + stem.z ** 2) || 1)
  for (let i = 0, j = 0; i < p.count; i++, j += 3) {
    weight[i] = smooth((a[j] * stem.x + a[j + 1] * stem.y + a[j + 2] * stem.z) * inv)
  }
  return (dx, dz) => {
    for (let i = 0, j = 0; i < p.count; i++, j += 3) {
      a[j] = rest[j] + dx * weight[i]
      a[j + 2] = rest[j + 2] + dz * weight[i]
    }
    p.needsUpdate = true
  }
}
