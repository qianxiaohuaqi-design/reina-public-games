import { Group, Mesh, CatmullRomCurve3 } from 'three'
import { Form, V, C, UP, TAU, leaf, clamp, along, random, frame, radial } from './botany/form.js'
import { acquireSurface, releaseSurface } from './botany/surface.js'
import { bougainvillea, poppy } from './botany/bloom.js'
import { rosette, tulip, hydrangea, orchid, daisy, eucalyptus, delphinium, grass } from './botany/species.js'

export { updateBotany } from './botany/surface.js'
const kinds = {
  bougainvillea: [bougainvillea, 0xfa4d7b, 0.00248, 5],
  poppy: [poppy, 0xfff9e8, 0.00189, 2],
  peony: [rosette, 0xff7a87, 0.0031, 4],
  tulip: [tulip, 0xff987c, 0.00386, 3],
  rose: [rosette, 0xda244a, 0.00292, 4],
  hydrangea: [hydrangea, 0x658ad9, 0.0038, 4],
  orchid: [orchid, 0xfff4f7, 0.00248, 2],
  daisy: [daisy, 0xfff8db, 0.00156, 4],
  eucalyptus: [eucalyptus, 0x749884, 0.00249, 0],
  delphinium: [delphinium, 0x4260c7, 0.0025, 3],
  grass: [grass, 0x718122, 0, 0],
}

function buildStem(end, bend, seed, woody) {
  const rnd = random(seed + 379)
  const lean = V(end.x, 0, end.z)
  const sideways = V(0.85, 0, -0.53).normalize()
  const reach = Math.min(0.6, end.length())
  const pts = []
  for (const t of woody
    ? [0, 0.1, 0.23, 0.32, 0.4, 0.48, 0.54, 0.63, 0.73, 0.82, 0.89, 0.96, 1]
    : [0, 0.21, 0.54, 0.8, 1]) {
    const wave = Math.sin(t * Math.PI)
    const q = V(0, end.y * t, 0)
      .addScaledVector(lean, t * (0.41 + 0.59 * t))
      .addScaledVector(sideways, bend * reach * 0.29 * wave)
    if (woody)
      q.addScaledVector(sideways, rnd(-0.063, 0.063) * reach * wave).addScaledVector(
        V(0, 0, 1),
        0.014 * wave * Math.sin(t * 25),
      )
    q.z += 0.054 * reach * Math.sin(2 * Math.PI * t) * wave
    pts.push(q)
  }
  const curve = new CatmullRomCurve3(pts, false, 'catmullrom', woody ? 0.36 : 0.5)
  return (t) => curve.getPoint(t)
}

function foliage(f, count, strength, radius) {
  const { m, path, seed, stemColor, kind, turn } = f
  const rnd = random(seed + 427)
  rnd()
  const side = rnd(0, TAU) + turn
  const strap = kind === 'tulip' || kind === 'orchid'
  const segmented = kind === 'daisy' || kind === 'poppy'
  const rose = kind === 'rose',
    peony = kind === 'peony',
    tall = kind === 'delphinium'
  const compound = rose || peony || tall
  const serrated = rose || kind === 'hydrangea'
  const upper = strap || segmented || tall ? 0.46 : kind === 'hydrangea' ? 0.89 : 0.75
  for (let i = 0; i < Math.round(count * strength); i++) {
    const t = 0.173 + ((upper - 0.173) * (i + rnd(0.28, 0.92))) / count
    const base = path(t)
    const angle = side + i * 2.39996 + rnd(-0.21, 0.21)
    const dir = V(Math.cos(angle), strap ? rnd(1.1, 2.2) : rnd(-0.15, 0.91), Math.sin(angle)).normalize()
    const tip = along(base, dir, compound ? rnd(0.024, 0.046) : rnd(0.005, 0.012))
    const id = 'BL' + i
    m.part(compound ? 'branch' : 'leaf', compound ? id : 'L' + i, base)
    const node = path(t + 0.004)
      .sub(path(t - 0.004))
      .normalize()
    const glaze = C(0xb54927).lerp(stemColor, strap ? 0.88 : 0.49)
    m.grain(base, node, radius * 1.064, radius * 1.34, glaze, 6, 3)
    m.twig(base, tip, strap ? 0.00146 : 0.00089, 0.00054, stemColor)
    const face = V(0, 1, 0.42).addScaledVector(radial(frame(dir), angle), 0.42)
    const blade = strap
      ? rnd(0.135, 0.205)
      : kind === 'hydrangea'
        ? rnd(0.08, 0.119)
        : peony
          ? rnd(0.054, 0.077)
          : rnd(0.04, 0.066)
    const color = (strap ? C(0x557c44) : C(0x435c2a)).lerp(C(0x96a649), rnd(0.05, 0.39) + 0.37 * t)
    if (compound) m.part('leaf', 'L' + i, tip, id)
    leaf(m, tip, dir, face, blade, blade * (strap ? 0.21 : segmented ? 0.31 : peony ? 0.42 : 0.64), color, {
      twist: strap ? rnd(-0.23, 0.16) : rnd(-0.23, 0.28),
      phase: angle,
      droop: strap ? rnd(0.16, 0.45) : rnd(0.09, 0.349),
      type: strap ? 'blade' : 'leaf',
      ratio: serrated ? 0.69 : 0.81,
      teeth: serrated ? 0.095 : segmented ? 0.39 : peony ? 0.13 : 0,
      cols: compound ? 8 : strap ? 14 : 12,
      rows: compound ? 22 : strap ? 20 : serrated ? 26 : 16,
    })
    if (compound) {
      const fork = base.clone().lerp(tip, 0.58)
      const flank = V().crossVectors(dir, face).normalize()
      for (let j = 0; j < 2; j++) {
        const forward = dir
          .clone()
          .addScaledVector(flank, (j === 0 ? 1 : -1) * rnd(1.23, 1.89))
          .normalize()
        const length = blade * rnd(0.57, 0.79)
        m.part('leaf', 'L' + i + 'a' + j, fork, id)
        leaf(
          m,
          fork,
          forward,
          face,
          length,
          length * (rose ? 0.68 : 0.43),
          color.clone().multiplyScalar(rnd(0.76, 1.08)),
          {
            twist: rnd(-0.15, 0.18),
            phase: angle + j * 0.76,
            droop: rnd(0.12, 0.34),
            teeth: rose ? 0.106 : 0.15,
            cols: 6,
            rows: 14,
          },
        )
      }
    }
  }
  // Along a rose cane the small recurved prickles remain after de-leafing.
  if (rose) {
    m.stem()
    const spines = random(seed + 316)
    for (let j = 0; j < 8; j++) {
      const t = 0.15 + 0.082 * j + spines(0.01, 0.051)
      const a = side + j * 2.12,
        dir = V(Math.cos(a), 0, Math.sin(a))
      const root = along(path(t), dir, 0.002)
      const back = path(t - 0.012)
        .sub(path(t))
        .normalize()
      const tip = along(root, dir, spines(0.003, 0.006)).addScaledVector(back, 0.0027)
      m.tube(
        (v) =>
          root
            .clone()
            .lerp(tip, v)
            .addScaledVector(dir, 0.0012 * Math.sin(v * Math.PI)),
        0.0016,
        0.00006,
        C(0x9a6440),
        3,
        5,
      )
    }
  }
}

