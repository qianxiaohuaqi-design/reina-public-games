import * as T from 'three'
import { createShears, cuttingTarget } from './shears.js'
import { createCuttings } from './cuttings.js'
import { updateBotany } from './flowers.js'
import { guideFlower, placeFlower, advancePlacement, bendStem } from './placing.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { createStage } from './stage.js'
import { roomStops } from './architecture/walk.js'
import { createAlbum, createTools } from './album.js'
import { makeVessel } from './vessel.js'
import { makeFlower, disposeFlower } from './flowers.js'
import { addStem, clamp, rootPoint, settle } from './model.js'
const vec = (...v) => new T.Vector3(...v)
const tilt = () => new T.Euler(0, 0, 0, 'YXZ')
export const places = {
  table: '工作台',
  garden: '花园',
  rack: '花材架',
  vases: '花器架',
  sink: '水池',
  window: '窗边',
  display: '展台',
}
// Project the high, far corner of each stem at the neutral desk angle.
// Keep 11% above the petals and leave the user's own pan and zoom untouched.
export function framedHeight(base, rise, back, pitch) {
  const s = Math.sin(pitch),
    c = Math.cos(pitch)
  const distance = rise * s - back * c
  const vertical = rise * c + back * s
  return Math.max(base, 2 * (Math.tan((17 * Math.PI) / 180) * distance + vertical / 0.78))
}
export function createScene(canvas, settings) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  })
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const pmrem = new T.PMREMGenerator(renderer),
    roomEnv = new RoomEnvironment()
  const env = pmrem.fromScene(roomEnv, 0.025).texture
  pmrem.dispose()
  roomEnv.dispose()
  const world = new T.Scene(),
    stage = new T.Scene()
  world.environment = stage.environment = env
  world.environmentIntensity = 0.4
  const stageLight = createStage(stage)
  const workspace = new T.Group(),
    arrangement = new T.Group()
  workspace.add(arrangement)
  stage.add(workspace)
  const album = createAlbum(workspace),
    tools = createTools(workspace)
  const camera = new T.PerspectiveCamera(35, 1, 0.02, 70)
  camera.rotation.order = 'YXZ'
  const shears = createShears(tools, camera, canvas, settings),
    cuttings = createCuttings(workspace, settings)
  const home = vec(),
    canPos = vec(),
    ray = new T.Raycaster(),
    items = new Map()
  const keys = new Set(),
    walk = vec(),
    aim = tilt(),
    orbit = { yaw: 0, pitch: 0.57, zoom: 1, panX: 0, panY: 0, auto: 0 }
  const photo = { exposure: 1, focus: 0.3, aperture: 0, bg: 'room', fov: 37 }
  let room,
    roomPromise,
    displayed,
    visibleScene = stage,
    vessel,
    vesselKey,
    small = false,
    impulse = 0,
    paused = false,
    acc = 0,
    time = 0
  let top = 0.45,
    reach = 0.31
  let width = 1,
    height = 1,
    frameCount = 0,
    toolVisible = true,
    ghost = null
  let locked = false,
    framing = null
  function easeFrame(placing = false) {
    if (!settings.motion || settings.view === 'room' || !frameCount) return
    framing = { start: time, placing, eye: camera.position.clone(), rotation: camera.quaternion.clone() }
  }
  function holdFrame(value) {
    locked = value
    if (value) framing = null
    else easeFrame()
  }
  function place(stop = 'table') {
    const { pos, look } = roomStops[stop]
    walk.fromArray(pos)
    aim.setFromQuaternion(
      new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(walk, vec(...look), vec(0, 1, 0))),
      'YXZ',
    )
    return stop
  }
  place()
  async function loadRoom() {
    if (!roomPromise)
      roomPromise = import('./room.js')
        .then((m) => (room = m.createRoom(world)))
        .catch((e) => {
          roomPromise = null
          throw e
        })
    return roomPromise
  }
  function showStand(w) {
    if (displayed) {
      displayed.plants.forEach(disposeFlower)
      displayed.pot.dispose()
      displayed.parent.removeFromParent()
      displayed = null
    }
    if (!w || !room) return
    const parent = new T.Group(),
      pot = makeVessel(w)
    parent.add(pot.g)
    parent.position.copy(room.displaySpot)
    parent.rotation.y = Math.PI
    world.add(parent)
    const plants = w.stems.map((s) => {
      const g = makeFlower({ ...s, lite: true })
      g.position.fromArray(rootPoint(w, s.id))
      parent.add(g)
      return g
    })
    displayed = { parent, plants, pot }
  }
  function fit(w) {
    if (locked) return
    const aspect = width / height
    small = aspect < 0.93
    const map = settings.view === 'room',
      editing = settings.view === 'edit'
    const forRoom = map || (settings.view === 'photo' && photo.bg === 'room')
    visibleScene = forRoom && room ? world : stage
    if (workspace.parent !== visibleScene) visibleScene.add(workspace)
    const isEdit = editing
    album.group.visible = tools.sc.visible = tools.can.visible = (editing && toolVisible) || map
    const adjust = Math.min(1.08, aspect / 1.35)
    if (small && editing) {
      arrangement.position.set(0, 0, -0.085)
      album.group.position.set(-0.045, 0, 0.273)
      album.group.scale.setScalar(0.75)
      album.group.rotation.y = 0.045
      home.set(0.205, 0, 0.287)
      tools.sc.scale.setScalar(0.64)
      canPos.set(0.228, 0, 0.122)
    } else {
      arrangement.position.set(isEdit ? 0.134 * adjust : 0, 0, 0)
      album.group.position.set(isEdit ? -0.331 * adjust : -0.59, 0, 0.099)
      album.group.scale.setScalar(isEdit ? Math.min(0.89, adjust * 0.91) : 1)
      album.group.rotation.y = 0.16
      home.set(isEdit ? 0.423 * adjust : 0.57, 0, 0.203)
      tools.sc.scale.setScalar(0.94)
      canPos.set(isEdit ? 0.538 * adjust : 0.748, 0, -0.255)
    }
    if (map) {
      camera.position.copy(walk)
      camera.rotation.copy(aim)
      camera.fov = small ? 72 : 48
    } else {
      const shooting = settings.view === 'photo',
        white = settings.view === 'white'
      const tall = w?.vessel === 'glass' || w?.vessel === 'celadon'
      const extra = Math.max(0, top - (tall ? 0.69 : 0.535))
      const focus = vec(
        isEdit ? 0 : arrangement.position.x,
        isEdit ? (tall ? 0.255 : 0.187) + (small ? -0.11 : 0) + extra * 0.46 : Math.max(0.16, top * 0.45),
        small && editing ? 0.062 : 0,
      )
      focus.x += orbit.panX
      focus.y += orbit.panY
      camera.fov = shooting ? photo.fov : 34
      let h = editing
        ? (small ? Math.max(0.93, 0.81 / aspect, (reach * 2.15) / aspect) : Math.max(0.85, 1.29 / aspect)) +
          extra * 0.91
        : Math.max(0.835, 1.32 * top + 0.14, (reach * 2.23 + 0.04) / aspect)
      if (editing) {
        for (const { g, root } of items.values()) {
          const box = g.children[0].geometry.boundingBox
          if (!box) continue
          h = framedHeight(
            h,
            box.max.y + root.y - focus.y + orbit.panY,
            focus.z - arrangement.position.z - root.z - box.min.z,
            small ? 0.77 : 0.59,
          )
        }
      }
      let d = (h / (2 * Math.tan((34 * Math.PI) / 360))) * orbit.zoom
      const pitch = clamp(orbit.pitch + (small && editing ? 0.18 : 0), 0.065, 1.46)
      if (forRoom) {
        // A dolly zoom keeps the requested composition within the glass walls.
        const safe = Math.min(d, (2.58 - focus.y) / Math.sin(pitch), 2.8 / Math.cos(pitch))
        camera.fov = (2 * Math.atan((Math.tan((camera.fov * Math.PI) / 360) * d) / safe) * 180) / Math.PI
        d = safe
      }
      camera.position.copy(focus).add(vec(0, d * Math.sin(pitch), d * Math.cos(pitch)))
      camera.lookAt(focus)
    }
    if (framing) {
      const elapsed = time - framing.start
      const remain = !settings.motion
        ? 0
        : framing.placing
          ? Math.cbrt(1 - T.MathUtils.smoothstep(elapsed, 0.054, 0.43))
          : Math.max(0, 1 - elapsed / 0.265)
      if (!remain) framing = null
      else {
        camera.position.lerp(framing.eye, remain ** 3)
        camera.quaternion.slerp(framing.rotation, remain ** 3)
      }
    }
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  let work
  function reset() {
    if (vessel) for (const o of items.values()) if (o.flight || o.recovery) finishMotion(o)
    locked = false
    framing = null
    Object.assign(orbit, {
      yaw: 0,
      pitch: settings.view === 'edit' ? 0.59 : 0.235,
      zoom: 1,
      panX: 0,
      panY: 0,
      auto: 0,
    })
    fit(work)
  }
  function resize() {
    locked = false
    framing = null
    width = canvas.clientWidth || innerWidth
    height = canvas.clientHeight || innerHeight
    const ratio = [0.72, 1, 1.25, 1.65, 2][settings.quality]
    renderer.setPixelRatio(Math.min(ratio, width < 700 ? 1.6 : 2, Math.sqrt(5000000 / (width * height))))
    renderer.setSize(width, height, false)
    fit(work)
  }
  let requestedWater = null,
    syncWater = false,
    pourDelay = 0,
    launching = null,
    playSeat = () => {}
  function settleBranch(o, force = 1) {
    if (!settings.motion) return
    const { f } = o
    const woody = f.kind === 'bougainvillea'
    const weight = { peony: 1.24, hydrangea: 1.4, eucalyptus: 0.7, grass: 0.54 }[f.kind] || 1
    const length = clamp(Math.hypot(f.x, f.y, f.z), 0.18, 0.67)
    const amplitude = force * length * (woody ? 0.016 : 0.032) * weight
    const side = f.x < 0 ? -1 : 1
    o.recovery = {
      age: 0,
      dx: side * amplitude,
      dz: amplitude * (0.65 + 0.24 * Math.sin(f.seed)),
      rate: ((woody ? 23 : 17) * Math.sqrt(0.37 / length)) / Math.sqrt(weight),
      apply: o.recovery?.apply || bendStem(o.g.children[0].geometry, f),
    }
    // Only near neighbours exchange a gentle impulse on contact.
    const tip = o.root.clone().add(o.f)
    for (const n of items.values()) {
      if (n === o || n.flight) continue
      const other = n.root.clone().add(n.f)
      const r = other.distanceTo(tip)
      if (r < 0.17) n.vel += Math.sign(tip.x - other.x) * (0.17 - r) * 1.34
    }
  }
  function pulse(o, point, amount) {
    const m = vessel.water.m
    if (!settings.motion || !m.visible || Math.hypot(point.x / m.scale.x, point.z / m.scale.y) > 1) return
    vessel.water.disturb(point.x, point.z, amount)
    playSeat('dip')
    o.contact = { x: point.x, z: point.z, at: o.flight?.age ?? 0 }
  }
  function finishMotion(o) {
    o.flight = null
    o.recovery?.apply(0, 0)
    o.recovery = null
    o.g.position.copy(o.root)
    o.g.scale.setScalar(1)
    o.g.rotation.set(o.tilt * 0.35, 0, o.tilt)
    vessel.setInsertion(o.id, 1)
  }
  function moveStem(o, dt) {
    if (o.flight) {
      const run = o.flight
      run.age += dt
      const surface = vessel.water.m
      const frame = advancePlacement(
        run,
        run.age,
        surface.visible ? surface.position.y * work.size : null,
        settings.motion,
      )
      o.g.position.copy(frame.position)
      o.g.scale.setScalar(frame.scale)
      o.g.quaternion.copy(frame.rotation)
      vessel.setInsertion(o.id, frame.progress, o.g.position)
      if (frame.wet) pulse(o, frame.wet, run.tall ? 0.68 : o.f.kind === 'grass' ? 0.6 : 1.02)
      if (frame.seat) {
        o.flight = null
        playSeat('seat')
        settleBranch(o)
      }
      if (!frame.done) return
    }
    o.g.position.copy(o.root)
    if (o.recovery) {
      const flex = o.recovery
      flex.age += dt
      if (!settings.motion || flex.age >= 0.82) {
        flex.apply(0, 0)
        o.recovery = null
      } else {
        const wave = Math.sin(flex.age * flex.rate) * Math.exp(-5.45 * flex.age)
        flex.apply(flex.dx * wave, flex.dz * wave)
      }
    }
    o.g.rotation.set(o.tilt * 0.35, 0, o.tilt)
  }
  function launch(point) {
    launching = null
    if (!point) return
    if (point.isVector3) {
      launching = arrangement.worldToLocal(point.clone())
      launching.yaw = orbit.yaw
    } else launching = point
  }
  function transition() {
    if (!settings.motion || !frameCount || !canvas.animate || paused) return
    const film = document.createElement('canvas')
    film.width = canvas.width
    film.height = canvas.height
    film.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:0'
    film.getContext('2d').drawImage(canvas, 0, 0)
    canvas.after(film)
    const fade = film.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, easing: 'ease-in-out' })
    fade.oncancel = fade.onfinish = () => film.remove()
  }
  function plantKey(f) {
    return JSON.stringify([
      f.kind,
      f.seed,
      f.x,
      f.y,
      f.z,
      f.scale,
      f.bend,
      f.turn,
      f.open,
      f.color,
      f.leaves,
      f.pruned,
      f.fragment,
      settings.quality <= 1,
    ])
  }
  function sync(w, animateId) {
    work = w
    const body = [w.vessel, w.size, w.glaze].join('|') + '|'
    const narrow = ['glass', 'celadon'].includes(w.vessel)
    const key = body + (narrow ? w.stems.map((f) => f.id + '-' + f.kind).join(',') : '')
    const changedPot = !vesselKey?.startsWith(body)
    if (key !== vesselKey) {
      const level = changedPot ? w.water : vessel.water.level
      vessel?.dispose()
      vessel = makeVessel({ ...w, water: level })
      if (!changedPot && !pourDelay && level !== w.water) vessel.fill(w.water, settings.motion)
      vesselKey = key
      arrangement.add(vessel.g)
    }
    if (changedPot || !settings.motion || requestedWater !== w.water || syncWater) {
      if (!settings.motion || !syncWater || changedPot) pourDelay = 0
      if (!pourDelay) vessel.fill(w.water, Boolean(syncWater && settings.motion))
      requestedWater = w.water
    }
    syncWater = false
    cuttings.sync(w)
    for (const [id, o] of items)
      if (!w.stems.some((f) => f.id === id)) {
        disposeFlower(o.g)
        o.g.removeFromParent()
        items.delete(id)
      }
    for (const f of w.stems) {
      const key = plantKey(f)
      let o = items.get(f.id)
      if (o?.key !== key) {
        const fromHand = animateId === f.id && ghost && ghost.key === key
        const g = fromHand ? ghost.group : makeFlower({ ...f, lite: settings.quality <= 1 })
        if (fromHand) ghost = null
        if (o?.flight) vessel.setInsertion(o.id, 1)
        if (o) {
          o.g.removeFromParent()
          disposeFlower(o.g)
        }
        o = {
          key,
          id: f.id,
          g,
          root: vec(),
          flight: null,
          recovery: null,
          tilt: o?.tilt || 0,
          vel: o?.vel || 0,
        }
        items.set(f.id, o)
        arrangement.add(g)
      }
      o.f = f
      o.root.fromArray(rootPoint(w, f.id))
      if (changedPot || !settings.motion) finishMotion(o)
      if (!o.flight) o.g.position.copy(o.root)
      o.g.userData.stem = f.id
    }
    top = 0.24
    reach = 0.235 * w.size
    for (const { g, root } of items.values()) {
      const geo = g.children[0].geometry
      if (!geo.boundingBox) geo.computeBoundingBox()
      const { min, max } = geo.boundingBox
      top = Math.max(top, max.y + root.y)
      reach = Math.max(
        reach,
        Math.hypot(
          Math.max(Math.abs(min.x + root.x), Math.abs(max.x + root.x)),
          Math.max(Math.abs(min.z + root.z), Math.abs(max.z + root.z)),
        ),
      )
    }
    if (animateId) {
      easeFrame(true)
      const ids = Array.isArray(animateId) ? animateId : [animateId]
      for (const [i, id] of ids.entries()) {
        const o = items.get(id)
        if (!o) continue
        if (o.recovery) finishMotion(o)
        o.tilt = o.vel = 0
        o.flight = placeFlower(o.f, o.root, work.vessel, work.size, launching)
        o.flight.age = -Math.min(0.46, i * 0.075)
        moveStem(o, 0)
      }
    }
    launching = null
    fit(w)
    workspace.updateMatrixWorld(true)
  }
  function fixed(dt) {
    const dir = vec(0, 0, 0)
    if (settings.view === 'room') {
      dir.set(
        Number(keys.has('KeyD') || keys.has('ArrowRight')) -
          Number(keys.has('KeyA') || keys.has('ArrowLeft')),
        0,
        Number(keys.has('KeyS') || keys.has('ArrowDown')) - Number(keys.has('KeyW') || keys.has('ArrowUp')),
      )
      if (dir.lengthSq()) {
        walk.addScaledVector(
          dir.normalize().applyAxisAngle(vec(0, 1, 0), aim.y),
          dt * (keys.has('ShiftLeft') ? 2.15 : 1.25),
        )
        room?.collide(walk)
      }
    }
    orbit.yaw += orbit.auto * dt
    for (const o of items.values()) {
      const f = o.f
      if (o.flight) continue
      const force = settings.motion
        ? Math.sin(time * 1.82 + f.seed) * (0.23 + settings.wind * (settings.windowOpen ? 2.6 : 0.89)) +
          0.12 * Math.sin(time * 3.3 + f.x * 10)
        : 0
      if (!settings.motion) {
        o.vel = o.tilt = 0
        continue
      }
      o.vel += (force - impulse * f.y - o.vel * 8 - o.tilt * (95 - f.y * 45)) * dt
      o.tilt += o.vel * dt
    }
    impulse *= 0.82
  }
  function step(delta) {
    if (!work) return
    const dt = paused ? 0 : clamp(delta, 0, 0.08)
    time += dt
    acc += dt
    while (acc >= 1 / 60) {
      fixed(1 / 60)
      acc -= 1 / 60
    }
    if (ghost?.pending && time - ghost.stamp > 0.065) showGhost(...ghost.pending, true)
    fit(work)
    const white = settings.view === 'white' || (settings.view === 'photo' && photo.bg !== 'room')
    if (visibleScene === stage) stageLight(settings, time, white)
    else room.update(dt, time, settings)
    renderer.toneMappingExposure = settings.view === 'photo' ? photo.exposure : 1
    if (pourDelay > 0) {
      pourDelay = Math.max(0, pourDelay - dt)
      if (!pourDelay) vessel.fill(work.water, settings.motion)
    }
    album.update(dt, settings.motion)
    tools.update(
      dt,
      canPos,
      small && settings.view === 'edit',
      arrangement.position,
      vessel.water.m.position.y * work.size,
      settings.motion,
    )
    shears.step(dt, home, small)
    cuttings.update(dt, small, arrangement.position)
    updateBotany(time, settings.motion ? settings.wind * (settings.windowOpen ? 1 : 0.38) : 0)
    arrangement.rotation.y = orbit.yaw
    vessel.water.update(dt, time, settings.motion)
    for (const o of items.values()) moveStem(o, dt)
    renderer.render(visibleScene, camera)
    frameCount++
  }
  function setRay(x, y) {
    const b = canvas.getBoundingClientRect()
    ray.setFromCamera({ x: ((x - b.left) / b.width) * 2 - 1, y: 1 - ((y - b.top) / b.height) * 2 }, camera)
    return ray.ray
  }
  function project(p) {
    const b = canvas.getBoundingClientRect(),
      ndc = p.clone().project(camera)
    return {
      x: ((ndc.x + 1) * b.width) / 2 + b.left,
      y: ((1 - ndc.y) * b.height) / 2 + b.top,
      hidden: ndc.z > 1 || ndc.z < -1,
    }
  }
  function pick(x, y) {
    setRay(x, y)
    let targets = []
    if (settings.view === 'room') targets = room?.targets.filter((t) => t.object?.visible) || []
    else if (settings.view !== 'photo') {
      if (album.group.visible)
        targets.push(
          ...album.pages.map((object) => ({
            action: 'page',
            object,
            entry: object.userData.entry,
            label: '摘取' + object.userData.entry.name,
          })),
          ...(!shears.held ? [{ action: 'scissors', object: tools.sc, label: '拿起剪刀 · 可拖动' }] : []),
          ...cuttings.targets(),
          { action: 'pour', object: tools.can, label: '加水' },
        )
      for (const o of items.values()) targets.push({ object: o.g, action: 'stem', id: o.id })
      targets.push({ object: vessel.water.m, action: 'water' }, { object: vessel.shell, action: 'pot' })
    }
    let best = null,
      dist = Infinity
    for (const t of targets) {
      if (!t.object?.visible) continue
      const hit = ray.intersectObject(t.object, true)[0]
      if (hit && hit.distance < dist) {
        dist = hit.distance
        best = { ...t, point: hit.point, uv: hit.uv, distance: dist }
      }
    }
    if ((!best || best.action === 'pot') && settings.view === 'edit') {
      let closest = small ? 22 : 15
      for (const t of cuttings.targets()) {
        const point = t.object.getWorldPosition(vec()),
          p = project(point)
        const distance = Math.hypot(p.x - x, p.y - y)
        if (distance < closest) {
          best = { ...t, point }
          closest = distance
        }
      }
    }
    if ((!best || best.action === 'pot') && settings.view === 'edit' && !shears.held) {
      const center = project(home)
      const dx = x - center.x,
        dy = y - center.y
      if ((dx / (small ? 42 : 74)) ** 2 + ((dy - dx * 0.18) / (small ? 22 : 23)) ** 2 < 1)
        return { action: 'scissors', object: tools.sc, label: '拿起剪刀 · 可拖动' }
    }
    if (!best && settings.view !== 'room' && settings.view !== 'photo') {
      for (const o of items.values()) {
        const p = stemPos(o.id),
          d = Math.hypot(p.x - x, p.y - y)
        if (d < 28 && d < dist) {
          dist = d
          best = { action: 'stem', id: o.id, object: o.g }
        }
      }
    }
    return best
  }
  function stemPos(id) {
    const o = items.get(id)
    if (!o) return { hidden: true }
    const tip = o.g.localToWorld(vec(o.f.x, o.f.y, o.f.z))
    return { ...project(tip), depth: tip.z - arrangement.getWorldPosition(vec()).z }
  }
  function position(x, y, id, depth = 0) {
    const r = setRay(x, y),
      center = arrangement.getWorldPosition(vec())
    const base = vec(...rootPoint(work, id))
    const dest = r.intersectPlane(new T.Plane(vec(0, 0, 1), -(center.z + depth)), vec())
    if (!dest) return null
    const p = arrangement.worldToLocal(dest).sub(base)
    return { x: clamp(p.x, -0.5, 0.5), y: clamp(p.y, 0.12, 0.72), z: clamp(p.z, -0.32, 0.32) }
  }
  function showGhost(entry, x, y, amount = 1, force = false) {
    // Simulate placement on a temporary list. Only the new stem changes,
    // so the same plan and mesh can be passed straight to the work on release.
    const draft = { ...work, stems: work.stems.slice() }
    const pos = position(x, y, draft.nextId) || {}
    let f = addStem(draft, entry.kind, { ...entry, ...pos })
    if (!f) return
    settle(draft, f.id)
    const key = plantKey(f)
    // Keep pointer tracking at display speed. Geometry can be shared across
    // short movements. Flush the exact seed/shape when the pointer rests.
    if (
      ghost &&
      ghost.key !== key &&
      !force &&
      time - ghost.stamp < 0.065 &&
      Math.hypot(f.x - ghost.f.x, f.y - ghost.f.y, f.z - ghost.f.z) < 0.056
    ) {
      ghost.pending = [entry, x, y, amount]
      f = ghost.f
    } else if (ghost?.key !== key) {
      const group = makeFlower({ ...f, lite: settings.quality <= 1 })
      clearGhost()
      ghost = { key, group, f, stamp: time }
      arrangement.add(group)
    } else ghost.pending = null
    const inverse = arrangement.matrixWorld.clone().invert()
    const rayLocal = setRay(x, y).clone().applyMatrix4(inverse)
    const pose = guideFlower(rayLocal, f, vec(...rootPoint(work, f.id)), work.vessel, work.size)
    if (amount < 1) {
      const t = T.MathUtils.smoothstep(amount, 0, 1)
      const span = vec().copy(f).applyQuaternion(pose.rotation)
      const end = pose.position.clone().add(span)
      const distance =
        rayLocal.direction.y < -0.1
          ? (0.056 - rayLocal.origin.y) / rayLocal.direction.y
          : rayLocal.origin.distanceTo(end)
      const from = rayLocal.at(Math.max(0.1, distance), vec())
      pose.scale = 0.12 + 0.88 * t
      // Keep the flower on the same pointer ray while easing out of the page.
      const laid = span.clone()
      laid.y = Math.min(0.006, laid.y)
      if (laid.lengthSq() > 0.000001) {
        const adjust = new T.Quaternion().setFromUnitVectors(span.clone().normalize(), laid.normalize())
        adjust.slerp(new T.Quaternion(), t)
        pose.rotation.premultiply(adjust)
      }
      pose.position
        .copy(from.lerp(end, t))
        .sub(vec().copy(f).applyQuaternion(pose.rotation).multiplyScalar(pose.scale))
    }
    ghost.group.scale.setScalar(pose.scale)
    ghost.pose = pose
    ghost.group.position.copy(pose.position)
    ghost.group.quaternion.copy(pose.rotation)
    ghost.group.updateMatrixWorld(true)
  }
  function clearGhost() {
    if (!ghost) return
    ghost.group.removeFromParent()
    disposeFlower(ghost.group)
    ghost = null
  }
  function rotate(dx, dy, pan = false) {
    framing = null
    if (settings.view === 'room') {
      aim.y -= dx * 0.004
      aim.x = clamp(aim.x - dy * 0.004, -1.44, 1.42)
      return
    }
    if (pan) {
      orbit.panX = clamp(orbit.panX - dx / height, -0.66, 0.66)
      orbit.panY = clamp(orbit.panY + dy / height, -0.43, 0.43)
      return
    }
    orbit.yaw += dx * 0.009
    orbit.pitch = clamp(orbit.pitch + dy * 0.004, 0.07, 1.34)
    impulse = clamp(dx * 0.55, -7, 7)
  }
  function zoom(delta) {
    orbit.zoom = clamp(orbit.zoom * Math.exp(delta * 0.0011), 0.55, 1.75)
  }
  function autofocus(x, y) {
    setRay(x, y)
    const hit = ray.intersectObject(arrangement, true).find((h) => h.object.visible)
    if (!hit) return false
    photo.anchor = arrangement.worldToLocal(hit.point.clone())
    photo.focus = clamp(photo.anchor.y, 0, 1.15)
    return true
  }
  function touchWater(hit) {
    const p = vessel.g.worldToLocal(hit.point.clone())
    vessel.water.disturb(p.x, p.z)
  }
  function snapshot(max = 480, showTools = false) {
    // Do not bake an in-flight stem into a permanent saved cover.
    for (const o of items.values()) if (o.flight || o.recovery) finishMotion(o)
    framing = null
    fit(work)
    const vis = [tools.sc.visible, tools.can.visible, album.group.visible, cuttings.group.visible]
    cuttings.group.visible = false
    if (!showTools) album.group.visible = tools.sc.visible = tools.can.visible = false
    renderer.render(visibleScene, camera)
    const el = document.createElement('canvas')
    el.width = max
    el.height = Math.round((max * height) / width)
    el.getContext('2d').drawImage(canvas, 0, 0, el.width, el.height)
    ;[tools.sc.visible, tools.can.visible, album.group.visible, cuttings.group.visible] = vis
    return el.toDataURL('image/jpeg', 0.85)
  }
  function metrics() {
    const { render, memory } = renderer.info
    return {
      calls: render.calls,
      triangles: render.triangles,
      ...memory,
      dpr: renderer.getPixelRatio(),
      frameCount,
    }
  }
  resize()
  return {
    shears,
    cuttings,
    launch,
    transition,
    holdFrame,
    inspect() {
      const projectChild = (object, point) => project(object.localToWorld(point.clone()))
      return {
        home: project(home),
        waterHeight: vessel.water.m.visible ? vessel.water.m.position.y : null,
        yaw: orbit.yaw,
        can: project(canPos),
        landing: [...items.values()].some((o) => o.flight),
        heldFlower: ghost
          ? {
              tip: projectChild(ghost.group, vec().copy(ghost.f)),
              root: projectChild(ghost.group, vec()),
              mesh: ghost.group.id,
            }
          : null,
        scraps: cuttings.targets().map((t) => ({ ...projectChild(t.object, vec()), reusable: t.reusable })),
        stems: [...items.values()].map(({ g, f, flight, contact }) => ({
          mesh: g.id,
          flight: flight?.age,
          contact,
          id: f.id,
          y: f.y,
          tip: stemPos(f.id),
          fragment: f.fragment,
          pruned: f.pruned,
          path: g.userData.path.map((p) => projectChild(g, p)),
          parts: g.userData.parts
            .filter((p) => p.type !== 'petal')
            .map((p) => ({ id: p.id, type: p.type, ...projectChild(g, vec(...p.point)) })),
        })),
      }
    },
    onSeat(fn) {
      playSeat = fn
    },
    stemCutPoint(id, ratio) {
      const o = items.get(id)
      const p = o?.g.userData.path
      if (p) return o.g.localToWorld(p[Math.round((p.length - 1) * ratio)].clone())
    },
    aimCut(x, y, touch, fine) {
      setRay(x, y)
      return cuttingTarget(items, ray, project, x, y, touch, fine)
    },
    nextPour(wait = false) {
      syncWater = true
      pourDelay = wait && settings.motion ? 0.48 : 0
    },
    reseat(id) {
      const o = items.get(id)
      if (!o) return
      const m = vessel.water.m
      const p = o.root.clone().divideScalar(work.size)
      if (m.visible && (p.y < m.position.y || ['glass', 'celadon'].includes(work.vessel))) pulse(o, p, 0.46)
      settleBranch(o, 0.47)
    },
    recoil(id) {
      const o = items.get(id)
      if (o && settings.motion) o.vel += 0.32
    },
    autofocus,
    camera,
    renderer,
    tools,
    album,
    step,
    sync,
    reset,
    resize,
    pick,
    position,
    showGhost,
    clearGhost,
    get liftedPoint() {
      if (ghost?.pending) showGhost(...ghost.pending, true)
      return ghost?.pose
    },
    place,
    loadRoom,
    showStand,
    keys,
    rotate,
    zoom,
    touchWater,
    stemPos,
    project,
    arrangement,
    orbit,
    photo,
    snapshot,
    metrics,
    get room() {
      return room
    },
    get scene() {
      return visibleScene
    },
    get time() {
      return time
    },

    set paused(v) {
      paused = v
    },
    set toolVisible(v) {
      toolVisible = v
    },
    splash() {
      vessel.water.disturb(0, 0.019, 1.45)
    },
  }
}
