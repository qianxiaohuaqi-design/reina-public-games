import * as T from 'three'

// Only the projected water patch is copied. The colour buffer at this point
// already includes the opaque kenzan, stems, ceramic and their real shadows.
export function captureWater(surface, u, flat) {
  const size = new T.Vector2(),
    start = new T.Vector2(),
    point = new T.Vector3()
  const frame = new T.Vector4(),
    project = new T.Matrix4(),
    crop = new T.Matrix4()
  const mirror = new T.Scene(),
    eye = new T.PerspectiveCamera()
  const colour = new T.Color()
  const material = new T.ShaderMaterial({
    uniforms: { level: { value: 0 } },
    side: T.DoubleSide,
    vertexColors: true,
    vertexShader: `
      uniform float level;
      varying float altitude;
      varying vec3 pigment;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        altitude=p.y-level;
        p.y=level-altitude;
        pigment=color*(.52+.48*abs(normal.y));
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: `
      varying float altitude;
      varying vec3 pigment;
      void main(){
        if(altitude<0.) discard;
        gl_FragColor=vec4(pigment,1.);
      }`,
  })
  let image, target
  const proxies = []
  const lastProject = new T.Matrix4(),
    lastFrame = new T.Vector4()
  const contacts = Array.from({ length: 8 }, () => new T.Vector2())
  const a = new T.Vector3(),
    b = new T.Vector3(),
    local = new T.Matrix4()
  Object.assign(u, {
    under: { value: null },
    mirrorPlants: { value: null },
    waterPatch: { value: frame },
    viewportSize: { value: size },
    hasPlants: { value: 0 },
    contacts: { value: contacts },
    contactCount: { value: 0 },
  })
  // Calculate the crossing from the live, possibly tilted stem rather
  // than placing a highlight at the stationary root underneath it.
  function contact(a, b) {
    if (a.y > surface.position.y || b.y <= surface.position.y) return false
    a.lerp(b, (surface.position.y - a.y) / (b.y - a.y))
    contacts[u.contactCount.value++].set(a.x, a.z)
    return true
  }
  function intersections(pot) {
    u.contactCount.value = 0
    if (flat) {
      for (const plant of pot.parent?.children || []) {
        const path = plant.userData.path
        if (!plant.visible || !path?.length) continue
        local.copy(pot.matrixWorld).invert().multiply(plant.matrixWorld)
        a.copy(path[0]).applyMatrix4(local)
        for (let i = 1; i < path.length; i++) {
          b.copy(path[i]).applyMatrix4(local)
          if (contact(a, b)) break
          a.copy(b)
        }
        if (u.contactCount.value === contacts.length) break
      }
    } else {
      for (const stem of pot.children) {
        if (!stem.visible || stem.userData.submerged == null) continue
        a.set(0, -0.5, 0).applyMatrix4(stem.matrix)
        b.set(0, 0.5, 0).applyMatrix4(stem.matrix)
        contact(a, b)
        if (u.contactCount.value === contacts.length) break
      }
    }
  }

  // Borrow the current plant geometry without cloning buffers or rendering
  // the room again. The reflected silhouette follows cut leaves and orbit.
  function reflectPlants(renderer, camera) {
    const pot = surface.parent
    let count = 0
    let dirty = !target || !lastProject.equals(project) || !lastFrame.equals(frame)
    if (flat && frame.z > 128) {
      for (const plant of pot.parent?.children || []) {
        if (!plant.visible || !plant.userData.path) continue
        const mesh = plant.children[0]
        if (!mesh?.visible || !mesh.geometry?.attributes.color) continue
        let proxy = proxies[count++]
        if (!proxy) {
          proxy = new T.Mesh(mesh.geometry, material)
          proxy.frustumCulled = proxy.matrixAutoUpdate = false
          proxies.push(proxy)
          mirror.add(proxy)
          dirty = true
        }
        const version = mesh.geometry.attributes.position.version
        dirty ||=
          proxy.geometry !== mesh.geometry ||
          proxy.userData.version !== version ||
          !proxy.matrix.equals(mesh.matrixWorld)
        proxy.userData.version = version
        proxy.geometry = mesh.geometry
        proxy.matrix.copy(mesh.matrixWorld)
      }
    }
    if (proxies.length !== count) dirty = true
    while (proxies.length > count) proxies.pop().removeFromParent()
    u.hasPlants.value = count ? 1 : 0
    // Surface ripples distort the same capture in the fragment shader.
    // A paused or reduced-motion view can keep its existing reflection.
    if (!count || !dirty) return
    lastProject.copy(project)
    lastFrame.copy(frame)
    target ??= new T.WebGLRenderTarget(448, 288)
    u.mirrorPlants.value = target.texture
    material.uniforms.level.value = surface.matrixWorld.elements[13]
    eye.copy(camera, false)
    const sx = size.x / frame.z,
      sy = size.y / frame.w
    crop
      .makeScale(sx, sy, 1)
      .setPosition(sx - 1 - (2 * frame.x) / frame.z, sy - 1 - (2 * frame.y) / frame.w, 0)
    eye.projectionMatrix.premultiply(crop)
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
    renderer.getClearColor(colour)
    const alpha = renderer.getClearAlpha(),
      savedTarget = renderer.getRenderTarget()
    const auto = renderer.info.autoReset,
      shadow = renderer.shadowMap.autoUpdate
    try {
      renderer.shadowMap.autoUpdate = false
      renderer.info.autoReset = false
      renderer.setRenderTarget(target)
      renderer.setClearColor(0, 0)
      renderer.state.buffers.depth.setMask(true)
      if (!renderer.autoClear) renderer.clear()
      renderer.render(mirror, eye)
    } finally {
      renderer.setRenderTarget(savedTarget)
      renderer.setClearColor(colour, alpha)
      renderer.info.autoReset = auto
      renderer.shadowMap.autoUpdate = shadow
    }
  }

  surface.onBeforeRender = (renderer, scene, camera) => {
    intersections(surface.parent)
    renderer.getDrawingBufferSize(size)
    project.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(surface.matrixWorld)
    let l = size.x,
      r = 0,
      b = size.y,
      t = 0
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8
      point.set(Math.cos(a), Math.sin(a), 0).applyMatrix4(project)
      const x = (point.x + 1) * size.x * 0.5,
        y = (point.y + 1) * size.y * 0.5
      l = Math.min(l, x)
      r = Math.max(r, x)
      t = Math.max(t, y)
      b = Math.min(b, y)
    }
    // Quantise allocations so orbiting does not reallocate a texture on
    // every frame. Clamp the source rectangle inside the drawing buffer.
    const w = Math.min(size.x, 128 * Math.ceil((Math.max(0, r - l) + 42) / 128))
    const h = Math.min(size.y, 128 * Math.ceil((Math.max(0, t - b) + 42) / 128))
    start.set(
      Math.max(0, Math.min(size.x - w, Math.round((l + r - w) / 2))),
      Math.max(0, Math.min(size.y - h, Math.round((b + t - h) / 2))),
    )
    frame.set(start.x, start.y, w, h)
    if (!image || image.image.width !== w || image.image.height !== h) {
      image?.dispose()
      image = new T.FramebufferTexture(w, h)
      image.minFilter = image.magFilter = T.LinearFilter
      u.under.value = image
    }
    renderer.copyFramebufferToTexture(image, start)
    reflectPlants(renderer, camera)
  }
  surface.material.addEventListener('dispose', () => {
    material.dispose()
    image?.dispose()
    target?.dispose()
    mirror.clear()
    proxies.length = 0
  })
}
