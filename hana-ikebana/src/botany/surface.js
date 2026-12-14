import {
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  ShaderChunk,
} from 'three'

// R relief, G pigment, B transmitted light, A roughness. Keep directions in
// UV space so veins turn with the folds, also on a grafted or moving petal.
const width = 512
const byte = (x) => Math.max(0, Math.min(255, Math.round(x * 255)))
function atlasData() {
  const px = new Uint8Array(width * width * 4)
  const { sin, cos, abs, exp, PI } = Math
  let seed = 56347
  for (let j = 0; j < width; j++)
    for (let i = 0; i < width; i++) {
      // Continue each field into the 6px gutter to avoid seams at mip transitions.
      const u = ((i % 256) - 6) / 243,
        v = ((j % 256) - 6) / 243
      const x = 2 * u - 1,
        a = abs(x),
        tile = (i >> 8) + (j >> 8) * 2
      seed = (seed * 16807) % 2147483647
      const noise = seed / 2147483647 - 0.5
      const f = x + 0.017 * sin(3 * x + v * 9) + 0.009 * sin(17 * x + 8 * v) + 0.0015 * sin(56 * v)
      const margin = exp(-110 * abs(Math.min(1 - v, (1 - a) * 0.5)))
      const bloom = sin(11 * f + 5 * v) * cos(18 * v - 7 * f)
      let relief,
        tone,
        thin = 0,
        roughness
      if (tile === 0) {
        // Long folds split into finer, wandering striae as the lamina fans out.
        const p = f * (0.83 + 0.17 * v) + 0.006 * sin(f * 49 - 2 * v)
        const vein = p * 29 + 0.49 * sin(9 * x + v * 2)
        const rib = exp(-abs(sin(vein)) * 5.6)
        const veinlets = exp(-abs(sin(vein * 2 + 2.1 * v + sin(f * 7))) * 5)
        const folds = sin(2 * vein) + 0.47 * cos(106 * p + sin(9 * v + f))
        const silk = sin(231 * p + 6 * v + 0.8 * sin(34 * f + v * 11))
        relief = 0.51 + 0.128 * folds + 0.13 * rib + 0.066 * veinlets + 0.036 * silk + 0.07 * noise
        tone =
          0.876 +
          0.044 * folds +
          0.042 * silk +
          0.052 * bloom -
          0.213 * rib -
          0.103 * veinlets +
          0.117 * margin +
          0.105 * noise
        thin = 0.824 + 0.081 * folds - 0.37 * rib - 0.16 * veinlets + 0.17 * margin
        roughness = 0.78 + 0.065 * bloom + 0.08 * noise
      } else if (tile === 1 || tile === 2) {
        // Alternating secondary veins turn towards the tip and taper away
        // from the midrib. Smaller vein islands follow their curvature.
        const bract = tile === 1
        const mid = exp(-a * (51 + 88 * v))
        const branch =
          PI *
          (v * (bract ? 5.6 : 7.35) -
            a * (0.98 + 0.72 * v) -
            0.21 * a * a +
            0.119 * sin(f * 7 + v * 11) +
            (x > 0 ? 0.37 : 0))
        const rib = exp(-abs(sin(branch)) * 6.1) * (1 - a * 0.62)
        const cell = sin(branch * 3.2 + sin(39 * f + 10 * v)) + cos(f * 36 + sin(v * 47 + f * 5))
        const network = exp(-abs(cell) * 8) * (0.64 + 0.36 * sin(4 * branch + 21 * f))
        const veins = mid + 0.73 * rib + 0.35 * network
        const base = 0.038 * sin(2 * branch) + 0.067 * bloom + 0.12 * noise
        relief = 0.41 + 0.35 * veins + base
        tone = (bract ? 0.86 - 0.45 * veins : 0.69 + 0.46 * veins) + base + 0.14 * margin
        thin = 0.76 - 0.43 * veins + 0.16 * margin + 0.06 * bloom
        roughness = (bract ? 0.75 : 0.57) + 0.09 * veins + 0.08 * noise
      } else {
        const ridge = sin(x * 44 + 2 * sin(v * 7 + x * 5)) + 0.45 * sin(x * 144 + 4 * v)
        const slit = exp(-abs(sin(19 * f + v * 5)) * 9) * (0.5 + 0.5 * sin(78 * v))
        relief = 0.51 + 0.114 * ridge - 0.16 * slit + 0.131 * noise
        tone = 0.81 + 0.084 * ridge + 0.08 * bloom - 0.21 * slit + 0.15 * noise
        roughness = 0.74 + 0.13 * noise
      }
      const index = 4 * (j * width + i)
      px[index] = byte(relief)
      px[index + 1] = byte(tone)
      px[index + 2] = byte(thin)
      px[index + 3] = byte(roughness)
    }
  return px
}

