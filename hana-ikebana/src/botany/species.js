import { V, C, UP, along, frame, radial, TAU, mix, leaf, random } from './form.js'
import { petal, pollen } from './bloom.js'

// Unroll a petal over a curved receptacle. Each new petal is offset by the
// golden angle. Its broad shoulders wrap behind the neighbour on one side
// and roll over the other. Only the outer, accessible guard petals detach.
export function rosette(f) {
  const { m, p, n, s, tint, open, rnd, kind } = f
  const rose = kind === 'rose',
    plane = frame(n),
    spin = rnd(0, TAU)
  const R = s * (rose ? 0.045 : 0.061) * rnd(0.956, 1.04)
  const total = rose ? 29 : 32,
    guards = rose ? 8 : 10
  const bud = (1 - open) ** 1.38
  const throat = rose ? 0.042 : 0.212
  const bulb = along(p, n, 0.051 * R)
  m.part('bloom', 'F0', p)
  m.grain(bulb, n, 0.163 * R, 0.213 * R, C(rose ? 0x648532 : 0x809636), 11, 7)
  for (let i = 0; i < 5; i++) {
    const out = radial(plane, spin + (i * TAU) / 5)
    const dir = out
      .clone()
      .addScaledVector(n, 1.67 * bud - rnd(0.11, 0.49))
      .normalize()
    const foot = along(bulb, out, 0.095 * R)
    leaf(m, foot, dir, n, R * rnd(0.45, 0.72), R * (rose ? 0.193 : 0.31), C(0x758a2f), {
      detail: 0.47,
      type: rose ? 'blade' : 'leaf',
      twist: rnd(-0.072, 0.13),
      phase: spin + i,
      droop: open * 0.31,
    })
  }
  if (rose) {
    m.grain(along(p, n, 0.49 * R), n, 0.127 * R, 0.5 * R, tint.clone().multiplyScalar(0.25), 7, 5)
  } else {
    const core = along(p, n, (0.31 + 0.24 * open) * R)
    m.grain(along(p, n, 0.29 * R), n, 0.177 * R, 0.28 * R, C(0xc48431), 9, 4)
    pollen(m, core, n, plane, s * (0.43 + 0.85 * open), random(f.seed + 7253), 39, true)
  }
  for (let i = total - 1; i >= 0; i--) {
    if (i < guards) m.part('petal', 'P' + i, bulb, 'F0')
    const t = i / (total - 1),
      guard = 1 - t
    const a = spin + i * 2.39996 + rnd(-0.15, 0.15)
    const stage = open ** (0.66 + 0.93 * t)
    const rim = stage * guard ** 1.15
    const phase = rnd(0, TAU)
    const angularWidth = rose ? rnd(0.96, 1.22) + 0.92 * t ** 2 : rnd(0.88, 1.09) - 0.31 * t
    const lateral = R * mix(1, throat, rose ? t ** 1.05 : t) * rnd(0.957, 1.058)
    const height =
      R *
      (rose ? 1.35 - 0.114 * rim - 0.09 * t * t : 1.03 - 0.15 * rim - 0.185 * t * open) *
      (1 - 0.16 * bud) *
      rnd(rose ? 0.956 : 0.915, rose ? 1.045 : 1.09)
    const bias = rnd(-0.18, 0.18)
    const hue = tint
      .clone()
      .lerp(C(0xffd6b9), rnd(0.004, 0.071) * guard)
      .multiplyScalar(rnd(0.87, 1.09))
    const curl = rose ? rnd(0.177, 0.277) : rnd(0.09, 0.212)
    // Spend the tessellation on the exposed rims. The central spiral is
    // mostly hidden, so the complete flower stays within one mesh budget.
    const [columns, rows, refineAt] = rose
      ? i < guards
        ? [36, 12, 7]
        : i < 18
          ? [22, 10]
          : [16, 9]
      : i < guards
        ? [32, 12, 8]
        : i < 21
          ? [20, 8]
          : [16, 8]
    const blush = C(rose ? 0xffb89f : 0xffe4c2)
    m.grid(
      columns,
      rows,
      (u, y) => {
        const v = 1 - (1 - y) ** 1.36
        const x = Math.sin(2.31 * (u - 0.5)) / Math.sin(1.155),
          edge = x * x
        const tip = v ** 3.6,
          shoulder = Math.sin(Math.PI * v)
        const cap = 1 - Math.max(0, 1 - edge) ** 0.64
        const twist =
          x * (0.55 + 0.45 * Math.sqrt(v) - 0.022 * tip) * angularWidth +
          v * (rose ? 0.39 + 0.76 * t : 0.16) +
          bias * v
        const angle = a + twist
        const w = Math.sin(5 * x + phase + 2 * v) + 0.45 * Math.cos(9 * x + 2 * phase - v)
        const seam = Math.sin(13 * x + phase + v) + 0.48 * Math.sin(19 * x + 0.5 * phase + 3 * v)
        const crimp = rose ? 0.035 * w + 0.008 * seam : 0.061 * w + 0.02 * seam
        const flute = Math.cos(6 * x + phase + 1.7 * v)
        const hem = v ** 8 * (0.47 + 0.53 * Math.cos(4 * x + phase))
        const notch = Math.exp(-((x - 0.23 * Math.sin(phase)) ** 2) * 81)
        const arc = 0.086 + 0.388 * shoulder + 0.678 * v
        const outer = 0.68 * shoulder + 0.08 * v + 0.108 * tip
        const rolled =
          (tip + 0.29 * v ** 8 + 0.23 * hem) *
          rim *
          (0.31 + 0.69 * (1 - edge)) *
          (1 + 0.16 * flute + crimp)
        const girth = arc * stage + (1 - stage) * outer * 0.545 + curl * rolled * (0.93 + 0.07 * t)
        const wave =
          0.066 * Math.sin(3 * angle + spin + t * 7) + 0.041 * Math.cos(2 * angle - 0.63 + 9 * t)
        const side = 1 + (0.131 + 0.17 * t) * x * v - 0.125 * edge + crimp * v + wave * (0.29 + 0.71 * v)
        const r = lateral * girth * side * (1 + 0.057 * hem * (rose ? 0.84 : 1.13))
        const h =
          height *
          (v * (1 - 0.39 * cap + 0.47 * bias * x) +
            0.115 * shoulder * v -
            0.076 * rolled -
            0.101 * v ** 10 * rim +
            crimp * tip * (rose ? 0.33 : 0.41) +
            0.29 * wave * tip +
            v ** 6 *
              (rose ? 0.017 * flute - 0.032 * notch : 0.012 * seam - 0.043 * notch + 0.029 * flute) -
            hem * rim * (rose ? 0.097 : 0.054))
        const vertex = along(bulb, radial(plane, angle), r)
          .addScaledVector(n, h)
          .addScaledVector(plane[0], 0.086 * v * t * R)
        const gain =
          (0.255 + 0.76 * v ** 1.58 + 0.33 * tip) *
          (1 - 0.33 * t) *
          (0.963 + 0.115 * x + 0.095 * w + 0.068 * seam - 0.078 * notch * tip)
        const pigment = hue
          .clone()
          .lerp(blush, (0.074 * tip + 0.051 * v ** 15 + 0.023 * hem) * (0.46 + 0.54 * guard))
        m.vertex(vertex, pigment, gain, u, v, 0, (rose ? 0.67 : 0.79) * (0.15 + 0.85 * v))
      },
      3,
      2,
      refineAt,
    )
  }
}

