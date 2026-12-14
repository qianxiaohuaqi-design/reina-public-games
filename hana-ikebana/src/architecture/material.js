import * as T from 'three'

export function random(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}
const clamp = (x, min, max) => Math.min(max, Math.max(min, x))

function tex(data, size) {
  const texture = new T.DataTexture(data, size, size, T.RGBAFormat)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

// Tileable value noise, interpolated in each lattice octave. Materials do not
// depend on a canvas, external files, or a network service.
function noiseField(size, rng, octaves) {
  const noise = new Float32Array(size * size)
  const left = new Uint16Array(size)
  const right = new Uint16Array(size)
  const weight = new Float64Array(size)
  for (const [nx, ny, amp] of octaves) {
    const lattice = Float32Array.from({ length: nx * ny }, () => rng() * 2 - 1)
    for (let x = 0; x < size; x++) {
      const u = (x / size) * nx,
        j = Math.floor(u),
        tx = u - j
      left[x] = j
      right[x] = (j + 1) % nx
      weight[x] = tx * tx * (3 - 2 * tx)
    }
    for (let y = 0; y < size; y++) {
      const v = (y / size) * ny,
        i = Math.floor(v),
        row = i * nx,
        next = ((i + 1) % ny) * nx
      const ty = v - i,
        fy = ty * ty * (3 - 2 * ty)
      for (let x = 0; x < size; x++) {
        const j = left[x],
          k = right[x],
          fx = weight[x]
        const a = lattice[row + j] + (lattice[row + k] - lattice[row + j]) * fx
        const b = lattice[next + j] + (lattice[next + k] - lattice[next + j]) * fx
        noise[size * y + x] += (a + (b - a) * fy) * amp
      }
    }
  }
  return noise
}

function materialGrain(type, rng) {
  const wood = type === 'oak',
    size = wood ? 512 : 768
  const data = new Uint8Array(size * size * 4)
  const all = noiseField(
    size,
    rng,
    wood
      ? [
          [3, 4, 0.8],
          [4, 9, 0.22],
          [5, 60, 0.1],
          [8, 153, 0.06],
        ]
      : [
          [5, 7, 0.63],
          [14, 17, 0.42],
          [38, 61, 0.24],
          [91, 115, 0.14],
          [224, 247, 0.12],
        ],
  )
  const striation = wood
    ? noiseField(size, rng, [
        [5, 85, 1],
        [18, 378, 0.72],
      ])
    : null
  for (let i = 0; i < all.length; i++) {
    const n = all[i],
      x = i % size,
      y = Math.floor(i / size)
    const fine = rng() - 0.5
    let tint
    if (wood) {
      const wave = Math.sin((2 * Math.PI * 28 * y) / size + 8 * n + Math.cos((6 * Math.PI * x) / size))
      const ring = Math.pow(0.5 + 0.5 * wave, 5)
      tint = 0.828 - 0.12 * ring + 0.116 * n + 0.127 * striation[i] + 0.059 * fine
    } else if (type === 'limestone') {
      // Pale calcite, iron-flecked pores and warmer veins at a scale of
      // roughly one millimetre per texel on the editor work surface.
      const vein = Math.pow(Math.max(0, 1 - Math.abs(0.05 + n) * 5.2), 4)
      const pore = rng() > 0.966 - Math.max(0, n) * 0.069 ? rng() * 0.57 : 0
      const chalk = 0.9 + 0.153 * n + 0.161 * fine
      const stain = vein * 0.132 + pore + 0.056 * Math.max(0, n)
      data[i * 4] = clamp((chalk - stain * 0.83) * 255, 0, 255)
      data[i * 4 + 1] = clamp((chalk - stain * 1.27) * 255, 0, 255)
      data[i * 4 + 2] = clamp((chalk - stain * 1.54) * 255, 0, 255)
      data[i * 4 + 3] = 255
      continue
    } else {
      const veins = Math.pow(Math.max(0, 1 - Math.abs(n + 0.04) * 8), 6)
      const fleck = rng() > 0.99 ? 0.43 * rng() : 0
      tint = 0.91 + 0.116 * n + 0.131 * fine - 0.075 * veins - fleck
    }
    data[i * 4] = clamp(tint * 255, 0, 255)
    data[i * 4 + 1] = clamp((tint + (tint - 0.91) * 0.16) * 255, 0, 255)
    data[i * 4 + 2] = clamp((tint + (tint - 0.91) * 0.31) * 255, 0, 255)
    data[i * 4 + 3] = 255
  }
  return tex(data, size)
}

// Analytic silhouettes in penumbra. The pattern repeats seamlessly and is
// projected over the walls and floor in world space, independently of the UVs.
function leafShadow(rng) {
  const size = 512,
    shade = new Uint8Array(size * size)
  const leaf = (x, y, angle, rx, ry, amp) => {
    const r = Math.ceil(Math.max(rx, ry)),
      c = Math.cos(angle),
      s = Math.sin(angle)
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++) {
        const u = (i * c - j * s) / rx,
          v = (j * c + i * s) / ry
        const a = u * u + v * v
        if (a > 1) continue
        const slot = ((Math.floor(y + j) + size * 3) % size) * size + ((Math.floor(x + i) + size * 3) % size)
        const value = amp * clamp((1 - a) * 2.1, 0, 1)
        shade[slot] = Math.max(shade[slot], value)
      }
  }
  for (let tree = 0; tree < 8; tree++) {
    let x = rng() * size,
      y = rng() * size,
      angle = rng() * Math.PI * 2
    for (let j = 0; j < 8; j++) {
      angle += (rng() - 0.5) * 0.7
      const dx = 27 * Math.cos(angle),
        dy = 27 * Math.sin(angle)
      leaf(x + dx * 0.5, y + dy * 0.5, -angle, 25, 4 - j * 0.25, 144)
      x += dx
      y += dy
      for (let k = 0; k < 6; k++) {
        const phase = rng() * Math.PI * 2
        const off = 14 + rng() * 43
        leaf(
          x + off * Math.cos(phase),
          y + off * Math.sin(phase),
          -phase + rng() * 0.42,
          10 + rng() * 20,
          6 + rng() * 5,
          65 + rng() * 189,
        )
      }
    }
  }
  const data = new Uint8Array(size * size * 4),
    tmp = new Uint8Array(size * size)
  // Separable, wraparound 9 x 9 penumbra. A rolling sum keeps each
  // output texel to two lookups and prevents bleeding across scan lines.
  const mask = size - 1
  for (let j = 0; j < size; j++) {
    const row = j * size
    let sum = 0
    for (let k = -4; k <= 4; k++) sum += shade[row + (k & mask)]
    for (let i = 0; i < size; i++) {
      tmp[row + i] = sum / 9
      sum += shade[row + ((i + 5) & mask)] - shade[row + ((i - 4) & mask)]
    }
  }
  for (let i = 0; i < size; i++) {
    let sum = 0
    for (let k = -4; k <= 4; k++) sum += tmp[(k & mask) * size + i]
    for (let j = 0; j < size; j++) {
      const pixel = (j * size + i) * 4
      data[pixel] = data[pixel + 1] = data[pixel + 2] = sum / 9
      data[pixel + 3] = 255
      sum += tmp[((j + 5) & mask) * size + i] - tmp[((j - 4) & mask) * size + i]
    }
  }
  return tex(data, size)
}

