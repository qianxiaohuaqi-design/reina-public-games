import * as T from 'three'
import { makeSurface, waveField } from './water/surface.js'
import { rootPoint } from './model.js'
const V = (...v) => new T.Vector3(...v)
const profiles = {
  basin: [
    [0, 0.003],
    [0.145, 0.003],
    [0.151, 0.0001],
    [0.162, 0.0001],
    [0.174, 0.003],
    [0.198, 0.006],
    [0.216, 0.01],
    [0.229, 0.021],
    [0.234, 0.042],
    [0.2345, 0.057],
    [0.234, 0.0604],
    [0.2315, 0.0613],
    [0.229, 0.0608],
    [0.228, 0.059],
    [0.226, 0.04],
    [0.222, 0.029],
    [0.211, 0.018],
    [0.195, 0.0132],
    [0.178, 0.013],
    [0.165, 0.013],
    [0, 0.013],
  ],
  stone: [
    [0, 0],
    [0.087, 0],
    [0.11, 0.008],
    [0.129, 0.018],
    [0.148, 0.044],
    [0.165, 0.08],
    [0.17, 0.101],
    [0.168, 0.104],
    [0.161, 0.104],
    [0.158, 0.1],
    [0.15, 0.073],
    [0.134, 0.043],
    [0.123, 0.03],
    [0.095, 0.015],
    [0, 0.015],
  ],
  glass: [
    [0, 0.001],
    [0.053, 0.0001],
    [0.08, 0.006],
    [0.098, 0.014],
    [0.11, 0.032],
    [0.115, 0.061],
    [0.113, 0.082],
    [0.102, 0.103],
    [0.082, 0.122],
    [0.057, 0.14],
    [0.048, 0.156],
    [0.048, 0.17],
    [0.053, 0.18],
    [0.052, 0.182],
    [0.048, 0.182],
    [0.044, 0.17],
    [0.045, 0.154],
    [0.052, 0.141],
    [0.08, 0.119],
    [0.099, 0.1],
    [0.109, 0.079],
    [0.11, 0.062],
    [0.104, 0.033],
    [0.091, 0.022],
    [0.07, 0.014],
    [0, 0.014],
  ],
  celadon: [
    [0, 0],
    [0.055, 0],
    [0.061, 0.006],
    [0.06, 0.014],
    [0.072, 0.037],
    [0.089, 0.093],
    [0.088, 0.136],
    [0.078, 0.154],
    [0.058, 0.167],
    [0.038, 0.178],
    [0.032, 0.19],
    [0.034, 0.207],
    [0.036, 0.21],
    [0.035, 0.212],
    [0.029, 0.212],
    [0.027, 0.192],
    [0.028, 0.18],
    [0.062, 0.155],
    [0.072, 0.13],
    [0.07, 0.08],
    [0.054, 0.04],
    [0, 0.018],
  ],
}
export function mesh(parent, geo, material, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, material)
  m.position.set(x, y, z)
  m.receiveShadow = true
  m.castShadow = true
  parent.add(m)
  return m
}
export function lathe(path, segments = 100) {
  return new T.LatheGeometry(
    path.map((p) => new T.Vector2(...p)),
    segments,
  )
}

export function disposeObject(g) {
  const geos = new Set(),
    mats = new Set(),
    textures = new Set()
  g.traverse((o) => {
    if (o.geometry) geos.add(o.geometry)
    if (o.material) mats.add(o.material)
    if (o.isInstancedMesh) o.dispose()
  })
  geos.forEach((v) => v.dispose())
  mats.forEach((m) => {
    for (const map of Object.values(m)) if (map?.isTexture && !map.userData.cached) textures.add(map)
    m.dispose()
  })
  textures.forEach((t) => t.dispose())
  g.removeFromParent()
}

