import { V, C, UP, along, frame, radial, TAU, mix, leaf, random } from './form.js'

// Sweep across the bloom axis. A circular midrib controls cupping, while
// the near-tip flare and offset waves are different on each side.
export function petal(
  m,
  base,
  n,
  out,
  tint,
  length,
  width,
  {
    start = 0.1,
    arc = 0.6,
    curl = 0,
    flute = 0.07,
    cupping = 0.23,
    bias = 0.09,
    phase = 0,
    taper = 0.55,
    widthAt = 0.5,
    fold = 0.012,
    frill = 0.02,
    gain = 1,
    rootGain = 0.42,
    scatter = 0.72,
    round = 0,
    rootHue = null,
    cols = 12,
    rows = 12,
    offset = 0,
  } = {},
) {
  const side = V().crossVectors(n, out).normalize()
  const radius = length / (arc || 1)
  const rootX = Math.sin(start),
    rootY = Math.cos(start)
  m.grid(
    cols,
    rows,
    (u, t) => {
      const x = 2 * u - 1,
        ax = Math.abs(x)
      const end = Math.pow(t, 3)
      const fan = Math.pow(Math.sin(Math.PI * t), taper) * (1 + (widthAt - 0.5) * 3 * (t - 0.5))
      const L = start + t * arc
      const reach = (arc ? radius * (Math.sin(L) - rootX) : length * t * Math.cos(start)) + offset
      const lift = arc ? radius * (rootY - Math.cos(L)) : length * t * Math.sin(start)
      const rib =
        Math.sin(14 * x + phase + 0.8 * Math.sin(t * 3)) + Math.sin(23 * x + phase * 0.4) * 0.37
      const wave = Math.sin(7 * x + phase + 4 * t) + 0.66 * Math.sin(12 * t - 4 * x + phase)
      const w = (0.025 * (1 - t) + 0.008 + fan) * width * 0.5
      const warp = (0.5 * wave + 0.5 * rib) * frill * length * (t * t + ax * 0.3) * fan
      const shape = length * (0.035 * Math.sin(7 * t + phase) * fan + bias * x * fan * 0.14)
      const slope = w * (cupping * x * x + flute * wave * ax + bias * x)
      const wrinkle = rib * fold * length * (0.09 + 0.96 * t) * (0.11 + 0.89 * fan)
      const rounding = round * fan * x * x
      const q = along(base, out, reach * (1 - rounding) + warp + 0.02 * length * wave * ax * fan)
        .addScaledVector(side, w * x * (1 - 0.5 * rounding) + shape)
        .addScaledVector(
          n,
          lift + slope + end * curl * length + wrinkle + round * 0.13 * length * wave * fan * x,
        )
      const brightness = gain * (mix(rootGain, 1.02, t ** 0.64) + 0.069 * ax + 0.05 * rib + 0.053 * wave)
      const pigment = rootHue ? tint.clone().lerp(rootHue, 0.71 * (1 - t) ** 2.8) : tint
      m.vertex(q, pigment, brightness, u, t, 0, scatter * (0.5 + 0.5 * t))
    },
    2,
  )
}