const living = new WeakMap()

/**
 * One pickable mesh per specimen. The path uses local metres and each
 * range in userData.parts addresses faces [start,start+count). Supplying
 * fragment keeps one subtree on a new stalk. Pruning wins over grafting.
 */
export function makeFlower(spec = {}) {
  const { kind = 'poppy', seed = 1, x = 0, y = 0.39, z = 0, bend = 0, turn = 0, color } = spec
  const [bloom, defaultColor, radius, count] = Object.hasOwn(kinds, kind) ? kinds[kind] : kinds.poppy
  const tint = C(/^#[0-9a-f]{6}$/i.test(color) ? color : defaultColor)
  const open = clamp(spec.open ?? 0.9),
    s = clamp(spec.scale ?? 1, 0.5, 1.6)
  const p = V(x, y, z)
  const m = new Form(spec, p)
  const rnd = random(seed + 225)
  const woody = kind === 'bougainvillea'
  const path = buildStem(p, bend, seed, woody)
  const stemColor = C(
    woody
      ? 0x876345
      : kind === 'eucalyptus'
        ? 0x92785a
        : kind === 'tulip'
          ? 0x82a05a
          : kind === 'rose'
            ? 0x749034
            : 0x839347,
  )
  if (radius) m.tube(path, radius, radius * (woody ? 0.36 : 0.7), stemColor, woody ? 39 : 26, 9)
  // The bud follows its peduncle. As it opens, the head nods off-axis,
  // with tilt and azimuth seeded independently of the viewer.
  rnd()
  const tilt = rnd(0.49, 1.13) * (0.7 + 0.3 * open)
  const tangent = path(1).sub(path(0.98)).normalize()
  const n = V(0, Math.cos(tilt), Math.sin(tilt))
    .applyAxisAngle(UP, rnd(-0.89, 0.89))
    .addScaledVector(tangent, 0.28)
    .normalize()
    .applyAxisAngle(UP, turn)
  const f = {
    m,
    p,
    n,
    path,
    tint,
    open,
    s,
    rnd,
    seed,
    stemColor,
    turn,
    kind,
    bend,
    leaves: clamp(spec.leaves ?? 1),
  }
  foliage(f, count, f.leaves, radius)
  m.stem()
  if (radius) m.grain(p, n, radius * 0.91, radius * 0.95, stemColor, 8, 5)
  bloom(f)
  const plant = new Group()
  plant.userData.parts = m.parts
  plant.userData.path = Array.from({ length: 49 }, (_, i) => (m.path || path)(i / 48))
  plant.name = kind
  const mesh = new Mesh(m.build(), acquireSurface())
  mesh.name = kind + ' · stem and corolla'
  mesh.castShadow = mesh.receiveShadow = true
  plant.add(mesh)
  living.set(plant, mesh)
  return plant
}

export function disposeFlower(plant) {
  const mesh = living.get(plant)
  if (!mesh) return
  mesh.geometry.dispose()
  mesh.removeFromParent()
  releaseSurface()
  living.delete(plant)
}