// CPU pixels are immutable and reusable. Every vessel gets its own texture
// handles so deleting a gallery piece never disposes the work in progress.
const pixels = new Map()
function tile(name, w, h, generate) {
  if (!pixels.has(name)) {
    const data = new Uint8ClampedArray(w * h * 4)
    generate(data)
    pixels.set(name, new Uint8Array(data.buffer))
  }
  const map = new T.DataTexture(pixels.get(name), w, h, T.RGBAFormat)
  map.name = name
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.anisotropy = 4
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}
function ceramicGrain(kind) {
  const w = 1024,
    h = 256
  const porous = kind === 'stone',
    jade = kind === 'celadon'
  return tile(kind + ' glaze', w, h, (data) => {
    let seed = 83929
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const phase = Float64Array.from({ length: w }, (_, x) => (x / w) * Math.PI * 2)
    const rings = phase.map((a) => 0.7 * Math.cos(a * 4))
    const drift = phase.map((a) => Math.sin(a * 18))
    for (let y = 0; y < h; y++) {
      const offset = Math.cos(y * 0.047),
        grainPhase = Math.sin(y * 0.21)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4,
          a = phase[x]
        const swirl = Math.sin(a * 7 + offset) * 1.37
        const groove = Math.sin(y * 0.86 + swirl) * 0.42 + Math.sin(y * 0.255 + rings[x])
        const cloud = Math.sin(a * 23 + grainPhase) * Math.cos(y * 0.25 + drift[x])
        const pinhole = random() > (porous ? 0.983 : jade ? 0.998 : 0.994) ? random() * 0.65 : 0
        const grain = (random() - 0.5) * (porous ? 0.23 : jade ? 0.067 : 0.151)
        const value = 0.91 + grain + groove * (porous ? 0.047 : 0.024) + 0.057 * cloud
        const warm = jade ? 0.062 * groove : Math.max(0, 0.94 - value) * 0.29
        data[i] = (value - pinhole * 0.76) * 255
        data[i + 1] = (value - pinhole * 1.07 - warm) * 255
        data[i + 2] = (value - pinhole * 1.44 - warm * 1.85) * 255
        data[i + 3] = 255
      }
    }
  })
}
export function shadow(parent, w, d, x = 0, z = 0, alpha = 0.35) {
  const contact = tile('soft contact', 128, 128, (data) => {
    for (let i = 0; i < 128 * 128; i++) {
      const radius = Math.hypot(((i % 128) - 63.5) / 64, ((i >> 7) - 63.5) / 64)
      const fade = 1 - T.MathUtils.smoothstep(radius, 0.39, 1)
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255
      data[i * 4 + 3] = 255 * fade * fade
    }
  })
  const m = mesh(
    parent,
    new T.PlaneGeometry(w, d),
    new T.MeshBasicMaterial({
      map: contact,
      color: 0x241a13,
      transparent: true,
      depthWrite: false,
      opacity: alpha,
    }),
    x,
    0.00033,
    z,
  )
  m.castShadow = m.receiveShadow = false
  m.rotation.x = -Math.PI / 2
  m.raycast = () => {}
  return m
}

const heightRange = {
  basin: [0.0134, 0.053],
  stone: [0.016, 0.095],
  glass: [0.016, 0.151],
  celadon: [0.023, 0.18],
}
function bore(kind, height) {
  const section = profiles[kind]
  for (let i = section.length - 1; i > 0; i--) {
    const [a, lo] = section[i],
      [b, hi] = section[i - 1]
    if (lo <= height && height < hi) return T.MathUtils.lerp(a, b, (height - lo) / (hi - lo))
  }
  return 0.03
}
function radiusVariation(kind, a, y) {
  return kind === 'glass'
    ? 1 + 0.018 * Math.cos(32 * a) * Math.sin(y * 16)
    : 1 + 0.005 * Math.sin(3 * a) + 0.003 * Math.sin(7 * a)
}