// Arch each filament independently. The two lobes of a pollen sac share one
// surface, with a darker longitudinal cleft and a dusting of pale pollen.
export function pollen(m, p, n, planes, s, rnd, count = 68, peony = false) {
  const core = C(peony ? 0xe99524 : 0x698f34),
    anther = C(peony ? 0xffc52d : 0xffab14),
    stalk = C(0xefaa29)
  const ochre = C(0xb85b11),
    dust = C(0xffed9c)
  const countNow = m.lite ? Math.ceil(count * 0.33) : count
  for (let i = 0; i < countNow; i++) {
    const a = TAU * i * 0.618034 + rnd(-0.061, 0.061)
    const d = radial(planes, a),
      side = radial(planes, a + Math.PI / 2)
    const root = along(p, d, 0.0036 * s)
    const spread = rnd(0.23, 1)
    const tip = along(p, d, (0.0052 + 0.0088 * spread) * s)
      .addScaledVector(n, (rnd(0.0103, 0.0147) - 0.0047 * spread) * s)
      .addScaledVector(side, rnd(-0.0017, 0.0017) * s)
    const bow = along(V(), d, rnd(0.0004, 0.0021) * s).addScaledVector(side, rnd(-0.001, 0.001) * s)
    m.tube(
      (t) =>
        root
          .clone()
          .lerp(tip, t)
          .addScaledVector(bow, 4 * t * (1 - t)),
      0.00029 * s,
      0.000116 * s,
      stalk.clone().lerp(dust, rnd(0.08, 0.38)),
      2,
      3,
    )
    const axis = tip.clone().sub(root).normalize().addScaledVector(side, rnd(-1, 1)).normalize()
    const [across, flank] = frame(axis)
    const size = rnd(0.82, 1.23) * s
    const shade = anther.clone().lerp(ochre, rnd(0, 0.8))
    m.grid(
      8,
      2,
      (u, v) => {
        const phi = u * TAU
        const split = Math.abs(Math.sin(phi))
        const r = (0.00017 + 0.00043 * Math.sin(Math.PI * v)) * size
        const q = along(tip, axis, 0.00242 * (v - 0.5) * size)
          .addScaledVector(across, r * Math.cos(phi))
          .addScaledVector(flank, r * Math.sin(phi) * (0.46 + 0.32 * (1 - split)))
        const hue = shade
          .clone()
          .lerp(ochre, split ** 5)
          .lerp(dust, v ** 4 * 0.75)
        m.vertex(q, hue, 0.59 + 0.61 * v, u, v, 0, 0.08)
      },
      4,
    )
  }
  if (peony) {
    // A peony bears a few separate carpels, without the poppy's stigmatic disk.
    for (let i = 0; i < 4; i++) {
      const dir = radial(planes, (i * TAU) / 4)
      const axis = n.clone().addScaledVector(dir, 0.34).normalize()
      const ovary = along(p, axis, 0.005 * s)
      m.grain(ovary, axis, 0.00231 * s, 0.006 * s, core.clone().lerp(C(0xa2ba44), 0.36), 7, 4)
      m.grain(along(ovary, axis, 0.0057 * s), dir, 0.0014 * s, 0.0021 * s, C(0xc64151), 6, 3)
    }
    return
  }
  // Fluted ovary and ten radiating stigmatic rays on a scalloped disk.
  const crown = along(p, n, 0.0096 * s)
  const gold = C(0xf7c453),
    moss = C(0x4b7126)
  m.grid(40, 6, (u, v) => {
    const rib = 0.5 + 0.5 * Math.cos(TAU * 10 * u)
    const r = (0.0028 + 0.00164 * Math.sin(Math.PI * v) + 0.0004 * rib) * s
    const q = along(p, n, 0.00959 * v * s).addScaledVector(radial(planes, u * TAU), r)
    m.vertex(
      q,
      moss
        .clone()
        .lerp(core, v)
        .lerp(gold, 0.22 * v * v),
      0.66 + 0.26 * rib + 0.15 * v,
      u,
      v,
      0,
      0.12,
    )
  })
  m.grid(40, 3, (u, v) => {
    const ray = 0.5 + 0.5 * Math.cos(TAU * 10 * u)
    const r = (0.00004 + 0.00412 * v + 0.00066 * ray * v) * s
    const q = along(crown, n, (0.00034 + 0.00027 * ray + 0.00044 * v ** 2) * s).addScaledVector(
      radial(planes, u * TAU),
      r,
    )
    m.vertex(
      q,
      ochre
        .clone()
        .lerp(gold, ray)
        .lerp(dust, v ** 3 * 0.45),
      0.62 + 0.46 * v,
      u,
      v,
      0,
      0.09,
    )
  })
  for (let i = 0; i < 10; i++) {
    const side = radial(planes, (TAU * i) / 10)
    const start = along(crown, n, 0.00058 * s)
    const end = along(crown, side, 0.00454 * s).addScaledVector(n, 0.00106 * s)
    m.twig(start, end, 0.00021 * s, 0.00045 * s, dust, 4)
  }
}