function aoMap() {
  const size = 64,
    a = new Uint8Array(size * size * 4)
  for (let i = 0; i < a.length / 4; i++) {
    const x = (((i % size) + 0.5) / size) * 2 - 1,
      y = ((Math.floor(i / size) + 0.5) / size) * 2 - 1
    a[i * 4 + 3] = Math.pow(Math.max(0, 1 - (x * x + y * y)), 2.5) * 255
  }
  return tex(a, size)
}

export function makeKit({ closeup = false } = {}) {
  const rng = random(376)
  const stone = materialGrain(closeup ? 'limestone' : 'stone', rng),
    oak = materialGrain('oak', rng)
  const occlusion = aoMap(),
    dapple = leafShadow(rng)
  const standard = (color, roughness = 0.77, details = {}) =>
    new T.MeshStandardMaterial({ color, roughness, ...details })
  const uniforms = {
    foliageMap: { value: dapple },
    shadowClock: { value: 0 },
    leafStrength: { value: 0.38 },
    passage: { value: 0 },
    air: { value: 0.1 },
  }
  const lit = (color, map, roughness = 0.78, bumpScale = 0.02) => {
    const mat = standard(color, roughness, { map, bumpMap: map, bumpScale })
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms)
      s.vertexShader =
        'varying vec3 sunPoint;\n' +
        s.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nsunPoint=(modelMatrix*vec4(transformed,1.)).xyz;',
        )
      s.fragmentShader =
        'uniform sampler2D foliageMap; varying vec3 sunPoint; uniform float shadowClock,leafStrength,passage,air;\n' +
        s.fragmentShader.replace(
          '#include <opaque_fragment>',
          closeup
            ? `
          vec2 p=sunPoint.xz;
          float breeze=sin(shadowClock*.79+p.x*4.-p.y*3.)*.025*air;
          vec2 uv=p*vec2(.625,.51)+vec2(.195+passage+breeze,.29+breeze*.4+.27*passage);
          float nearTree=texture2D(foliageMap,uv,.59+smoothstep(.31,.88,-p.y)*1.41).r;
          float farTree=texture2D(foliageMap,uv*.64+vec2(-.17,.28),2.18).r;
          // Keep the work clear in the centre. Diffuse the projected
          // canopy towards the back where it is further from the stone.
          float edge=smoothstep(.28,.72,length(vec2(p.x-.055,(p.y-.01)*.97)));
          float cluster=.57+.4*cos(p.x*5.7+p.y*7.9+.8);
          float mask=mix(.081,.79,edge)*(.67*nearTree+.61*farTree*cluster);
          float veil=.166*smoothstep(.27,.73,abs(p.x-.16*p.y))+.165*smoothstep(.22,1.,-p.y);
          outgoingLight*=(1.-veil)*(1.-min(vec3(.69),leafStrength*mask*vec3(1.14,1.06,.94)));
          #include <opaque_fragment>`
            : `
        vec2 p=(sunPoint.xz+vec2(.93,.4)*sunPoint.y)*.47;
        float drift=sin(p.x*6.+p.y*2.+shadowClock*.9)*.021*air;
        p+=vec2(passage+drift,.15*passage+drift*.55);
        float tree=texture2D(foliageMap,p).r;
        float sides=smoothstep(.08,1.45,abs(sunPoint.x)+abs(sunPoint.y)*.62);
        float softness=smoothstep(-1.96,-.78,sunPoint.z);
        float dim=leafStrength*tree*mix(.142,.87,sides)*mix(.22,1.,softness);
        float floorEdges=smoothstep(-.78,-.51,sunPoint.y);
        float edgeDistance=min(2.73-abs(sunPoint.x),min(sunPoint.z+1.65,3.65-sunPoint.z));
        float bounce=mix(.77,1.,smoothstep(0.,.33,edgeDistance)+floorEdges*(1.-smoothstep(0.,.33,edgeDistance)));
        float falloff=1.-.28*smoothstep(.07,1.3,-sunPoint.z)*smoothstep(-.5,.3,sunPoint.y+.52);
        float tableLight=1.-.125*smoothstep(.16,.98,sunPoint.x);
        float timberShadow=1.-.26*smoothstep(1.79,2.4,sunPoint.x)*smoothstep(-.6,-.1,sunPoint.y);
        float floorShade=1.-.35*(1.-floorEdges)*smoothstep(-2.04,.44,sunPoint.x);
        outgoingLight*= (1.-dim*vec3(1.,.91,.78))*bounce*falloff*tableLight*timberShadow*floorShade;
        #include <opaque_fragment>`,
        )
    }
    mat.customProgramCacheKey = () => (closeup ? 'worktop-foliage-shadow' : 'atelier-foliage-shadow-4')
    return mat
  }
  const m = {
    workStone: lit(closeup ? 0xf2e3d9 : 0xe2d8cb, stone, 0.69, closeup ? 0.041 : 0.005),
    plaster: lit(0xf1e8dc, stone, 0.84, 0.017),
    floor: lit(0xeadfce, stone, 0.79, 0.012),
    timber: lit(0xd9b58a, oak, 0.62, 0.005),
    driftwood: lit(0xcea87f, oak, 0.67, 0.009),
    dark: standard(0x694329, 0.72, { map: oak }),
    white: standard(0xf7f3eb),
    sage: standard(0x89927d, 0.68, { map: oak }),
    copper: standard(0xc49963, 0.26, { metalness: 0.84 }),
    bronze: standard(0x795437, 0.29, { metalness: 0.67 }),
    trim: standard(0xa39d89, 0.28, { metalness: 0.54 }),
    clay: lit(0xb86b4e, stone, 0.87, 0.048),
    bark: lit(0x674f3b, oak, 0.93, 0.18),
    earth: lit(0x593e2b, stone, 0.95, 0.34),
    pot: standard(0xece5d7, 0.26, { map: stone }),
    jade: standard(0x8ca499, 0.25, { map: stone }),
    porcelain: standard(0xf6f5ee, 0.18),
    gravel: standard(0xbab59f, 0.9, { map: stone, bumpMap: stone, bumpScale: 0.038 }),
    lake: standard(0x799ea4, 0.33, { metalness: 0.2 }),
    water: standard(0x779898, 0.08, { metalness: 0.35 }),
    contact: new T.MeshBasicMaterial({
      map: occlusion,
      transparent: true,
      opacity: 0.302,
      depthWrite: false,
    }),
    pane: standard(0xd7e4ed, 0.11, {
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      side: T.DoubleSide,
      metalness: 0.58,
    }),
    leaf: standard(0x70813c, 0.83, { side: T.DoubleSide }),
    wood: standard(0xbb8f60, 0.7, { map: oak }),
    beam: standard(0x7e5937, 0.68, { map: oak }),
    lamp: standard(0xfff1d8, 0.38, { emissive: 0xffc375, emissiveIntensity: 0.32 }),
  }
  m.pane.forceSinglePass = true
  return {
    m,
    uniforms,
    stone,
    oak,
    dispose() {
      for (const mat of Object.values(m)) mat.dispose()
      for (const tex of [stone, oak, occlusion, dapple]) tex.dispose()
    },
  }
}