// Smooth the clay profile, preserving its hand-drawn turns and the actual lip.
function bodyGeometry(kind) {
  const flat = kind === 'basin' || kind === 'stone'
  const section = profiles[kind]
  const path = [section[0]]
  for (let i = 1; i < section.length; i++) {
    const [x, y] = section[i - 1],
      [u, v] = section[i]
    for (const s of [0.16, 0.84]) path.push([x + s * (u - x), y + s * (v - y)])
  }
  path.push(section.at(-1))
  const segments = kind === 'glass' ? 224 : 128
  const geometry = lathe(path, segments)
  const { position: p, uv } = geometry.attributes
  const shade = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      y = p.getY(i),
      a = Math.atan2(x, z)
    const r = radiusVariation(kind, a, y)
    p.setXYZ(
      i,
      x * r,
      y + (flat ? (0.0011 * Math.sin(3 * a) * y) / 0.065 : 0),
      z * r * (kind === 'basin' ? 0.75 : 1),
    )
    // Keep the texture's throwing lines horizontal, with additional
    // contact darkening near the unglazed foot and inner wall.
    const t = y / heightRange[kind][1]
    const inner = i % path.length > path.length * 0.49
    const ao = kind === 'glass' ? 1 : inner && flat ? 0.86 : 0.72 + 0.28 * T.MathUtils.smoothstep(t, 0, 0.64)
    const edge = inner && !flat ? 0.73 : 1
    shade.set([ao * edge, ao * edge * (0.927 + 0.073 * ao), ao * edge * (0.835 + 0.165 * ao)], i * 3)
    uv.setY(i, uv.getY(i) * 1.29)
  }
  geometry.setAttribute('color', new T.BufferAttribute(shade, 3))
  geometry.computeVertexNormals()
  // Weld the lighting across the duplicated texture seam.
  const normals = geometry.attributes.normal
  const n = V(),
    end = V()
  for (let i = 0; i < path.length; i++) {
    const j = i + path.length * segments
    n.fromBufferAttribute(normals, i).add(end.fromBufferAttribute(normals, j)).normalize()
    normals.setXYZ(i, n.x, n.y, n.z)
    normals.setXYZ(j, n.x, n.y, n.z)
  }
  return geometry
}

function clayMaterial(kind, color, water) {
  const map = ceramicGrain(kind)
  const coarse = kind === 'stone',
    jade = kind === 'celadon'
  const mat = new T.MeshPhysicalMaterial({
    color,
    map,
    bumpMap: map,
    roughnessMap: map,
    bumpScale: coarse ? 0.126 : jade ? 0.031 : 0.067,
    roughness: coarse ? 0.84 : jade ? 0.24 : 0.335,
    clearcoat: coarse ? 0.067 : jade ? 0.72 : 0.46,
    clearcoatRoughness: coarse ? 0.37 : jade ? 0.125 : 0.18,
    vertexColors: true,
    side: T.DoubleSide,
  })
  mat.name = kind
  if (jade) return mat
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, water)
    s.vertexShader =
      'varying vec3 firedPoint; varying float upFace;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nfiredPoint=position;upFace=normal.y;',
      )
    s.fragmentShader =
      `
      varying vec3 firedPoint;
      varying float upFace;
      uniform float waterLine,waterPresent;
      uniform vec2 waterEllipse;
      uniform float frogOffset;
      ${waveField}
      ` +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      float below=waterPresent*smoothstep(0.,.002,waterLine-firedPoint.y);
      float floorDist=length(firedPoint.xz/max(waterEllipse,vec2(.001)));
      float cup=below*smoothstep(-.05,.63,upFace)*(1.-smoothstep(.992,1.03,floorDist));
      if(cup>.001){

        float depth=waterLine-firedPoint.y;
        vec4 surf=fieldAt(firedPoint.xz+depth*vec2(-.26,.37));
        // Converging rays brighten while diverging rays lose the same energy.
        float focus=clamp(surf.w*depth*.64,-.34,.48);
        float frog=length(firedPoint.xz-vec2(frogOffset,0.));
        float edge=1.-.19*smoothstep(.69,1.,floorDist);
        vec3 sun=reflectedLight.directDiffuse/max(diffuseColor.rgb,vec3(.002));
        float key=smoothstep(.1,.9,dot(sun,vec3(.29,.6,.11)));
        float foot=mix(.45,1.,smoothstep(.024,.055,frog));
        vec3 wet=vec3(.693,.78,.786)*edge*foot;
        outgoingLight*=mix(vec3(1.),wet*(1.+focus*key),cup);
      }
      #include <opaque_fragment>`,
      )
  }
  mat.customProgramCacheKey = () => 'stoneware-water'
  return mat
}