export function tulip(f) {
  const { m, p, s, tint, rnd, open } = f
  const n = f.n.clone().addScaledVector(UP, 0.94).normalize(),
    plane = frame(n)
  const phase = rnd(0, TAU)
  m.part('bloom', 'F0', p)
  m.grain(along(p, n, 0.013 * s), n, 0.0037 * s, 0.014 * s, C(0xb9ba53), 10, 6)
  for (let k = 0; k < 6; k++) {
    const side = radial(plane, phase + (k * TAU) / 6)
    const q = along(p, n, 0.024 * s).addScaledVector(side, 0.0081 * s)
    m.twig(p, q, 0.001 * s, 0.00071 * s, C(0xffcb68))
    m.grain(q, n, 0.00135 * s, 0.0056 * s, C(0x582d1c), 7, 4)
    if (k % 2)
      m.grain(
        along(p, n, 0.027 * s).addScaledVector(side, 0.00182 * s),
        side,
        0.0016 * s,
        0.0036 * s,
        C(0xe7dc88),
        7,
        4,
      )
  }
  // The three inner tepals shelter the anthers and stay part of the
  // central picking target. Outer tepals have distinct cut ranges.
  for (let j = 0; j < 6; j++) {
    const inside = j < 3
    if (!inside) m.part('petal', 'P' + j, p, 'F0')
    const angle = phase + (inside ? Math.PI / 3 : 0) + (j * TAU) / 3 + rnd(-0.065, 0.065)
    const color = tint.clone().lerp(C(0xffda98), rnd(0.012, 0.123)).multiplyScalar(rnd(0.9, 1.12))
    const h = s * rnd(0.061, 0.069) * (inside ? 0.95 : 1)
    const size = s * (inside ? 0.022 : 0.025)
    const flare = open ** (inside ? 1.46 : 1.21) * rnd(0.84, 1.12)
    const bias = rnd(-0.18, 0.18)
    const root = C(0xffbb45)
    m.grid(26, 23, (u, t) => {
      const x = Math.sin(Math.PI * (u - 0.5))
      const cap = 1 - Math.sqrt(1 - x * x)
      const v = t * (1 - (inside ? 0.34 : 0.267) * cap)
      const warp = 0.032 * Math.sin(6 * x + angle + 2 * v) + 0.014 * Math.cos(14 * x + angle + 2 * v)
      const a = angle + x * (1.11 - 0.22 * v) + bias * v
      const convex = Math.sin(Math.PI * v) ** 0.695
      const r =
        size *
        (0.106 + 0.694 * convex + 0.83 * v * flare + 0.41 * v ** 5 * flare) *
        (1 + 0.13 * x + warp)
      const lift = h * (v * (1 - 0.16 * flare) + warp * v ** 3 + 0.051 * x * v)
      const q = along(p, n, lift).addScaledVector(radial(plane, a), r)
      const pigment = color
        .clone()
        .lerp(root, 0.88 * (1 - v) ** 5)
        .lerp(C(0xffdfbd), 0.129 * t ** 8 * (0.67 + 0.33 * Math.cos(6 * x + angle)))
      const gain = 0.61 + 0.49 * Math.sqrt(t) + 0.062 * Math.cos(15 * x + phase) + 0.093 * x * x
      m.vertex(q, pigment, gain, u, t, 0, 0.42 + 0.39 * t)
    })
  }
}

