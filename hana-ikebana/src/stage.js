import * as T from 'three'
import { makeKit } from './architecture/material.js'
import { clamp } from './model.js'

const weather = { sun: 0, cloud: 0.37, overcast: 0.8, rain: 0.86, storm: 0.98, snow: 0.65 }

// A single shadow map covers the book and the entire arrangement. The
// secondary source softens the shade without erasing fine cast shadows.
export function createStage(scene) {
  const kit = makeKit({ closeup: true })
  const key = new T.DirectionalLight()
  key.name = 'Window'
  key.castShadow = true
  const shadow = key.shadow
  Object.assign(shadow.camera, {
    left: -0.94,
    right: 0.94,
    top: 1.08,
    bottom: -0.96,
    near: 0.14,
    far: 6,
  })
  shadow.camera.updateProjectionMatrix()
  shadow.bias = -0.000055
  shadow.normalBias = 0.00045
  const softbox = new T.DirectionalLight(0xfff4ea, 0.35)
  softbox.position.set(-1.6, 0.7, 0.85)
  const sky = new T.HemisphereLight(0xfffcf7, 0xffdec3, 0.6)
  const initial = { backdrop: scene.background, ibl: scene.environmentIntensity }
  const background = new T.Color(0xffffff)
  scene.background = background
  const catcher = new T.ShadowMaterial({ opacity: 0.27, color: 0x4d4541 })
  const ground = new T.Mesh(new T.PlaneGeometry(12, 12), kit.m.workStone)
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(key, key.target, softbox, sky, ground)
  kit.stone.repeat.set(15, 15)
  kit.oak.repeat.set(5.6, 9.6)
  const tint = new T.Color()
  const { uniforms: u } = kit
  function update(s, t, white) {
    const day = white ? 1 : clamp(Math.sin(((s.hour - 5.8) * Math.PI) / 13), 0, 1)
    const cloud = white ? 0 : weather[s.weather] || 0
    const warm = 1 - day
    // Morning sun projects the leftmost bracts across the album. Its angle
    // changes throughout the day. The studio sweep has a fixed softbox.
    const hourAngle = (s.hour - 9) * 0.194
    key.position.set(
      white ? -0.74 : 0.43 - 1.63 * Math.sin(hourAngle),
      white ? 2.45 : 1.27 + day * 1.35,
      white ? -1.33 : -0.55 - 0.21 * Math.cos(hourAngle),
    )
    key.color
      .setHex(white ? 0xfff7eb : 0xfff0df)
      .lerp(tint.setHex(0xffaf70), warm * 0.92)
      .lerp(tint.setHex(0xd0dfff), cloud * 0.68)
    key.intensity = white ? 3.33 : (1.43 + day * 3.98) * (1 - cloud * 0.88)
    softbox.intensity = white ? 0.66 : 0.24 + day * 0.11 + cloud * 0.42
    softbox.color.setHex(white ? 0xfffffd : 0xfff0dc).lerp(tint.setHex(0xe1ecf9), cloud)
    sky.color.setHex(0xfafcff).lerp(tint.setHex(0x7888ae), warm * 0.82 + cloud * 0.1)
    sky.intensity = white ? 0.81 : 0.38 + day * 0.28 + cloud * 0.66
    scene.environmentIntensity = white ? 0.32 : 0.18 + day * 0.12 + cloud * 0.14
    ground.material = white
      ? catcher
      : s.theme === 'glass'
        ? kit.m.workStone
        : s.theme === 'court'
          ? kit.m.timber
          : kit.m.driftwood
    u.shadowClock.value = s.motion ? t : 0
    u.air.value = s.wind
    u.passage.value = (s.hour - 9) * 0.092
    u.leafStrength.value = (1 - cloud) * (0.24 + day * 0.865)
    const size = s.quality <= 1 ? 1024 : 2048
    shadow.radius = ((white ? 2.91 : 2.67 + cloud * 2.11) * size) / 2048
    if (shadow.mapSize.x !== size) {
      shadow.map?.dispose()
      shadow.map = null
      shadow.mapSize.set(size, size)
    }
  }
  update.dispose = () => {
    scene.remove(ground, sky, softbox, key, key.target)
    if (scene.background === background) scene.background = initial.backdrop
    scene.environmentIntensity = initial.ibl
    ground.geometry.dispose()
    catcher.dispose()
    shadow.dispose()
    kit.dispose()
  }
  return update
}