function clearGlass(color, water) {
  const mat = new T.MeshPhysicalMaterial({
    color,
    transmission: 0.97,
    thickness: 0.009,
    ior: 1.5,
    attenuationColor: 0xbad8c9,
    attenuationDistance: 0.41,
    roughness: 0.037,
    clearcoat: 0.3,
    clearcoatRoughness: 0.035,
    transparent: true,
    opacity: 0.945,
    depthWrite: false,
    // This is a closed shell with an actual inner wall. Rendering the
    // back sides as well would refract a second copy of the thickness.
    side: T.FrontSide,
    envMapIntensity: 1.03,
  })
  mat.name = 'Fluted glass'
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, water)
    s.vertexShader =
      'varying vec3 glassPoint;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nglassPoint=position;')
    s.fragmentShader =
      `
      varying vec3 glassPoint;
      uniform float waterTime,waterLine,waterPresent;
      ` +
      s.fragmentShader
        .replace(
          '#include <transmission_fragment>',
          T.ShaderChunk.transmission_fragment.replace(
            'material.thickness = thickness;',
            'material.thickness = thickness + .043 * waterPresent * smoothstep(-.001,.002,waterLine-glassPoint.y);',
          ),
        )
        .replace(
          '#include <opaque_fragment>',
          `
      float waterMask=waterPresent*(1.-smoothstep(-.001,.001,glassPoint.y-waterLine));
      float meniscus=waterPresent*(1.-smoothstep(.0003,.0025,abs(glassPoint.y-waterLine)));
      float facing=abs(dot(normalize(vViewPosition),normal));
      float angle=atan(glassPoint.x,glassPoint.z)*32.;
      float flute=pow(.5+.5*cos(angle),4.);
      float grazing=pow(1.-facing,2.);
      vec3 r=reflect(-normalize(vViewPosition),normal);
      float strip=(1.-smoothstep(.012,.071,abs(abs(r.x)-.645)))*smoothstep(-.15,.45,r.y);
      float edge=1.-smoothstep(.019,.186,glassPoint.y);
      float base=smoothstep(.0001,.021,glassPoint.y);
      float bend=.965-.46*grazing-.17*flute*edge;
      vec3 absorb=mix(vec3(.91,.96,.99),vec3(.72,.91,.88),waterMask);
      outgoingLight*=absorb*bend*(.71+.29*base);
      outgoingLight+=vec3(1.,.965,.9)*(.14*flute+1.2*strip+meniscus*.34)*(.4+.6*facing);
      diffuseColor.a=clamp(.54+.43*grazing+waterMask*.22+meniscus*.35+.38*strip,.0,.96);
      #include <opaque_fragment>`,
        )
  }
  mat.customProgramCacheKey = () => 'fluted-vase'
  return mat
}

