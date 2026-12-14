import { pagePoint } from './motion.js'
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mesh, lathe, shadow, disposeObject } from './vessel.js'
import { catalog, kinds } from './model.js'
const mat = (color, roughness = 0.7, metalness = 0) =>
  new T.MeshStandardMaterial({ color, roughness, metalness })
const V = (...p) => new T.Vector3(...p)
export const photos = kinds
  .filter((k) => k !== 'grass')
  .map((kind) => ({
    kind,
    name: catalog[kind],
    photo: globalThis.HANA_FILES?.[kind] || './photos/' + kind + '.webp',
  }))
// Sample only the part of the printed photo where the user started lifting a flower.
export function liftPhoto({ entry, object, uv }) {
  if (entry.cut || !uv) return entry
  const page = object.material.map.image
  const x = uv.x * page.width,
    y = (1 - uv.y) * page.height
  const chip = document.createElement('canvas')
  chip.width = chip.height = 144
  const ctx = chip.getContext('2d')
  ctx.drawImage(page, x - 90, y - 90, 180, 180, 0, 0, 144, 144)
  const mask = ctx.createRadialGradient(72, 72, 27, 72, 72, 72)
  mask.addColorStop(0, '#000')
  mask.addColorStop(1, '#0000')
  ctx.globalCompositeOperation = 'destination-in'
  ctx.fillStyle = mask
  ctx.fillRect(0, 0, 144, 144)
  const result = { ...entry, cut: chip.toDataURL() }
  if (entry.kind === 'poppy') {
    const pixels = ctx.getImageData(56, 56, 32, 32).data
    let red = 0,
      green = 0,
      blue = 0,
      n = 0
    for (let i = 0; i < pixels.length; i += 4) {
      const [r, g, b] = pixels.subarray(i, i + 3)
      if (r > 160 && r > g * 0.96 && r > b * 1.1) {
        red += r
        green += g
        blue += b
        n++
      }
    }
    if (n > 85)
      result.color =
        '#' +
        [red, green, blue]
          .map((c) =>
            Math.round(c / n)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')
  }
  return result
}
function paperTex(entry, index) {
  const c = document.createElement('canvas')
  c.width = 768
  c.height = 1024
  const g = c.getContext('2d')
  const grd = g.createLinearGradient(0, 0, 768, 0)
  ;['#786658', '#e2d5be', '#fff6e7', '#faf2e6', '#fff8ef', '#e7dbc6'].forEach((c, i) =>
    grd.addColorStop(
      index === 0 ? 1 - [0, 0.033, 0.14, 0.56, 0.93, 1][i] : [0, 0.033, 0.14, 0.56, 0.93, 1][i],
      c,
    ),
  )
  g.fillStyle = grd
  g.fillRect(0, 0, 768, 1024)
  let seed = 234
  for (let i = 0; i < 50000; i++) {
    seed = (seed * 16807) % 2147483647
    g.fillStyle = i % 2 ? '#8e7a5912' : '#fffcf329'
    g.fillRect(seed % 768, seed % 1021, 2, 1)
  }
  const t = new T.CanvasTexture(c)
  t.anisotropy = 8
  t.colorSpace = T.SRGBColorSpace
  const im = new Image()
  im.onload = () => {
    const px = index === 0 ? 67 : 93
    g.shadowColor = '#38271d8c'
    g.shadowBlur = 13
    g.shadowOffsetY = 9
    g.fillStyle = '#fffcf8'
    g.fillRect(px, 82, 608, 836)
    g.shadowColor = 'transparent'
    const s = Math.min(im.width / 564, im.height / 705)
    g.drawImage(
      im,
      (im.width - s * 564) / 2,
      (im.height - s * 705) / 2,
      s * 564,
      s * 705,
      px + 22,
      104,
      564,
      705,
    )
    g.fillStyle = '#574c40'
    g.font = '52px "Songti SC",SimSun,serif'
    g.textAlign = 'center'
    g.fillText(entry.name.slice(0, 12), px + 304, 878, 546)
    g.fillStyle = '#9b7648'
    g.font = 'italic 28px Georgia,serif'
    g.fillText(
      entry.id ? 'Hana  /  Collection' : 'Hana   ·   ' + entry.kind[0].toUpperCase() + entry.kind.slice(1),
      px + 304,
      970,
    )
    g.strokeStyle = '#855f338c'
    g.lineWidth = 3
    for (const dx of [40, 567]) {
      g.beginPath()
      g.moveTo(px + dx - 25, 862)
      g.lineTo(px + dx + 25, 862)
      g.stroke()
    }
    const corner = index === 0 ? px : px + 608
    const sign = index === 0 ? 1 : -1
    const curl = g.createLinearGradient(corner, 918, corner + sign * 34, 884)
    curl.addColorStop(0, '#765b39')
    curl.addColorStop(0.55, '#e5dace')
    curl.addColorStop(0.69, '#fffefd')
    curl.addColorStop(1, '#fffefd00')
    g.fillStyle = curl
    g.fillRect(corner, 874, sign * 44, 44)
    t.needsUpdate = true
  }
  im.src = entry.photo
  return t
}
function pageShape(side) {
  const geo = new T.PlaneGeometry(0.228, 0.306, 40, 10)
  turnSheet(geo, side, 0)
  return geo
}
function turnSheet(geo, side, phase) {
  const { position: p, uv } = geo.attributes
  for (let i = 0; i < p.count; i++) {
    const f = side > 0 ? uv.getX(i) : 1 - uv.getX(i)
    const z = (0.5 - uv.getY(i)) * 0.306
    const a = pagePoint(side, f * 0.228, z, phase)
    p.setXYZ(i, a.x, a.y + 0.004 * Math.pow(f, 5) * Math.pow(z / 0.153, 4), z)
  }
  p.needsUpdate = true
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
}
function deck(group) {
  // Terracotta book cloth, thin stacked leaves and a silk marker at the spine.
  const cloth = mat('#795039', 0.94)
  const edge = mat('#ab8152', 0.38, 0.47)
  mesh(group, new RoundedBoxGeometry(0.48, 0.009, 0.324, 3, 0.004), cloth, 0, 0.005)
  const folio = new T.InstancedMesh(new T.BoxGeometry(0.227, 0.0019, 0.308), mat('#fffdf6'), 12)
  for (let i = 0; i < 12; i++) {
    const side = i < 6 ? -1 : 1,
      n = i % 6
    folio.setMatrixAt(
      i,
      new T.Matrix4().makeTranslation(
        side * (0.115 + 0.0007 * Math.sin(i)),
        0.011 + n * 0.0024,
        0.0006 * Math.cos(i),
      ),
    )
    folio.setColorAt(i, new T.Color(n % 2 ? '#e5d6c0' : '#cebea6'))
  }
  folio.receiveShadow = true
  group.add(folio)
  for (const d of [-1, 1]) {
    mesh(group, new T.BoxGeometry(0.221, 0.001, 0.0016), edge, d * 0.122, 0.0096, 0.157).castShadow = false
    mesh(group, new T.BoxGeometry(0.0012, 0.001, 0.307), edge, d * 0.235, 0.0096).castShadow = false
  }
  const ribbon = new T.PlaneGeometry(0.014, 0.09, 5, 16)
  const { position: p, uv } = ribbon.attributes
  for (let i = 0; i < p.count; i++) {
    const f = 1 - uv.getY(i)
    p.setXYZ(
      i,
      p.getX(i) + f * f * 0.027,
      0.015 - 0.012 * Math.pow(Math.max(f - 0.38, 0) / 0.62, 0.84),
      0.12 + f * 0.09 - 0.006 * (1 - 2 * Math.abs(0.5 - uv.getX(i))) * Math.pow(f, 15),
    )
  }
  ribbon.computeVertexNormals()
  mesh(group, ribbon, mat('#874531', 0.43))
  shadow(group, 0.64, 0.45)
}
export function createAlbum(parent) {
  const group = new T.Group()
  parent.add(group)
  deck(group)
  const pages = [0, 1].map((i) => mesh(group, pageShape(i * 2 - 1), mat('#fffdfb')))
  let flip = null
  function show(entries, dir = 0) {
    if (flip) disposeObject(flip)
    flip = null
    if (dir) {
      const p = pages[dir === 1 ? 1 : 0],
        m = p.material.clone()
      m.map = p.material.map.clone()
      m.side = T.DoubleSide
      flip = mesh(group, p.geometry.clone(), m)
      flip.position.y = 0.0012
      flip.userData = { time: 0, dir }
    }
    pages.forEach((p, i) => {
      const entry = entries[i] || entries[0]
      p.userData.entry = entry
      p.material.map?.dispose()
      p.material.map = paperTex(entry, i)
      p.material.needsUpdate = true
    })
  }
  show([photos[0], photos[1]])
  return {
    group,
    pages,
    show,
    update(dt, motion = true) {
      if (!flip) return
      const v = flip.userData
      v.time += motion ? dt / 0.62 : 1
      if (v.time >= 1) {
        disposeObject(flip)
        flip = null
        return
      }
      if (!v.reversed && v.time > 0.51) {
        v.reversed = true
        flip.material.map.dispose()
        const texture = pages[v.dir === 1 ? 0 : 1].material.map
        flip.material.map = texture.clone()
        flip.material.map.repeat.x = -1
        flip.material.map.offset.x = 1
        flip.material.map.needsUpdate = true
      }
      turnSheet(flip.geometry, v.dir, v.time)
    },
  }
}
function tube(points, r, n = 24) {
  return new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => V(...p))), n, r, 10)
}
export function createTools(parent) {
  const sc = new T.Group(),
    can = new T.Group()
  parent.add(sc, can)
  const bronze = mat('#956845', 0.27, 0.83),
    steel = mat('#a0a29d', 0.19, 0.94)
  const ridges = new Uint8Array(128 * 128 * 4)
  for (let j = 0; j < 128; j++)
    for (let i = 0; i < 128; i++) {
      const shade = 221 + Math.round(Math.sin(41 * j + Math.sin(i / 45)) * 15 + Math.sin(j * 5.1) * 10)
      ridges.set([shade, shade, shade, 255], (i + j * 128) * 4)
    }
  const brush = new T.DataTexture(ridges, 128, 128)
  brush.wrapS = brush.wrapT = T.RepeatWrapping
  brush.repeat.set(4, 9)
  brush.generateMipmaps = true
  brush.minFilter = T.LinearMipmapLinearFilter
  brush.needsUpdate = true
  steel.roughnessMap = brush
  steel.envMapIntensity = 1.35
  bronze.envMapIntensity = 1.2
  let blades = []
  for (const d of [-1, 1]) {
    const half = new T.Group()
    sc.add(half)
    blades.push(half)
    const loop = mesh(half, new T.TorusGeometry(0.022, 0.0028, 10, 44), bronze, 0.059, 0.005, 0.017 * d)
    loop.rotation.x = -Math.PI / 2
    loop.scale.x = 1.46
    loop.scale.y = 0.72
    mesh(
      half,
      tube(
        [
          [0, 0.006, 0],
          [0.022, 0.006, 0.008 * d],
          [0.035, 0.006, 0.005 * d],
          [0.062, 0.005, 0.002 * d],
        ],
        0.0037,
      ),
      bronze,
    )
    const shape = new T.Shape()
    shape.moveTo(-0.008, 0.002 * d)
    shape.lineTo(-0.083, -0.004 * d)
    shape.quadraticCurveTo(-0.047, -0.011 * d, -0.004, -0.007 * d)
    shape.lineTo(0.006, 0)
    shape.closePath()
    const b = mesh(
      half,
      new T.ExtrudeGeometry(shape, {
        depth: 0.0018,
        bevelSize: 0.0004,
        bevelThickness: 0.00045,
        bevelSegments: 2,
      }),
      steel,
      0,
      0.005 + d * 0.0014,
      0,
    )
    b.rotation.x = -Math.PI / 2
  }
  mesh(sc, new T.CylinderGeometry(0.005, 0.005, 0.011, 20), bronze, 0, 0.007)
  sc.rotation.y = -0.33
  mesh(sc, new T.CylinderGeometry(0.003, 0.003, 0.0015, 20), steel, 0, 0.013)
  mesh(sc, new T.BoxGeometry(0.005, 0.00025, 0.0007), mat(0x372b21), 0, 0.01385)
  const scShadow = shadow(sc, 0.218, 0.085, 0.01, 0, 0.23)
  const ceramic = new T.MeshPhysicalMaterial({ color: '#b1c3b0', roughness: 0.32, clearcoat: 0.6 })
  mesh(
    can,
    lathe([
      [0, 0],
      [0.063, 0],
      [0.073, 0.012],
      [0.071, 0.11],
      [0.065, 0.13],
      [0.04, 0.138],
      [0.037, 0.144],
      [0.033, 0.144],
      [0.031, 0.136],
      [0, 0.127],
    ]),
    ceramic,
  )
  mesh(
    can,
    tube(
      [
        [-0.053, 0.032, 0],
        [-0.102, 0.073, 0],
        [-0.138, 0.127, 0],
        [-0.195, 0.162, 0],
      ],
      0.009,
    ),
    bronze,
  )
  mesh(
    can,
    tube(
      [
        [0.05, 0.127, 0],
        [0.111, 0.141, 0],
        [0.136, 0.088, 0],
        [0.112, 0.026, 0],
        [0.068, 0.018, 0],
      ],
      0.006,
    ),
    ceramic,
  )
  const rim = mesh(can, new T.TorusGeometry(0.036, 0.002, 10, 64), bronze, 0, 0.144)
  rim.rotation.x = -Math.PI / 2
  const contact = shadow(can, 0.225, 0.225)
  const stream = mesh(
    can,
    new T.CylinderGeometry(0.003, 0.004, 0.26, 10),
    new T.MeshPhysicalMaterial({ color: '#cfeef4', transparent: true, opacity: 0.6, clearcoat: 1 }),
  )
  stream.visible = false
  let pouring = 0,
    snip = 0
  return {
    sc,
    can,
    contact: scShadow,
    grip: 0,
    pour() {
      pouring = 1.9
    },
    clip() {
      snip = 0.275
    },
    update(dt, origin, small, target, level, motion = true) {
      dt = Math.max(0, dt)
      snip = motion ? Math.max(0, snip - dt) : 0
      blades.forEach((b, i) => {
        b.rotation.y =
          (i === 0 ? -1 : 1) *
          (this.grip > 0
            ? 0.04 + this.grip * 0.245 * (1 - Math.max(0, 1 - Math.abs(0.203 - snip) / 0.114))
            : 0.046 + 0.22 * Math.sin((snip * Math.PI) / 0.275))
      })
      pouring = motion ? Math.max(0, pouring - dt) : 0
      const progress = Math.min(1, (1.9 - pouring) * 2, pouring * 2)
      const a = progress * progress * (3 - 2 * progress)
      contact.visible = a < 0.02
      const angle = 0.84
      const c = Math.cos(angle),
        s = Math.sin(angle)
      const drop = 0.192
      const raised = V(target.x + 0.195 * c + 0.162 * s, level + drop + 0.195 * s - 0.162 * c, target.z)
      can.position.copy(origin).lerp(raised, a)
      can.rotation.z = a * 0.84
      can.scale.setScalar(small ? 0.68 + 0.32 * a : 1)
      stream.visible = a === 1
      stream.scale.y = drop / 0.26
      stream.position.set(-0.195 - (drop * s) / 2, 0.162 - (drop * c) / 2, 0)
      stream.rotation.z = -angle
    },
  }
}