// Tiny tubular florets have a darker throat and lobed, pollen-tipped lips.
// Folding the last ring inward gives depth at macro scale without a second mesh.
function floret(m, p, axis, radius, h, pigment, tip, spin) {
  const plane = frame(axis)
  m.grid(8, 3, (u, v) => {
    const lobes = 0.5 + 0.5 * Math.cos(4 * TAU * u)
    const mouth = v === 1
    const lip = m.lite ? v === 0.5 : v > 0.5 && !mouth
    const r = radius * (mouth ? 0.08 : lip ? 0.83 + 0.17 * lobes : 0.64)
    const rise = mouth ? 0.53 : lip ? 0.74 + 0.31 * lobes : 1.35 * v - 0.26
    const q = along(p, axis, h * rise).addScaledVector(radial(plane, TAU * u + spin), r)
    const hue = lip ? pigment.clone().lerp(tip, 0.23 + 0.67 * lobes) : pigment
    m.vertex(q, hue, mouth ? 0.36 : lip ? 1.06 : 0.71, u, v, 0, 0.085)
  })
}

export function daisy(f) {
  const { m, p, n, s, tint, open, rnd } = f
  const plane = frame(n),
    total = 29
  const base = along(p, n, 0.002 * s)
  m.part('bloom', 'F0', p)
  m.grain(base, n, 0.009 * s, 0.0043 * s, C(0xda8d14), 15, 6)
  const seedColor = random(f.seed + 437)
  const count = m.lite ? 42 : 147
  const pollenTint = C(0xffe876)
  for (let k = 0; k < 10; k++) {
    const dir = radial(plane, (k * TAU) / 10)
      .addScaledVector(n, -0.34)
      .normalize()
    leaf(m, p, dir, n, 0.012 * s, 0.0042 * s, C(0x829738), {
      type: 'blade',
      detail: 0.41,
      phase: k,
      twist: 0.071,
    })
  }
  for (let j = 0; j < count; j++) {
    const q = Math.sqrt(j / count),
      out = radial(plane, j * 2.39996)
    const pos = along(base, n, s * 0.0043 * Math.sqrt(1 - q * q)).addScaledVector(out, q * 0.009 * s)
    const color = C(0x87460f)
      .lerp(C(0xffb70d), q ** 0.74)
      .multiplyScalar(seedColor(0.69, 1.26))
    const axis = n
      .clone()
      .addScaledVector(out, q * 0.56)
      .normalize()
    floret(
      m,
      pos,
      axis,
      (m.lite ? 0.00134 : 0.00078) * s,
      seedColor(0.001, 0.00159) * s,
      color,
      pollenTint,
      j,
    )
  }
  for (let i = 0; i < total; i++) {
    m.part('petal', 'P' + i, base, 'F0')
    const out = radial(plane, ((i + rnd(-0.17, 0.17)) * TAU) / total)
    const L = s * rnd(0.022, 0.029)
    petal(m, base, n, out, tint, L, rnd(0.006, 0.01) * s, {
      start: rnd(-0.18, 0.1) + 1.11 * (1 - open) + 0.17 * (i % 2),
      offset: 0.007 * s,
      arc: 0.18,
      cupping: 0.31,
      fold: 0.004,
      flute: 0.03,
      frill: 0.05,
      phase: rnd(0, TAU),
      taper: 0.45,
      widthAt: 0.67,
      gain: rnd(0.8, 1.14),
      cols: 10,
      rows: 13,
    })
  }
}