export function poppy(f) {
  const { m, p, n, s, tint, open, rnd } = f,
    plane = frame(n)
  const spin = rnd(-0.74, 0.9)
  const R = s * rnd(0.049, 0.053)
  m.part('bloom', 'F0', p)
  m.grain(p, n, 0.005 * s, 0.003 * s, C(0x718129), 9, 5)
  pollen(m, p, n, plane, s * (0.63 + 0.57 * open), random(f.seed + 991), 85)
  // Four petals in opposite pairs. Broad, irregular fans are pleated
  // along the radial veins. The small waves peter out at the ovary.
  for (let i = 0; i < 4; i++) {
    const inner = i >= 2
    const a = spin + (i % 2) * Math.PI + (inner ? Math.PI / 2 : 0) + rnd(-0.114, 0.114)
    const k = rnd(0.89, 1.14)
    const phase = rnd(0, TAU)
    const width = rnd(1.037, 1.236)
    const length = R * k * (inner ? 0.937 : 1)
    const pigment = tint.clone().multiplyScalar(rnd(0.89, 1.07))
    const amount = open ** (inner ? 0.89 : 0.76)
    const cup = (inner ? 0.66 : 0.358) + rnd(-0.051, 0.135)
    const root = along(p, n, inner ? 0.0013 * s : 0)
    const gold = C(0xffb02b),
      blush = C(0xffd4aa)
    m.part('petal', 'P' + i, root, 'F0')
    m.grid(67, 20, (u, row) => {
      const v = 1 - (1 - row) ** 1.28
      const x = Math.sin(2.42 * (u - 0.5)) / 0.93562,
        cap = 1 - Math.sqrt(Math.max(0, 1 - x * x))
      const t = v * (1 - 0.394 * cap + 0.041 * Math.sin(5 * x + phase) * v ** 2)
      const angle = a + width * (x * (0.71 + 0.29 * t) + 0.052 * Math.sin(phase + 2 * t))
      const wave = Math.sin(4 * x + phase + 2 * t) + 0.4 * Math.cos(7 * x + phase + 3 * t)
      const rib = Math.cos(12 * x + phase + 1.5 * t) + 0.43 * Math.cos(22 * x + phase - 2 * t)
      const threads = Math.sin(37 * x + 4 * t + phase) + 0.44 * Math.sin(61 * x + phase + 7 * t)
      const lip = v ** 4
      const turn = Math.sin(9 * x + phase + 9 * v) * lip + 0.29 * threads
      const wrinkle = 0.12 * wave * t + 0.067 * rib * v ** 1.23 + 0.016 * turn * v + 0.013 * threads * v
      const loose = 0.083 + 0.922 * t + 0.063 * Math.sin(Math.PI * t) + 0.025 * lip * rib
      const tight = 0.054 + 0.237 * Math.sin(t * Math.PI)
      const radialDistance =
        mix(tight, loose, amount) +
        (0.07 * x - 0.47 * wrinkle) * t * amount +
        0.011 * lip * threads +
        0.024 * v ** 8 * turn
      const lift =
        mix(t * 0.814, (0.08 * t + 0.91 * t * t) * cup + 0.142 * x * x * t, amount) +
        wrinkle * (0.35 + 0.65 * amount) +
        (0.017 * turn - 0.057 * (inner ? 0.62 : 1)) * v ** 9 * amount
      const q = along(root, radial(plane, angle), length * radialDistance).addScaledVector(
        n,
        length * lift,
      )
      const color = pigment
        .clone()
        .lerp(blush, 0.15 * (1 - v) + 0.097 * lip)
        .lerp(gold, 0.95 * Math.max(0, 1 - t) ** 5.5)
      const value =
        (0.41 + 0.715 * v ** 0.68 + 0.101 * lip + 0.052 * wave + 0.07 * rib + 0.037 * threads) *
        (inner ? 1 : 0.92 - 0.14 * x * x)
      m.vertex(q, color, value, u, v, 0, 0.27 + 0.71 * v ** 0.7)
    })
  }
  m.stem()
  // Fine sunlit trichomes along the peduncle, visible at macro distances.
  if (!m.lite) {
    const hair = C(0xc7bf88)
    for (let i = 0; i < 135; i++) {
      const t = rnd(0.18, 0.997),
        a = f.path(t)
      const axis = f
        .path(t + 0.001)
        .sub(f.path(t - 0.001))
        .normalize()
      const dir = radial(frame(axis), rnd(0, TAU))
      const tip = along(a, dir, rnd(0.00183, 0.00292)).addScaledVector(axis, rnd(0.0004, 0.00197))
      m.twig(along(a, dir, 0.00113), tip, 0.000069, 0.000008, hair, 3)
    }
  }
}

