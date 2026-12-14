import * as T from 'three'
import { box, turn, group, instances, batch, contact, rod, surface, pickBox, pickVolume } from './geometry.js'
import { floorY as f, orchard } from './walk.js'
import { random } from './material.js'
import { catalog } from '../model.js'

function leafBlade(divisions = 4, broad = false) {
  const geometry = new T.BufferGeometry()
  const positions = [],
    colors = [],
    index = []
  for (let i = 0; i <= divisions; i++) {
    const t = i / divisions
    const w = (broad ? 0.31 : 0.204) * Math.pow(Math.sin(t * Math.PI), broad ? 0.74 : 0.91)
    const tilt = (broad ? 0.42 : 0.28) * t * t - 0.093 * Math.sin(Math.PI * t)
    for (let s = -1; s < 2; s++) {
      positions.push(
        s * w,
        t * (1 - (broad ? 0.27 : 0.09) * t * t),
        tilt + w * (s * (0.38 * t - 0.146) - 0.24 * Math.abs(s)),
      )
      const fade = (0.19 + 0.84 * t) * (s === 0 ? 1.36 : 0.83)
      colors.push(fade, fade * 0.96, fade * 0.85)
    }
    if (i < divisions)
      for (let j = i * 3; j < i * 3 + 2; j++) index.push(j, j + 1, j + 3, j + 1, j + 4, j + 3)
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

function tree(root, m, x, z, h, rng, canopy, twigs) {
  const lean = (rng() - 0.5) * 0.4
  const trunk = [
    [0, 0, 0],
    [-0.08, 0.61, -0.06],
    [0.02, 1, -0.03],
    [lean, 1.23, 0.02],
  ]
  const absolute = ([dx, dy, dz]) => [x + dx, f + dy * h, z + dz]
  const curve = new T.CatmullRomCurve3(trunk.map(absolute).map((p) => new T.Vector3(...p)))
  const bark = new T.TubeGeometry(curve, 16, 0.094 * h, 10, false)
  const pos = bark.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const t = Math.floor(i / 11) / 16
    const center = curve.getPointAt(t)
    const p = new T.Vector3().fromBufferAttribute(pos, i)
    p.sub(center)
      .multiplyScalar(0.74 + 0.92 * Math.exp(-t * 10) + 0.07 * Math.sin((i % 11) * 4))
      .add(center)
    pos.setXYZ(i, p.x, p.y, p.z)
  }
  bark.computeVertexNormals()
  surface(root, bark, m.bark)
  contact(root, m, x, f, z, 0.89, 0.95)
  for (let j = 0; j < 6; j++) {
    const phase = j * 2.4
    const tx = Math.sin(phase) * (0.34 + 0.49 * rng()),
      tz = Math.cos(phase) * (0.37 + 0.55 * rng())
    const height = 1.81 + rng() * 0.54
    rod(
      root,
      m.bark,
      [
        [0.02, 1.01, -0.03],
        [lean + tx * 0.27, 1.19, tz * 0.25],
        [tx * 0.72 + lean, height - 0.32, tz * 0.52],
        [tx + lean, height, tz],
      ].map(absolute),
      0.031 * h,
    )
    for (let k = 0; k < 4; k++) {
      const along = k * 1.64 + phase
      const bx = tx + lean + 0.433 * Math.sin(along),
        bz = tz + 0.395 * Math.cos(along)
      const by = height + 0.12 + rng() * 0.28
      rod(
        root,
        m.bark,
        [
          [tx + lean, height - 0.018, tz],
          [bx, by, bz],
        ].map(absolute),
        0.011 * h,
      )
      const [ax, ay, az] = absolute([bx, by, bz])
      // Place opposite pairs along a tapering shoot. Each leaf retains a
      // visible attachment point even when the renderer thins the crown.
      for (let shoot = 0; shoot < 5; shoot++) {
        const p = shoot * 1.257 + along + rng() * 0.32
        const reach = 0.32 + rng() * 0.31,
          rise = h * (0.196 + rng() * 0.2)
        const dx = reach * Math.sin(p),
          dz = reach * Math.cos(p)
        const len = Math.hypot(reach, rise),
          slope = Math.atan2(reach, rise)
        twigs.push([ax + dx * 0.5, ay + rise * 0.5, az + dz * 0.5, 0.005, len, 0.005, slope, p, 0])
        for (let i = 0; i < 13; i++) {
          const t = 0.145 + i * 0.07 + rng() * 0.043
          const leaf = 0.128 + rng() * 0.135,
            side = i % 2 === 0 ? -1 : 1
          const color = [0x799555, 0x9caa6b, 0xacbc7c, 0x687943, 0x566e3d, 0x4e6435][Math.floor(rng() * 6)]
          canopy.push([
            ax + dx * t,
            ay + rise * t,
            az + dz * t,
            leaf * 0.67,
            leaf,
            leaf,
            slope - 0.45 + rng() * 1.17,
            p + side * (0.49 + rng() * 0.98),
            side * (rng() - 0.5) * 0.94,
            color,
          ])
        }
      }
    }
  }
}

export function garden(parent, kit, targets, flower) {
  const { m } = kit
  const rng = random(97233)
  const root = group(parent, 'garden')

  const soil = group(root, 'threshold')
  box(soil, m.gravel, 5.53, 0.15, 7.3, -5.485, f - 0.081, 0.85)
  box(soil, m.plaster, 0.142, 0.619, 7.31, -8.246, f + 0.307, 0.85, 0.007)
  box(soil, m.workStone, 0.185, 0.052, 7.36, -8.246, f + 0.634, 0.85, 0.008)
  for (const z of [-2.808, 4.51]) {
    box(soil, m.plaster, 5.59, 0.685, 0.145, -5.466, f + 0.34, z, 0.005)
    box(soil, m.workStone, 5.68, 0.05, 0.181, -5.466, f + 0.691, z, 0.005)
  }
  for (const sign of [-1, 1]) {
    const z = sign < 0 ? -2.221 : 4.029
    box(soil, m.plaster, 0.132, 0.622, 1.14, -2.73, f + 0.309, z, 0.005)
  }
  box(soil, m.plaster, 5.5, 0.272, 5.33, 0, f - 0.211, 1)
  for (let j = 0; j < 7; j++)
    box(soil, m.timber, 0.476, 0.055, 1.886, -2.983 - j * 0.481, f - 0.027, 1.805, 0.004)
  for (let j = 0; j < 4; j++)
    box(
      soil,
      m.floor,
      0.772,
      0.05,
      0.823,
      -6.462 - (j % 2) * 0.781,
      f - 0.024,
      1.393 + Math.floor(j / 2) * 0.841,
      0.005,
    )
  batch(soil)
  const entry = group(root, 'entry', -2.811, 0, 1.793)
  for (const sign of [-1, 1]) {
    box(entry, m.dark, 0.082, 2.745, 0.083, 0.003, 0.58, 0.957 * sign, 0.004)
    rod(
      entry,
      m.copper,
      [
        [0.051, 0.006, 0.955 * sign],
        [0.092, 0.049, 0.955 * sign],
        [0.092, 0.517, 0.955 * sign],
        [0.051, 0.562, 0.955 * sign],
      ],
      0.013,
    )
  }
  box(entry, m.timber, 0.18, 0.043, 1.878, 0, f + 0.014, 0, 0.003)
  batch(entry)
  pickBox(entry, 0.07, 1.855, f, 1.95)
  targets.push({ object: entry, action: 'garden', label: '去花园采花' })

  const fixed = group(root, 'planters')
  const leaves = [],
    twigs = [],
    shrubs = [],
    moss = [],
    mulch = []
  const loam = random(97232)
  const plants = []
  const kinds = Object.keys(catalog)
  for (let j = 0; j < 2; j++) {
    const z = 0.16 + 3.24 * j
    box(fixed, m.workStone, 3.51, 0.309, 0.869, -5.455, f + 0.151, z, 0.006)
    box(fixed, m.earth, 3.414, 0.04, 0.79, -5.455, f + 0.303, z, 0.006)
    // Pebbles and chips give the topsoil a broken silhouette at grazing angles.
    for (let p = 0; p < 340; p++) {
      const x = -7.14 + 3.37 * loam(),
        depth = z - 0.36 + 0.72 * loam()
      const r = 0.005 + 0.016 * loam()
      const tint = [0x775035, 0x4d3428, 0x664c35, 0x301d13, 0xa59272, 0x543726][p % 6]
      mulch.push([x, f + 0.323, depth, r * 1.51, r * 0.41, r, loam() * 0.25, loam() * 6, loam() * 0.13, tint])
    }
    contact(fixed, m, -5.455, f, z, 6.12, 1.68)
    for (const side of [-1, 1]) {
      box(fixed, m.floor, 3.535, 0.06, 0.077, -5.455, f + 0.311, z + side * 0.404, 0.003)
      box(fixed, m.floor, 0.077, 0.06, 0.775, -5.455 + side * 1.734, f + 0.311, z, 0.003)
    }
    for (let i = 0; i < 5; i++) {
      const x = -4.146 - i * 0.66
      const kind = kinds[j * 5 + i]
      turn(
        fixed,
        m.clay,
        [
          [0.122, 0],
          [0.128, 0.012],
          [0.163, 0.15],
          [0.164, 0.161],
          [0.178, 0.165],
          [0.18, 0.174],
          [0.18, 0.202],
          [0.177, 0.206],
          [0.166, 0.206],
          [0.161, 0.194],
          [0.151, 0.161],
        ],
        x,
        f + 0.315,
        z,
        32,
      )
      turn(
        fixed,
        m.earth,
        [
          [0.16, 0],
          [0, 0.008],
        ],
        x,
        f + 0.499,
        z,
        22,
      )
      contact(fixed, m, x, f + 0.323, z, 0.831, 0.816)
      const plant = flower({
        kind,
        seed: i * 29 + 47 * j + 850,
        x: (rng() - 0.5) * 0.23,
        y: 0.411 + 0.16 * rng(),
        z: (0.5 - j) * 0.179,
        bend: (rng() - 0.5) * 0.62,
        turn: Math.PI * j + 0.33 * (2 - i),
        scale: 1.54,
      })
      plant.position.set(x, f + 0.497, z)
      pickVolume(plant, 0.185, -0.173, 0.623)
      root.add(plant)
      targets.push({
        object: plant,
        action: 'pick',
        kind,
        id: 'herbarium-' + kind,
        label: '采摘' + catalog[kind],
      })
      plants.push(plant)
      const habit = {
        bougainvillea: [0.133, 0.105, 15],
        poppy: [0.057, 0.064, 33],
        peony: [0.202, 0.146, 23],
        tulip: [0.133, 0.184, 7],
        rose: [0.172, 0.129, 16],
        hydrangea: [0.219, 0.171, 29],
        orchid: [0.179, 0.15, 12],
        daisy: [0.101, 0.12, 18],
        eucalyptus: [0.121, 0.085, 11],
        delphinium: [0.146, 0.132, 21],
      }[kind] || [0.13, 0.13, 22]
      for (let k = 0; k < habit[2]; k++) {
        const phase = rng() * Math.PI * 2
        const strap = kind === 'tulip' || kind === 'orchid' || kind === 'poppy'
        const blades = strap ? moss : shrubs
        blades.push([
          x + Math.sin(phase) * 0.027,
          f + 0.503,
          z + Math.cos(phase) * 0.027,
          habit[0] * (0.58 + loam() * 0.56),
          habit[1] * (1.15 + 1.12 * rng()),
          0.184,
          rng() * 0.99 + 0.105,
          phase,
          (rng() - 0.5) * 0.66,
          [0x385437, 0x728f4a, 0x94b865, 0x62814e][k % 4],
        ])
      }
    }
  }
  // Leave the first instances in both buffers for the collectible specimens.
  const keepGrass = moss.length,
    keepShrubs = shrubs.length
  for (const [x, z] of orchard) tree(fixed, m, x, z, 0.99 + 0.34 * rng(), rng, leaves, twigs)
  for (let n = 0; n < 885; n++) {
    const x = -8 + rng() * 5,
      z = -2.63 + rng() * 6.97
    if (z > 0.925 && z < 2.72) continue
    if (x < -3.55 && x > -7.37 && (Math.abs(z - 0.16) < 0.52 || Math.abs(z - 3.4) < 0.52)) continue
    if (z > -0.4 && x > -3.7 && z < 3.8) continue
    const stalk = 0.074 + rng() * 0.233
    contact(fixed, m, x, f - 0.005, z, stalk * 1.65, stalk * 1.38)
    for (let i = 0; i < 4; i++) {
      const angle = i * 1.57
      moss.push([
        x,
        f - 0.012,
        z,
        0.04 + 0.036 * rng(),
        stalk * rng() + 0.08,
        0.153,
        0.23 + rng() * 0.84,
        angle + rng(),
        rng() * 0.24,
        [0x667b43, 0x6b8b46, 0x879f58, 0x486334][i],
      ])
    }
    if (loam() < 0.62)
      for (let i = 0; i < 3; i++) {
        const angle = loam() * 6.28
        const tone = [0x6f8846, 0x364d32, 0x688641, 0x4f7044][n % 4]
        shrubs.push([
          x,
          f - 0.012,
          z,
          stalk * (0.56 + 0.4 * loam()),
          stalk * (0.75 + loam()),
          0.21,
          1.05 * loam(),
          angle,
          loam() * 0.53,
          tone,
        ])
      }
  }
  const stones = []
  for (let k = 0; k < 41; k++) {
    const x = -7.962 + rng() * 4.77,
      z = -2.71 + rng() * 1.31
    const r = 0.09 + rng() * 0.314
    stones.push([
      x,
      f - 0.052,
      z,
      r,
      r * 0.61,
      r * 0.84,
      rng() * 0.36,
      rng() * 4,
      rng() * 0.45,
      [0xb6ac93, 0xb3a993, 0x928e80, 0xc9c5b6][k % 4],
    ])
    contact(fixed, m, x, f - 0.005, z, 4.4 * r, 4.21 * r)
  }
  batch(fixed)
  const foliage = new T.MeshStandardMaterial({
    color: 0xffffff,
    side: T.DoubleSide,
    roughness: 0.74,
    vertexColors: true,
  })
  // Interleave plants before uploading. Reducing the active count thins the
  // entire canopy uniformly and never changes the ten harvestable flowers.
  const layers = []
  function blades(geometry, rows, keep = 0) {
    const ordered = rows.slice(0, keep)
    for (const offset of [0, 2, 1, 3]) {
      for (let i = keep + offset; i < rows.length; i += 4) ordered.push(rows[i])
    }
    const mesh = instances(root, geometry, foliage, ordered)
    layers.push({ mesh, keep, extra: rows.length - keep })
    return mesh
  }
  const trees = blades(leafBlade(3), leaves)
  const tips = instances(root, new T.CylinderGeometry(0.23, 1, 1, 4, 1, true), m.dark, twigs)
  const grass = blades(leafBlade(3), moss, keepGrass)
  const green = blades(leafBlade(5, true), shrubs, keepShrubs)
  instances(root, new T.OctahedronGeometry(1), m.gravel, mulch)
  {
    const rock = new T.IcosahedronGeometry(1, 2)
    const vertices = rock.attributes.position
    for (let i = 0; i < vertices.count; i++) {
      const p = new T.Vector3().fromBufferAttribute(vertices, i)
      const f = 0.89 + 0.087 * Math.sin(5 * p.y + 4 * p.x) * Math.cos(7 * p.z)
      vertices.setXYZ(i, p.x * f, p.y * f, p.z * f)
    }
    rock.computeVertexNormals()
    instances(root, rock, m.gravel, stones)
  }
  let quality
  return function updateGarden(settings, t) {
    if (quality !== settings.quality) {
      quality = settings.quality
      const density = quality === 0 ? 0.34 : quality === 1 ? 0.62 : 1
      for (const { mesh, keep, extra } of layers) mesh.count = keep + Math.floor(extra * density)
    }
    const sway = 0.032 * settings.wind
    trees.position.set(sway * Math.sin(t), sway * 0.31 * Math.cos(t * 1.35), 0)
    tips.position.copy(trees.position)
    green.position.x = sway * 0.235 * Math.sin(t * 1.372)
    grass.position.x = sway * 0.188 * Math.sin(t * 1.513)
    for (let i = 0; i < plants.length; i++)
      plants[i].rotation.z = 0.045 * settings.wind * Math.sin(t * 1.65 + i * 12.65)
  }
}