// The hydrangea is an irregular hemisphere of cymes. Outer florets tip
// sideways instead of always facing the camera. Share the stem mesh.
export function hydrangea(f) {
  const { m, p, n, s, tint, open, rnd, stemColor } = f
  const base = n.clone().addScaledVector(UP, 0.5).normalize(),
    planes = frame(base)
  const count = 49
  const reach = 0.046 * s * (0.72 + 0.28 * open)
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996,
      h = 1 - (1.29 * (i + 0.15)) / count
    const dir = radial(planes, a)
      .multiplyScalar(Math.sqrt(1 - h * h))
      .addScaledVector(base, h)
    const q = along(p, dir, reach * rnd(0.84, 1.03))
    const littlePlane = frame(dir)
    m.part('bloom', 'F' + i, p)
    m.twig(p, q, 0.00097 * s, 0.00051 * s, stemColor, 4)
    const size = rnd(0.014, 0.018) * s
    const color = tint.clone().multiplyScalar(rnd(0.71, 1.02)).lerp(C(0xf7edff), rnd(0.035, 0.29))
    for (let k = 0; k < 4; k++) {
      const out = radial(littlePlane, a + (k * TAU) / 4)
      petal(m, q, dir, out, color, size, size * rnd(0.87, 1.1), {
        start: rnd(-0.3, 0.2) + 0.71 * (1 - open),
        arc: rnd(0.14, 0.48),
        phase: a,
        cupping: 0.29,
        taper: 0.61,
        widthAt: 0.62,
        scatter: 0.79,
        rootGain: 0.56,
        cols: 6,
        rows: 5,
      })
    }
    floret(m, q, dir, 0.00191 * s, 0.00288 * s, C(0x919dc9), C(0xfff9dc), a)
  }
}