function florets(m, center, n, s) {
  const tip = along(center, n, 0.012 * s),
    plane = frame(n)
  m.twig(center, tip, 0.0013 * s, 0.00087 * s, C(0xf4d7a0))
  const white = C(0xfff5d9)
  for (let k = 0; k < 5; k++) {
    const a = (TAU * k) / 5
    const q = along(tip, radial(plane, a), 0.00174 * s)
    m.grain(q, radial(plane, a), 0.00108 * s, 0.00167 * s, white, 4, 2)
  }
  m.grain(tip, n, 0.00092 * s, 0.0012 * s, C(0xe9ac28), 5, 3)
}

// A terminal cyme has three tiny ivory tubular flowers. Each grows on a
// different coloured bract, sharing the base and diverging at the tip.
function cyme(f, p, n, scale, angle, id, parent, bud = false) {
  const { m, tint, rnd, open } = f
  const plane = frame(n)
  const unfurl = bud ? open * 0.22 : Math.min(1, open * rnd(0.8, 1.26) + rnd(0, 0.11))
  const blush = tint.clone().lerp(C(0xffbd94), rnd(0.005, 0.13)).multiplyScalar(rnd(0.77, 1.14))
  m.part('bloom', 'F' + id, p, parent)
  m.grain(p, n, 0.00205 * scale, 0.00283 * scale, C(0x928142), 6, 3)
  for (let k = 0; k < 3; k++) {
    const a = angle + (k * TAU) / 3 + rnd(-0.15, 0.15)
    const side = radial(plane, a)
    const axis = n
      .clone()
      .addScaledVector(side, 0.26 + 0.13 * unfurl)
      .normalize()
    if (!bud && (!m.lite || !k)) florets(m, p, axis, scale)
  }
  for (let k = 0; k < 3; k++) {
    const side = radial(plane, angle + (k * TAU) / 3 + rnd(-0.16, 0.16))
    const dir = side
      .clone()
      .multiplyScalar(0.22 + 0.83 * unfurl)
      .addScaledVector(n, 1.03 - 0.67 * unfurl + rnd(-0.22, 0.24))
      .normalize()
    const front = n.clone().addScaledVector(side, -0.37)
    const pigment = blush.clone().multiplyScalar(rnd(0.76, 1.21))
    const len = scale * rnd(0.032, 0.041)
    if (k) m.part('petal', 'P' + id + 'a' + k, p, 'F' + id)
    leaf(m, p, dir, front, len, len * rnd(0.79, 0.97) * (0.54 + 0.46 * unfurl), pigment, {
      type: 'bract',
      phase: rnd(0, TAU),
      droop: rnd(-0.17, 0.24),
      twist: rnd(-0.29, 0.25),
      cols: bud ? 6 : 12,
      rows: bud ? 8 : 13,
    })
  }
}

