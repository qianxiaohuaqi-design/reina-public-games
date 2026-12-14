import { BufferGeometry, Float32BufferAttribute, Vector3, Color } from 'three'

export const V = (x, y, z) => new Vector3(x, y, z),
  C = (hex) => new Color(hex)
export const TAU = 2 * Math.PI,
  UP = V(0, 1, 0),
  FRONT = V(0, 0, 1)
export const along = (base, delta, len) => base.clone().addScaledVector(delta, len)
export const clamp = (num, min = 0, max = 1) => Math.min(max, Math.max(min, num))
export const mix = (x, y, t) => x + (y - x) * t
export function random(seed) {
  let state = (Math.abs(Math.trunc(seed)) % 2147483646) + 1
  return (lo = 0, hi = 1) => mix(lo, hi, (state = (state * 16807) % 2147483647) / 2147483647)
}
export function frame(n) {
  const east = V()
    .crossVectors(Math.abs(n.y) > 0.975 ? FRONT : UP, n)
    .normalize()
  return [east, V().crossVectors(n, east).normalize()]
}
export function radial([a, b], theta) {
  return a.clone().multiplyScalar(Math.cos(theta)).addScaledVector(b, Math.sin(theta))
}

// Emit one indexed buffer per cut flower. The same positions drive both
// picking and shadow silhouettes. Distances and dimensions are in metres.
export class Form {
  points = []
  indices = []
  colors = []
  uvs = []
  tissue = []
  motion = []
  parts = []
  visible = new Set()
  offset = V()
  constructor({ lite, pruned, fragment }, target) {
    this.lite = !!lite
    this.pruned = new Set(Array.isArray(pruned) ? pruned : [])
    this.fragment = fragment
    this.target = target
  }
  // Ranges are disjoint, in raycaster faceIndex units. Omitted grids do
  // not consume random numbers. All dimensions are sampled outside grids.
  part(type, id, point, parent = '') {
    const graft = this.fragment === id
    if (graft) {
      this.offset.copy(this.target).sub(point)
      parent = ''
    }
    this.skip = this.pruned.has(id) || (!graft && (parent ? !this.visible.has(parent) : !!this.fragment))
    this.active = null
    if (this.skip) return
    this.visible.add(id)
    const anchor = point.clone().add(this.offset)
    this.active = { id, type, parent, start: this.indices.length / 3, count: 0, point: anchor.toArray() }
    this.parts.push(this.active)
  }
  stem() {
    this.skip = false
    this.active = null
  }
  grid(cols, rows, fn, minX = 3, minY = 2, refineAt = 0) {
    if (this.skip) return
    if (this.lite) {
      // A uniform coarse grid is sufficient at catalogue scale.
      if (refineAt) {
        cols = Math.round(cols * 0.8)
        rows = Math.round(rows * 0.8)
        refineAt = 0
      }
      cols = Math.max(minX, Math.floor(cols * 0.45))
      rows = Math.min(rows, Math.max(minY, Math.floor(rows * 0.45)))
    }
    let i = this.points.length / 3
    for (let r = 0; r <= rows; r++) {
      const wide = r < refineAt ? cols / 2 : cols
      for (let c = 0; c <= wide; c++, i++) {
        fn(c / wide, r / rows)
        if (c && r) {
          // At the shoulder split one root interval into two free-edge
          // intervals, stitching with three triangles and no T junction.
          if (r === refineAt) {
            if (c % 2 === 0) {
              const b = i - c - cols / 2 - 1 + c / 2
              this.indices.push(b - 1, i - 1, i - 2, b - 1, b, i - 1, b, i, i - 1)
            }
            continue
          }
          const l = i - wide - 1
          this.indices.push(l - 1, l, i, i, i - 1, l - 1)
        }
      }
    }
    if (this.active) this.active.count = this.indices.length / 3 - this.active.start
  }
  vertex(p, color, value, u = 0.5, v = 0.5, layer = 0, thin = 0) {
    if (this.active && this.fragment) p.add(this.offset)
    this.points.push(p.x, p.y, p.z)
    const flex = this.active?.type === 'leaf' ? 1 : this.active?.type === 'petal' ? 0.54 : 0.22
    this.motion.push(thin * flex * v * v)
    this.colors.push(color.r * value, color.g * value, color.b * value)
    this.uvs.push((layer % 2) * 0.5 + 0.012 + u * 0.476, (layer >> 1) * 0.5 + 0.012 + v * 0.476)
    this.tissue.push(thin)
  }
  tube(path, r0, r1, color, steps = 1, sides = 6) {
    let center, planes, prior
    this.grid(sides, steps, (u, t) => {
      if (u === 0) {
        center = path(t)
        const axis = path(Math.min(1, t + 0.001))
          .sub(path(Math.max(0, t - 0.001)))
          .normalize()
        if (!prior) planes = frame(axis)
        else {
          const Y = V().crossVectors(axis, prior).normalize()
          planes = [V().crossVectors(Y, axis).normalize(), Y]
        }
        prior = planes[0]
      }
      const ridge = Math.cos(TAU * (3 * u + 0.32 * t))
      const knot = Math.sin(t * 23 + 0.42 * Math.cos(TAU * u))
      const stem = steps > 12
      const radius = mix(r0, r1, t) * (stem ? 1 + 0.047 * ridge + 0.044 * knot : 1)
      const p = along(center, radial(planes, u * TAU), radius)
      const pigment = stem
        ? color
            .clone()
            .lerp(C(0xb55f34), 0.26 * (1 - t) ** 2)
            .lerp(C(0xa2ab56), 0.17 * t ** 3)
        : color
      this.vertex(p, pigment, 0.67 + t * 0.32 + 0.134 * ridge + 0.068 * knot, u, t, 3)
    })
  }
  twig(a, b, r0, r1, color, sides = 5) {
    this.tube((t) => a.clone().lerp(b, t), r0, r1, color, 1, sides)
  }
  grain(p, axis, radius, h, color, sides = 6, steps = 4) {
    const planes = frame(axis)
    this.grid(sides, steps, (u, v) => {
      const angle = Math.PI * (v - 0.5)
      const q = along(p, axis, Math.sin(angle) * h).addScaledVector(
        radial(planes, u * TAU),
        Math.cos(angle) * radius,
      )
      this.vertex(q, color, 0.77 + 0.23 * v, u, v, 0, 0.09)
    })
  }
  build() {
    const geo = new BufferGeometry()
    for (const [name, buffer, size] of [
      ['position', this.points, 3],
      ['color', this.colors, 3],
      ['uv', this.uvs, 2],
      ['tissue', this.tissue, 1],
      ['flutter', this.motion, 1],
    ]) {
      geo.setAttribute(name, new Float32BufferAttribute(buffer, size))
    }
    geo.setIndex(this.indices)
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    return geo
  }
}