function moth(f, p, n, s, id, parent) {
  const { m, tint, rnd, open } = f
  const planes = frame(n)
  m.part('bloom', id, p, parent)
  const lip = along(p, n, 0.006 * s)
  m.grain(p, n, 0.0039 * s, 0.0082 * s, C(0xffdc99), 9, 6)
  for (let i = 0; i < 11; i++) {
    const a = (TAU * i) / 11
    const mark = along(lip, n, 0.00739 * s).addScaledVector(radial(planes, a), 0.00237 * s)
    m.grain(mark, n, 0.00055 * s, 0.0008 * s, C(0x972555), 4, 2)
  }
  for (let i = 0; i < 3; i++) {
    const dir = radial(planes, -Math.PI / 2 + (i - 1) * 1.03)
    petal(m, lip, n, dir, C(i === 1 ? 0xe03579 : 0x92215c), 0.016 * s, 0.009 * s, {
      start: 0.76,
      arc: -0.81,
      cupping: 0.56,
      flute: 0.06,
      scatter: 0.53,
      cols: 7,
      rows: 8,
    })
  }
  m.grain(along(lip, n, 0.004 * s), n, 0.0034 * s, 0.0049 * s, C(0xffbf3d), 8, 4)
  m.grain(along(lip, planes[1], 0.005 * s), n, 0.004 * s, 0.0056 * s, C(0xfff1da), 8, 4)
  for (let i = 0; i < 5; i++) {
    m.part('petal', 'P' + id + 'a' + i, p, id)
    const outer = i < 3
    const out = radial(planes, outer ? Math.PI / 2 + (i * TAU) / 3 : i === 3 ? 0.18 : Math.PI - 0.18)
    const color = tint.clone().multiplyScalar(rnd(0.87, 1.04))
    petal(m, p, n, out, color, (outer ? 0.038 : 0.042) * s, (outer ? 0.022 : 0.041) * s, {
      start: (outer ? -0.32 : 0.032) + 0.73 * (1 - open),
      arc: 0.48,
      round: 0.07,
      flute: 0.055,
      bias: rnd(-0.09, 0.09),
      phase: rnd(0, TAU),
      cupping: 0.21,
      taper: 0.51,
      widthAt: 0.65,
      scatter: 0.86,
      rootGain: 0.61,
      cols: 16,
      rows: 13,
      rootHue: C(0xda3671),
    })
  }
}
export function orchid(f) {
  const { m, p, path, n, s, turn, stemColor } = f
  const right = V(Math.cos(turn), 0.09, -Math.sin(turn)).normalize()
  for (let i = 0; i < 4; i++) {
    const t = 1 - i * 0.138,
      side = i % 2 ? 1 : -1
    const q =
      i === 0
        ? p
        : along(path(t), right, s * (i === 1 ? 0.042 : 0.062) * side).addScaledVector(
            n,
            s * (0.014 + 0.011 * i),
          )
    if (i) m.part('branch', 'B' + i, path(t))
    if (i)
      m.tube(
        (v) =>
          path(t)
            .lerp(q, v)
            .addScaledVector(UP, 0.012 * s * Math.sin(Math.PI * v)),
        0.00143 * s,
        0.00089 * s,
        stemColor,
        6,
        5,
      )
    const dir = n
      .clone()
      .addScaledVector(right, side * 0.29)
      .addScaledVector(UP, -0.18)
      .normalize()
    moth(f, q, dir, s * (0.71 + i * 0.093), 'F' + i, i ? 'B' + i : '')
  }
  const v = right.clone().addScaledVector(UP, 0.81).normalize()
  for (let i = 0; i < 2; i++) {
    const q = along(p, v, s * (0.035 + i * 0.018)).addScaledVector(UP, (i ? 0.009 : -0.006) * s)
    m.part('branch', 'B' + (4 + i), p)
    m.twig(p, q, 0.0012, 0.00084, stemColor)
    m.part('bloom', 'F' + (4 + i), q, 'B' + (4 + i))
    m.grain(
      q,
      v,
      (i ? 0.006 : 0.0087) * s,
      0.011 * s,
      f.tint.clone().lerp(C(0x96b052), i ? 0.58 : 0.27),
      12,
      9,
    )
  }
}

export function delphinium(f) {
  const { m, n, path, turn, s, tint, open, rnd, stemColor } = f
  const total = 16
  for (let i = 0; i < total; i++) {
    const t = 1 - (0.57 * i) / total,
      angle = i * 2.4 + turn
    const start = path(t)
    const dir = V(Math.cos(angle), rnd(0.31, 0.66), Math.sin(angle)).addScaledVector(n, 0.58).normalize()
    const plane = frame(dir),
      size = (0.48 + (0.57 * i) / total) * s
    const q = along(start, dir, 0.028 * size)
    m.part('branch', 'B' + i, start)
    m.twig(start, q, 0.00084, 0.00065, stemColor)
    m.grain(start, dir, 0.00255, 0.0031, C(0x778540))
    m.part('bloom', 'F' + i, q, 'B' + i)
    const color = tint
      .clone()
      .multiplyScalar(rnd(0.68, 1.17))
      .lerp(C(0xf6efff), 0.16 * t)
    if (i < 2) {
      m.grain(q, dir, 0.008 * s, 0.011 * s, color, 7, 5)
      continue
    }
    const spur = along(q, dir, -0.016 * size).addScaledVector(UP, 0.01 * size)
    m.tube(
      (t) =>
        q
          .clone()
          .lerp(spur, t)
          .addScaledVector(UP, 0.0037 * size * Math.sin(Math.PI * t)),
      0.0041 * size,
      0.00068 * size,
      color,
      6,
      5,
    )
    for (let j = 0; j < 5; j++) {
      const out = radial(plane, (j * TAU) / 5 + angle)
      petal(m, q, dir, out, color, 0.022 * size, 0.018 * size, {
        start: 0.13 + 0.87 * (1 - open) + 0.33 * t ** 4,
        arc: rnd(0.13, 0.56),
        cupping: 0.52,
        taper: 0.54,
        widthAt: 0.58,
        phase: angle,
        flute: 0.1,
        frill: 0.11,
        cols: 8,
        rows: 9,
      })
    }
    for (let lobe = 0; lobe < 3; lobe++) {
      const side = radial(plane, angle + (lobe * TAU) / 3)
      const point = along(q, dir, 0.00482 * size).addScaledVector(side, 0.00247 * size)
      const axis = dir.clone().addScaledVector(side, 0.59).normalize()
      m.grain(point, axis, 0.00217 * size, 0.0047 * size, C(0xfff7e4), 7, 4)
    }
    m.grain(along(q, dir, 0.0082 * size), dir, 0.0023 * size, 0.0024 * size, C(0x44424c), 5, 3)
  }
}