export function bougainvillea(f) {
  const { m, s, p, n, rnd, path, stemColor, turn, leaves } = f
  const angle0 = turn + rnd(-0.65, 0.65)
  const crown = n.clone().addScaledVector(UP, 0.39).normalize()
  cyme(f, p, crown, 1.07 * s, angle0, 0, '')
  // Unequal, forked laterals. A kink and thorn mark each node, and a
  // shorter lateral can carry an immature inflorescence in the axil.
  const sites = [0.91, 0.83, 0.735, 0.625, 0.465]
  const spread = Math.min(1.1, 0.46 + p.length() * 1.46) * (0.67 + 0.33 * s)
  sites.forEach((site, index) => {
    const i = index + 1,
      id = 'B' + i
    const t = site + rnd(-0.021, 0.019),
      base = path(t)
    const tangent = path(t + 0.004)
      .sub(path(t - 0.004))
      .normalize()
    const a = angle0 + i * 2.97 + rnd(-0.45, 0.44)
    const side = V(Math.cos(a), rnd(0.11, 0.66), Math.sin(a) * 0.87)
      .addScaledVector(tangent, 0.2)
      .normalize()
    const across = V(-Math.sin(a), rnd(-0.14, 0.66), Math.cos(a))
    const span = spread * rnd(0.87, 1.13) * [0.052, 0.071, 0.069, 0.091, 0.059][index]
    const bow = rnd(0.06, 0.24)
    const axis = (v) =>
      along(base, side, v * span)
        .addScaledVector(UP, -Math.sin(v * Math.PI) * span * bow)
        .addScaledVector(across, 0.052 * span * Math.sin(v * 8))
    m.part('branch', id, base)
    m.grain(base, tangent, 0.00209, 0.00318, stemColor, 7, 4)
    m.tube(axis, 0.00134, 0.00055, stemColor, 9, 6)
    m.twig(
      base,
      along(base, side, -0.006 * s).addScaledVector(tangent, -0.003),
      0.00116,
      0.00004,
      C(0x8b3d32),
    )
    const q = axis(1),
      fork = axis(rnd(0.35, 0.71))
    const dir = n
      .clone()
      .multiplyScalar(0.48)
      .addScaledVector(side, 0.74)
      .addScaledVector(UP, rnd(-0.22, 0.6))
      .normalize()
    const size = s * (i === 5 ? 0.69 : i > 2 ? 0.88 : 1.04) * rnd(0.85, 1.09)
    cyme(f, q, dir, size, a, i, id)
    const lateral = across
      .clone()
      .multiplyScalar(i % 2 ? -0.78 : 0.87)
      .addScaledVector(side, 0.5)
      .addScaledVector(UP, 0.42)
      .normalize()
    const r = along(fork, lateral, span * rnd(0.47, 0.79))
    const spur = 'B' + i + 's'
    m.part('branch', spur, fork, id)
    m.tube(
      (v) =>
        fork
          .clone()
          .lerp(r, v)
          .addScaledVector(UP, -0.0042 * Math.sin(Math.PI * v)),
      0.00081,
      0.00039,
      stemColor,
      4,
      5,
    )
    cyme(
      f,
      r,
      lateral.clone().addScaledVector(UP, 0.6).normalize(),
      size * (i >= 4 ? 0.45 : 0.86),
      a + 1.4,
      i + 's',
      spur,
      i >= 4,
    )
    const lg = axis(0.24)
    const ld = along(side, lateral, -1.37).addScaledVector(UP, -0.37).normalize()
    const tip = along(lg, ld, 0.006)
    const len = rnd(0.024, 0.044)
    if (leaves > (i - 1) / 5) {
      m.part('leaf', 'LW' + i, lg, id)
      m.twig(lg, tip, 0.00072, 0.00041, C(0x916c38))
      leaf(m, tip, ld, UP, len, 0.59 * len, C(i < 3 ? 0x9a9936 : 0x61813a), {
        twist: 0.18,
        phase: a,
        detail: 0.71,
        droop: 0.23,
      })
    }
  })
}