// Keep only 1 MiB of decoded CPU data when the last cut stem is removed.
let cachedPixels
function detailAtlas() {
  const map = new DataTexture((cachedPixels ??= atlasData()), width, width)
  map.name = 'Veins / petals · bracts · leaves · bark'
  map.generateMipmaps = true
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.anisotropy = 2
  map.needsUpdate = true
  return map
}

// Thin organic sheets transmit coloured diffuse light. A local, double-sided BRDF
// term keeps true night/day response without sorting dozens of transparent petals.
const clock = { value: 0 },
  air = { value: 0 }
export function updateBotany(time, wind) {
  clock.value = Number.isFinite(time) ? time : 0
  air.value = Number.isFinite(wind) ? Math.min(1, Math.max(0, wind)) : 0
}
function tissueMaterial() {
  const map = detailAtlas()
  const mat = new MeshStandardMaterial({
    name: 'Botanical tissue',
    vertexColors: true,
    side: DoubleSide,
    map,
    bumpMap: map,
    bumpScale: 0.92,
    roughness: 0.83,
  })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.botanyTime = clock
    shader.uniforms.botanyWind = air
    shader.vertexShader =
      `attribute float tissue, flutter;
      uniform float botanyTime, botanyWind;
      varying float vTissue;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTissue=tissue;
        float phase = dot(position,vec3(23.,9.,11.));
        float ripple = .64*sin(2.6*botanyTime+phase) + .36*sin(4.5*botanyTime+2.3*phase);
        transformed += (.0025*normal+vec3(.0015,.0008,0.))*ripple*flutter*botanyWind;`,
      )
    const light = ShaderChunk.lights_physical_pars_fragment.replace(
      'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',
      `float trans = max(0.0, -dot(geometryNormal, directLight.direction));
       float facing = saturate(-dot(geometryViewDir, directLight.direction));
       float forwardLobe = .81 + .48 * facing * facing;
       float rim = pow(1.0 - saturate(abs(dot(geometryViewDir, geometryNormal))), 3.0);
       vec3 scattered = directLight.color * tissueTransmission * (trans * forwardLobe + .045 + .32 * rim);
       reflectedLight.directDiffuse += (irradiance + scattered) * diffuseBRDF * ( 1.0 - F );`,
    )
    shader.fragmentShader =
      'varying float vTissue;\nvec3 tissueTransmission;\n' +
      shader.fragmentShader
        .replace('#include <lights_physical_pars_fragment>', light)
        .replace(
          '#include <map_fragment>',
          `
          vec4 detail = texture2D(map, vMapUv);
          float sheet = smoothstep(.1, .34, vTissue);
          float pigment = mix(.96, detail.g, sheet + (1. - sheet) * .64);
          diffuseColor.rgb *= pigment;
        `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
          #include <roughnessmap_fragment>
          roughnessFactor = mix(.87, detail.a, max(sheet, .58));
          // Backlighting carries a stronger colour cast than surface reflection.
          tissueTransmission = vTissue * detail.b *
            mix(vec3(.75), vec3(1.25), sqrt(saturate(diffuseColor.rgb)));
        `,
        )
  }
  mat.customProgramCacheKey = () => 'shihua-tissue-veins-r187'
  return mat
}

let owners = 0,
  shared = null
export function acquireSurface() {
  if (!shared) shared = tissueMaterial()
  owners++
  return shared
}
export function releaseSurface() {
  if (--owners === 0) {
    shared.map.dispose()
    shared.dispose()
    shared = null
  }
}