function frog(parent, x) {
  const mount = new T.MeshStandardMaterial({ color: 0x8b6540, metalness: 0.76, roughness: 0.28 })
  const needles = new T.MeshPhysicalMaterial({
    color: 0xe4b458,
    metalness: 0.76,
    roughness: 0.203,
    clearcoat: 0.22,
    clearcoatRoughness: 0.13,
  })
  mesh(
    parent,
    lathe(
      [
        [0, 0.013],
        [0.033, 0.013],
        [0.036, 0.015],
        [0.036, 0.022],
        [0.035, 0.024],
        [0.033, 0.025],
        [0, 0.025],
      ],
      64,
    ),
    mount,
    x,
  )
  const band = mesh(parent, new T.TorusGeometry(0.035, 0.000875, 6, 64), needles, x, 0.0233)
  band.rotation.x = Math.PI / 2
  const points = []
  for (let row = -6; row <= 6; row++) {
    const z = row * 0.00485
    for (let col = -6; col <= 6; col++) {
      const dx = (col + (row % 2) * 0.5) * 0.0056
      if (dx * dx + z * z < 0.032 * 0.032) points.push([x + dx, z])
    }
  }
  const pin = lathe(
    [
      [0.00098, 0],
      [0.00092, 0.016],
      [0.00072, 0.023],
      [0.00012, 0.029],
      [0, 0.0294],
    ],
    7,
  )
  const pins = new T.InstancedMesh(pin, needles, points.length)
  const matrix = new T.Matrix4()
  points.forEach(([x, z], i) => {
    matrix.makeRotationY(i * 2.39)
    matrix.setPosition(x, 0.0245, z)
    pins.setMatrixAt(i, matrix)
  })
  pins.castShadow = pins.receiveShadow = true
  pins.name = 'Brass kenzan'
  parent.add(pins)
}

function submergedStems(g, w) {
  const sections = new Map()
  const up = V(0, 1, 0),
    tip = V(),
    foot = V(),
    axis = V()
  const rod = new T.CylinderGeometry(1, 1.08, 1, 10)
  for (const s of w.stems) {
    const woody = s.kind === 'bougainvillea'
    const material = new T.MeshStandardMaterial({ color: woody ? 0x795035 : 0x788c3f, roughness: 0.38 })
    const stem = mesh(g, rod, material)
    stem.userData.submerged = s.id
    stem.name = 'Submerged stem'
    stem.scale.x = stem.scale.z = (woody ? 0.0025 : 0.0021) / w.size
    const tip = V(...rootPoint(w, s.id)).divideScalar(w.size)
    const foot = V(0.033 * Math.sin(s.id), 0.017, 0.031 * Math.cos(s.id))
    sections.set(s.id, { stem, foot, tip })
    setInsertion(s.id, 1)
  }
  function setInsertion(id, progress, root) {
    const section = sections.get(id)
    if (!section) return
    const { stem } = section
    stem.visible = progress > 0
    if (!stem.visible) return
    if (root) tip.copy(root).divideScalar(w.size)
    else tip.copy(section.tip)
    foot.copy(section.tip).lerp(section.foot, T.MathUtils.clamp(progress, 0, 1))
    stem.position.lerpVectors(foot, tip, 0.5)
    stem.scale.y = axis.subVectors(tip, foot).length()
    stem.quaternion.setFromUnitVectors(up, axis.normalize())
  }
  return setInsertion
}