// A folded lamina with a centre vein, side-vein valleys, a twisting tip and
// non-mirrored halves. twist and droop are dimensionless fractions of length.
export function leaf(mesh, base, direction, front, len, width, color, options = {}) {
  const {
    type = 'leaf',
    twist = 0.23,
    droop = 0.16,
    detail = 1,
    phase = 0.13,
    ratio = 0.79,
    teeth = 0,
  } = options
  const side = V().crossVectors(direction, front).normalize()
  const n = V().crossVectors(side, direction).normalize()
  const bract = type === 'bract',
    round = type === 'coin',
    blade = type === 'blade'
  const cols = options.cols ?? Math.max(4, Math.round(12 * detail))
  const rows = options.rows ?? Math.max(5, Math.round(14 * detail))
  const midrib = color.clone().lerp(C(0xb6bd5c), 0.32)
  const rim = C(bract ? 0xffb582 : 0xbccb75)
  const fresh = bract ? color.clone().lerp(C(0xffcf94), 0.091) : color.clone().lerp(C(0x929638), 0.164)
  mesh.grid(cols, rows, (u, t) => {
    const x = 2 * u - 1,
      a = Math.abs(x),
      root = Math.sin(Math.PI * t)
    let f
    if (round) f = Math.pow(root, 0.48) * (0.84 + 0.3 * t)
    else if (blade) f = (0.45 + 0.6 * Math.sin(t * 3.1)) * (1 - t * t)
    else if (bract) f = Math.pow(root, 0.66) * (1.395 - 0.79 * t) * (1 - 0.42 * t ** 5)
    else f = Math.pow(root, ratio) * (1.08 - 0.23 * t)
    const tooth =
      teeth && !mesh.lite && a === 1
        ? teeth * (Math.round(t * rows) % 2 ? 0.73 + 0.34 * Math.sin(t * 28 + phase + x) : -0.25)
        : 0
    f *= 1 + tooth
    const half = width * 0.5 * (f + 0.008) * (1 + 0.085 * x + 0.035 * Math.sin(11 * t + phase + x))
    const ripple = Math.sin(6.4 * Math.PI * t - 1.9 * a + phase + x) * a * a
    const secondary = Math.sin(
      TAU * (t * (bract ? 5.6 : 7.35) - a * (0.98 + 0.72 * t) - 0.21 * a * a + (x > 0 ? 0.37 : 0)),
    )
    const ridge = Math.exp(-a * 22) * (1 - 0.72 * t)
    const height =
      half *
        ((bract ? 0.31 : 0.19) * a +
          0.15 * x * x +
          (bract ? 0.105 : 0.064) * ripple -
          0.08 * root +
          (bract ? 0.041 : 0.025) * secondary * a +
          0.065 * ridge) +
      len * twist * x * f * (t - 0.3) -
      len * droop * t * t * t
    const p = along(
      base,
      direction,
      len * (t + (0.16 * tooth - (bract ? 0.063 : 0.024) * x * x + 0.012 * ripple) * f),
    )
      .addScaledVector(side, half * x + len * (bract ? 0.048 : 0.027) * root * Math.sin(t * 4 + phase))
      .addScaledVector(n, height)
    const gain =
      0.5 +
      0.64 * t +
      0.155 * a +
      0.083 * ripple +
      0.056 * Math.sin(phase + 8 * t) +
      0.036 * secondary -
      (bract ? 0.22 : 0.09) * ridge
    const pigment =
      x === 0 && !bract
        ? midrib
        : color
            .clone()
            .lerp(fresh, t * t)
            .lerp(rim, (bract ? 0.093 : 0.065) * a ** 8)
    const thin = (bract ? 0.54 + 0.29 * t : 0.25 + 0.18 * t) + 0.126 * a ** 3 - 0.07 * ridge
    mesh.vertex(p, pigment, gain, u, t, bract ? 1 : 2, thin)
  })
}