export function eucalyptus(f) {
  const { m, path, p, seed, turn, s, tint, open, leaves, stemColor } = f
  const rnd = random(seed + 137)
  rnd()
  const rad = turn + rnd(0, TAU)
  for (let i = 0; i < Math.round(10 * leaves); i++) {
    const t = 1 - i * 0.079
    const base = path(t)
    for (let j = 0; j < 2; j++) {
      const angle = rad + i * 1.61 + j * Math.PI + rnd(-0.19, 0.19)
      const size = (0.49 + 1.39 * (1 - t)) * s * rnd(0.84, 1.15)
      const dir = V(
        Math.cos(angle),
        0.22 + 0.67 * (1 - open) + 0.25 * t + 0.09 * Math.sin(i),
        Math.sin(angle),
      ).normalize()
      const tip = along(base, dir, 0.007 * size)
      m.part('leaf', 'L' + (i * 2 + j), base)
      m.twig(base, tip, 0.00082, 0.00052, stemColor)
      const normal = V(0.3 * Math.sin(angle), 1, 0.54)
      const color = tint
        .clone()
        .lerp(C(0xbccd96), rnd(0.026, 0.19) + 0.19 * t)
        .multiplyScalar(rnd(0.81, 1.12))
      leaf(m, tip, dir, normal, 0.039 * size, 0.034 * size, color, {
        type: 'coin',
        cols: 14,
        rows: 18,
        phase: angle,
        twist: 0.13 * Math.sin(angle) + rnd(-0.14, 0.14),
        droop: 0.31 - 0.25 * t,
      })
    }
  }
  m.stem()
  m.grain(p, UP, 0.0016 * s, 0.0025 * s, stemColor)
}

// A single bent blade, with its root and tip held still during editing.
export function grass({ m, p, tint, s, open, turn, bend }) {
  const span = Math.hypot(p.x, p.z)
  const cross = span > 1e-6 ? V(-p.z / span, 0, p.x / span) : V(1, 0, 0)
  const rise = span * 0.236 * (0.5 + 0.5 * open) + bend * Math.min(0.31 * span, 0.09)
  const bow = bend * Math.min(0.15 * p.length(), 0.13)
  const point = (t) =>
    V(p.x * t, p.y * t + rise * 4 * t * (1 - t), p.z * t).addScaledVector(
      cross,
      bow * Math.sin(t * Math.PI),
    )
  m.path = point
  m.grid(6, 54, (u, t) => {
    const center = point(t)
    const tangent = point(t + 0.0001)
      .sub(point(t - 0.0001))
      .normalize()
    const across = V()
      .copy(cross)
      .applyAxisAngle(tangent, turn + 0.52 + 0.57 * Math.sin(t * 2.7))
    const face = V().crossVectors(across, tangent).normalize()
    const half = 0.00283 * s * (1 - t ** 2.85) * (0.81 + 0.19 * Math.sin(t * 4))
    const x = u * 2 - 1
    const q = center.addScaledVector(across, half * x).addScaledVector(face, half * 0.29 * Math.abs(x))
    const edge = Math.abs(x) ** 3
    const grain = Math.cos(3 * Math.PI * x + 0.47 * Math.sin(4 * t))
    const color = tint.clone().lerp(C(0xc4bb54), 0.13 * edge + 0.11 * t ** 4)
    m.vertex(
      q,
      color,
      0.66 + 0.48 * t + 0.24 * edge + 0.079 * grain,
      u,
      t,
      2,
      0.31 + 0.29 * t + 0.18 * edge,
    )
  })
}