function makeWater(group, kind, initial) {
  // Each active wave carries its local contact (x,z), travelling radius
  // and remaining amplitude. Keep a bounded set for the GPU as well.
  const waves = []
  const sources = Array.from({ length: 6 }, () => new T.Vector4(0, 0, 0, 0))
  const u = {
    waterTime: { value: 0 },
    waterLine: { value: 0 },
    waterDepth: { value: 0 },
    waterEllipse: { value: new T.Vector2() },
    waterPresent: { value: 0 },
    frogOffset: { value: kind === 'basin' ? -0.083 : 0 },
    waveSources: { value: sources },
    waveCount: { value: 0 },
  }
  const m = makeSurface(group, u, kind)
  const [lo, hi] = heightRange[kind]
  function levelAt(value) {
    const height = T.MathUtils.lerp(lo, hi, value)
    const radius = bore(kind, height)
    const ratio = kind === 'basin' ? 0.75 : 1
    m.visible = value > 0.001
    if (!m.visible) waves.length = u.waveCount.value = 0
    m.scale.set(radius * 0.998, radius * ratio * 0.998, 1)
    m.position.y = height
    u.waterDepth.value = (height - lo) * group.scale.x
    u.waterLine.value = height
    u.waterPresent.value = m.visible ? 1 : 0
    u.waterEllipse.value.set(m.scale.x, m.scale.y)
    return value
  }
  let from = 0,
    now = 0,
    target = 0,
    elapsed = 0,
    duration = 0
  function fill(value, animate = false) {
    const next = Number.isFinite(value) ? T.MathUtils.clamp(value, 0, 1) : 0
    if (animate && next === target) return
    target = next
    from = now
    elapsed = 0
    duration = animate && Math.abs(now - target) > 0.0001 ? 0.38 + Math.abs(now - target) * 0.53 : 0
    if (!duration) now = levelAt(target)
  }
  function update(dt, t, motion = true) {
    const delta = Math.max(0, dt)
    if (duration > 0) {
      const dry = !m.visible
      elapsed += delta
      if (!motion || elapsed >= duration) {
        now = levelAt(target)
        duration = 0
      } else {
        const ease = T.MathUtils.smoothstep(elapsed, 0, duration)
        now = levelAt(T.MathUtils.lerp(from, target, ease))
      }
      // A first drop can also arrive before the timed pour callback on
      // slow frames. Start a soft lead wave only when water is present.
      if (dry && motion && m.visible) disturb(0, 0.019, 0.55)
    }
    u.waterTime.value = motion ? t : 0
    if (!motion) waves.length = 0
    for (const wave of waves) {
      wave.z += delta * 0.32
      wave.w *= Math.exp(-1.72 * delta)
    }
    while (waves.length && waves[0].z > m.scale.x * 2 + 0.09) waves.shift()
    waves.forEach((wave, i) => sources[i].copy(wave))
    u.waveCount.value = waves.length
  }
  function disturb(x = 0, z = 0, n = 1) {
    if (!m.visible || !Number.isFinite(x + z + n) || n <= 0) return
    if (waves.length === sources.length) waves.shift()
    waves.push(new T.Vector4(x, z, 0, T.MathUtils.clamp(n, 0, 2)))
  }
  fill(initial)
  return {
    u,
    fill,
    water: {
      m,
      update,
      disturb,
      waves,
      get level() {
        return now
      },
    },
  }
}

export function makeVessel(w) {
  const g = new T.Group(),
    kind = w.vessel
  const glass = kind === 'glass',
    basin = kind === 'basin'
  const palette = { basin: 0xfff5e6, stone: 0xad694b, celadon: 0x8ab1a0, glass: 0xf2fdfa }
  const color = w.glaze || palette[kind]
  g.scale.setScalar(w.size)
  const { water, u, fill } = makeWater(g, kind, w.water)
  const surface = glass ? clearGlass(color, u) : clayMaterial(kind, color, u)
  const shell = mesh(g, bodyGeometry(kind), surface)
  shell.castShadow = !glass
  if (glass) {
    shell.renderOrder = 3
    const lip = mesh(
      g,
      new T.TorusGeometry(0.0504, 0.0022, 10, 96),
      new T.MeshPhysicalMaterial({
        color: 0x759089,
        roughness: 0.084,
        clearcoat: 0.46,
        transparent: true,
        opacity: 0.57,
        depthWrite: false,
      }),
      0,
      0.181,
      0,
    )
    lip.rotation.x = -Math.PI / 2
    lip.castShadow = false
    lip.renderOrder = 4
  }
  const width = basin ? 0.61 : kind === 'stone' ? 0.39 : glass ? 0.227 : 0.194
  shadow(g, width * 1.18, width * (basin ? 0.89 : 1.18), 0, glass ? 0.01 : 0, glass ? 0.227 : 0.84)
  const flat = basin || kind === 'stone'
  if (flat) frog(g, u.frogOffset.value)
  const setInsertion = flat ? () => {} : submergedStems(g, w)
  let disposed = false
  function dispose() {
    if (disposed) return
    disposed = true
    disposeObject(g)
  }
  return { g, shell, water, fill, setInsertion, dispose }
}
