import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export function group(parent, name, x = 0, y = 0, z = 0) {
  const root = new T.Group()
  root.name = name
  root.position.set(x, y, z)
  parent.add(root)
  return root
}

export function surface(parent, geo, mat, x = 0, y = 0, z = 0, cast = false) {
  const mesh = new T.Mesh(geo, mat)
  mesh.position.set(x, y, z)
  mesh.castShadow = cast
  mesh.receiveShadow = !mat.transparent
  parent.add(mesh)
  return mesh
}

export function box(parent, mat, w, h, d, x, y, z, r = 0, cast = false) {
  const geo = r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d)
  return surface(parent, geo, mat, x, y, z, cast)
}

export function turn(parent, mat, profile, x, y, z, segments = 36, cast = false) {
  const pts = profile.map(([r, y]) => new T.Vector2(r, y))
  return surface(parent, new T.LatheGeometry(pts, segments), mat, x, y, z, cast)
}

export function rod(parent, mat, points, r, closed = false) {
  const curve = new T.CatmullRomCurve3(
    points.map((p) => new T.Vector3(...p)),
    closed,
  )
  return surface(parent, new T.TubeGeometry(curve, Math.max(8, points.length * 4), r, 8, closed), mat)
}

export function contact(parent, m, x, y, z, w, d) {
  const shadow = surface(parent, new T.PlaneGeometry(w, d), m.contact, x, y + 0.001, z)
  shadow.rotation.x = -Math.PI / 2
}

// Logical hit regions fill the gaps between narrow stems, shelves or
// window rails without adding invisible meshes to the draw list.
function addSensor(parent, intersect) {
  const local = new T.Ray(),
    inverse = new T.Matrix4(),
    point = new T.Vector3()
  const sensor = new T.Object3D()
  sensor.name = 'interaction volume'
  sensor.raycast = function (raycaster, hits) {
    local.copy(raycaster.ray).applyMatrix4(inverse.copy(this.matrixWorld).invert())
    if (!intersect(local, point)) return
    point.applyMatrix4(this.matrixWorld)
    const distance = point.distanceTo(raycaster.ray.origin)
    if (distance >= raycaster.near && distance <= raycaster.far)
      hits.push({ object: this, distance, point: point.clone() })
  }
  parent.add(sensor)
}

export function pickBox(parent, width, depth, y0, y1) {
  const area = new T.Box3(new T.Vector3(-width / 2, y0, -depth / 2), new T.Vector3(width / 2, y1, depth / 2))
  addSensor(parent, (ray, point) => ray.intersectBox(area, point))
}

export function pickVolume(parent, radius, y0, y1) {
  addSensor(parent, (local, point) => {
    const o = local.origin,
      d = local.direction
    const a = d.x * d.x + d.z * d.z,
      b = o.x * d.x + o.z * d.z,
      c = o.x * o.x + o.z * o.z - radius * radius
    const disc = b * b - a * c
    if (disc < 0) return
    const t0 = Math.abs(d.y) > 1e-8 ? (y0 - o.y) / d.y : -Infinity
    const t1 = Math.abs(d.y) > 1e-8 ? (y1 - o.y) / d.y : Infinity
    if (!Number.isFinite(t0) && (o.y < y0 || o.y > y1)) return
    if (a < 1e-8 && c > 0) return
    const root = Math.sqrt(disc)
    const from = Math.max(0, Math.min(t0, t1), a < 1e-8 ? -Infinity : (-b - root) / a)
    const to = Math.min(Math.max(t0, t1), a < 1e-8 ? Infinity : (-b + root) / a)
    if (from > to) return
    return local.at(from, point)
  })
}

export function pane(parent, mat, w, h, x, y, z, ry = 0, rx = 0) {
  const glass = surface(parent, new T.PlaneGeometry(w, h), mat, x, y, z)
  glass.rotation.set(rx, ry, 0)
  return glass
}

// Merge only static direct children, preserving raycast targets as separate
// groups. Every shape owns its geometry. Materials are shared with the rig.
export function batch(root) {
  const entries = new Map()
  for (const obj of root.children) {
    if (!obj.isMesh || obj.isInstancedMesh) continue
    const key = obj.material.uuid + obj.castShadow
    if (!entries.has(key)) entries.set(key, [])
    entries.get(key).push(obj)
  }
  for (const list of entries.values()) {
    if (list.length < 2) continue
    const geos = list.map((obj) => {
      obj.updateMatrix()
      const geo = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry
      geo.clearGroups()
      geo.applyMatrix4(obj.matrix)
      if (geo !== obj.geometry) obj.geometry.dispose()
      obj.removeFromParent()
      return geo
    })
    const geo = mergeGeometries(geos, false)
    surface(root, geo, list[0].material, 0, 0, 0, list[0].castShadow)
    for (const g of geos) g.dispose()
  }
  return root
}

// Build repeated objects as a single draw call with per-instance color.
export function instances(parent, geo, mat, rows) {
  const mesh = new T.InstancedMesh(geo, mat, rows.length),
    dummy = new T.Object3D()
  rows.forEach(([x, y, z, sx, sy, sz, rx, ry, rz, color], i) => {
    dummy.position.set(x, y, z)
    dummy.scale.set(sx, sy, sz)
    dummy.rotation.set(rx, ry, rz, 'YXZ')
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    if (color !== undefined) mesh.setColorAt(i, new T.Color(color))
  })
  mesh.computeBoundingSphere()
  parent.add(mesh)
  return mesh
}
