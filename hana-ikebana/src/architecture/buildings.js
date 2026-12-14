import * as T from 'three'
import { box, group, batch, contact, surface, pane, turn, rod, pickBox, pickVolume } from './geometry.js'
import { floorY as f } from './walk.js'

function workbench(parent, theme, m) {
  const stone = theme === 'glass'
  const table = group(parent, 'workbench')
  const top = stone ? m.workStone : theme === 'arch' ? m.driftwood : m.timber
  box(table, top, 2.1, 0.072, 1.05, 0, -0.036, 0, 0.006, true)
  const beneath = group(table, 'footwork')
  contact(beneath, m, 0, f, 0, 3.35, 1.65)
  for (const side of [-1, 1]) {
    if (stone) {
      box(beneath, m.workStone, 0.102, 0.709, 0.816, side * 0.764, -0.425, 0, 0.005, true)
      box(beneath, m.trim, 0.092, 0.014, 0.8, side * 0.764, f + 0.007, 0, 0.002)
      contact(beneath, m, side * 0.764, f, 0, 0.43, 1.86)
    } else if (theme === 'court') {
      box(beneath, top, 0.15, 0.065, 0.96, side * 0.778, -0.104, 0, 0.004)
      box(beneath, top, 0.114, 0.071, 0.91, side * 0.806, -0.573, 0, 0.003)
      for (const z of [-0.36, 0.36]) {
        const leg = box(beneath, top, 0.086, 0.73, 0.102, side * 0.8, -0.415, z, 0.003, true)
        leg.rotation.z = side * 0.054
        box(beneath, m.beam, 0.124, 0.04, 0.04, side * 0.804, -0.573, z, 0.003)
        contact(beneath, m, side * 0.811, f, z, 0.34, 0.34)
      }
    } else {
      for (const z of [-0.406, 0.406]) {
        turn(
          beneath,
          top,
          [
            [0, 0],
            [0.044, 0],
            [0.043, 0.016],
            [0.035, 0.024],
            [0.042, 0.047],
            [0.041, 0.068],
            [0.029, 0.092],
            [0.035, 0.372],
            [0.046, 0.421],
            [0.038, 0.451],
            [0.038, 0.46],
            [0.055, 0.472],
            [0.05, 0.49],
            [0.042, 0.51],
            [0.057, 0.604],
          ],
          side * 0.902,
          f,
          z,
          20,
          true,
        )
        box(beneath, top, 0.112, 0.132, 0.112, side * 0.902, -0.138, z, 0.004)
        contact(beneath, m, side * 0.902, f, z, 0.35, 0.31)
      }
      box(beneath, top, 0.076, 0.128, 0.704, side * 0.91, -0.14, 0, 0.002)
    }
  }
  if (theme === 'arch') {
    for (const z of [-0.407, 0.407]) box(beneath, top, 1.687, 0.13, 0.085, 0, -0.141, z, 0.002)
    box(beneath, m.dark, 0.552, 0.1, 0.012, 0, -0.137, 0.45, 0.002)
    box(beneath, top, 0.546, 0.094, 0.015, 0, -0.137, 0.453, 0.003)
    const knob = turn(
      beneath,
      m.bronze,
      [
        [0, 0],
        [0.018, 0],
        [0.019, 0.007],
        [0.008, 0.013],
        [0.016, 0.022],
        [0.016, 0.03],
        [0, 0.033],
      ],
      0,
      -0.138,
      0.459,
      18,
    )
    knob.rotation.x = Math.PI / 2
  }
  batch(beneath)
  pickVolume(table, 0.4, 0, 0.78)
  return table
}

function fabric(parent, mat, x, y, z, w, h, amplitude, folds) {
  const geo = new T.PlaneGeometry(w, h, Math.ceil(w * 32) + 40, 14)
  const pos = geo.attributes.position,
    uv = geo.attributes.uv
  const phase = x * 2 + z
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i),
      v = uv.getY(i)
    const p = u * folds * Math.PI * 2 + phase + 0.56 * Math.sin(6 * u + v)
    const wave = Math.sin(p) * 0.59 + Math.sin(2 * p + 0.3) * 0.12 + 0.23 * Math.sin(p * 1.66)
    pos.setXYZ(
      i,
      pos.getX(i) + amplitude * (0.5 - v) * Math.cos(u * 6),
      pos.getY(i) + amplitude * 0.14 * Math.sin(u * 17) * (1 - v),
      wave * amplitude * (1 + v * 0.3),
    )
  }
  geo.computeVertexNormals()
  return surface(parent, geo, mat, x, y, z)
}

function gallery(room, m, cloth) {
  // A milky diffusion wall behind the arrangement keeps the negative space
  // clean. The clear corner and glass skylights frame the garden.
  box(room, m.white, 4.44, 3.5, 0.07, 0.49, 0.97, -1.69)
  box(room, m.white, 0.064, 3.5, 5.34, 2.78, 0.97, 1)
  box(room, m.white, 5.5, 3.5, 0.06, 0, 0.97, 3.68)
  for (const z of [-1.63, 3.62]) {
    box(room, m.trim, 5.53, 0.064, 0.065, 0, 2.69, z, 0.005)
    box(room, m.trim, 5.5, 0.05, 0.03, 0, f + 0.025, z)
  }
  for (const x of [-2.73, -1.78, 2.73]) box(room, m.trim, 0.04, 3.51, 0.045, x, 0.97, -1.64)
  for (let i = 0; i <= 4; i++) box(room, m.trim, 0.043, 0.055, 5.26, (i - 2) * 1.36, 2.7, 1, 0.004)
  for (let i = 1; i < 4; i++) box(room, m.trim, 5.5, 0.028, 0.045, 0, 2.707, -1.65 + i * 1.325)
  pane(room, m.pane, 5.5, 5.3, 0, 2.735, 1, 0, Math.PI / 2)
  pane(room, m.pane, 1, 3.5, -2.25, 0.97, -1.648)
  for (const z of [0.81, 2.8, 3.61]) {
    box(room, m.trim, 0.042, 3.5, 0.044, -2.727, 0.97, z, 0.003)
  }
  pane(room, m.pane, 0.84, 3.48, -2.73, 0.97, 3.225, Math.PI / 2)
  pane(room, m.pane, 1.97, 0.58, -2.73, 2.43, 1.79, Math.PI / 2)
  pane(room, m.pane, 2.43, 0.68, -2.73, 2.386, -0.42, Math.PI / 2)
  box(room, m.trim, 0.055, 0.044, 1.98, -2.73, 2.16, 1.79, 0.003)
  const veil = fabric(room, cloth, 0.45, 0.99, -1.565, 4.55, 3.45, 0.012, 14)
  veil.name = 'diffusing veil'
  box(room, m.trim, 0.055, 0.035, 5.26, -2.695, f + 0.016, 1)
  return fabric(room, cloth, -2.098, 0.992, -1.494, 0.68, 3.44, 0.115, 6)
}

function court(room, m, cloth) {
  box(room, m.plaster, 5.6, 3.5, 0.1, 0, 0.97, -1.692)
  box(room, m.plaster, 0.09, 3.5, 5.32, 2.79, 0.97, 1)
  box(room, m.plaster, 5.5, 3.5, 0.1, 0, 0.97, 3.693)
  box(room, m.wood, 5.55, 0.1, 5.37, 0, 2.76, 1)
  box(room, m.beam, 5.56, 0.124, 0.132, 0, 2.149, -1.548, 0.004)
  box(room, m.lamp, 4.05, 0.036, 0.055, -0.74, 2.076, -1.57)
  for (let i = 0; i < 6; i++) box(room, m.beam, 5.5, 0.112, 0.083, 0, 2.623, i - 1.57, 0.004)
  for (const z of [-1.58, 3.58]) {
    box(room, m.beam, 5.5, 0.112, 0.067, 0, -0.732, z, 0.005)
    for (const x of [-2.68, 2.68, 1.546]) box(room, m.beam, 0.116, 3.5, 0.126, x, 0.97, z, 0.003)
  }
  box(room, m.beam, 0.151, 0.172, 5.35, -2.694, 1.991, 1, 0.004)
  for (const z of [0.8, 2.82]) box(room, m.beam, 0.101, 3.5, 0.113, -2.694, 0.97, z, 0.003)
  box(room, m.white, 0.078, 0.645, 5.35, -2.729, 2.396, 1)
  box(room, m.white, 0.052, 2.8, 0.825, -2.745, 0.559, 3.247)
  box(room, m.beam, 0.082, 0.035, 5.27, -2.693, f + 0.014, 1)
  // Translucent paper panels stay at the edge of the work area.
  box(room, m.white, 1, 2.775, 0.014, 2.108, 0.683, -1.563)
  for (let i = 0; i <= 4; i++) box(room, m.dark, 0.019, 2.76, 0.024, 1.612 + i * 0.25, 0.683, -1.544)
  for (let j = 0; j <= 12; j++) box(room, m.dark, 1, 0.018, 0.026, 2.108, -0.683 + j * 0.225, -1.543)
  return fabric(room, cloth, -2.61, 0.615, 2.944, 0.21, 2.76, 0.036, 3)
}

function archOpening(room, x, r, m) {
  // Negative space of the semicircular opening carved into the thick wall.
  const center = 1.354
  const spandrel = new T.Shape()
  spandrel.moveTo(-r, center)
  spandrel.absarc(0, center, r, Math.PI, 0, true)
  spandrel.lineTo(r, 2.73)
  spandrel.lineTo(-r, 2.73)
  spandrel.closePath()
  surface(
    room,
    new T.ExtrudeGeometry(spandrel, { depth: 0.28, bevelEnabled: false, curveSegments: 28 }),
    m.plaster,
    x,
    0,
    -1.9,
  )
  const rim = new T.TorusGeometry(r - 0.024, 0.024, 8, 44, Math.PI)
  surface(room, rim, m.sage, x, center, -1.781)
  for (const side of [-1, 1]) box(room, m.sage, 0.043, 2.15, 0.051, x + side * (r - 0.024), 0.29, -1.78)
  box(room, m.sage, 2 * r, 0.052, 0.05, x, center, -1.78)
  box(room, m.sage, 0.036, r, 0.05, x, center + r / 2, -1.78)
  pane(room, m.pane, 2 * r, 2.35 + r, x, 0.233 + r / 2, -1.798)
  const casement = group(room, 'open casement', x + r, 0.288, -1.614)
  casement.rotation.y = 1.02
  for (const dx of [-r, 0]) box(casement, m.sage, 0.048, 2.112, 0.048, dx, 0, 0, 0.004)
  for (const y of [-1.03, -0.41, 0.33, 1.03]) box(casement, m.sage, r, 0.032, 0.043, -r * 0.5, y, 0)
  pane(casement, m.pane, r, 2.077, -r * 0.5, 0, 0)
  for (const y of [-0.82, 0.83])
    rod(
      casement,
      m.copper,
      [
        [0, y - 0.052, 0],
        [0, y + 0.052, 0],
      ],
      0.015,
    )
  rod(
    casement,
    m.bronze,
    [
      [-r + 0.035, -0.234, 0.03],
      [-r + 0.035, -0.234, 0.081],
      [-r + 0.035, -0.33, 0.078],
    ],
    0.013,
  )
  batch(casement)
}
function provence(room, m, cloth) {
  box(room, m.plaster, 3.075, 3.5, 0.28, 0, 0.97, -1.76)
  box(room, m.plaster, 0.28, 3.5, 5.5, 2.887, 0.97, 1)
  box(room, m.plaster, 5.5, 3.5, 0.25, 0, 0.97, 3.773)
  box(room, m.plaster, 5.7, 0.11, 5.36, 0, 2.776, 1)
  for (const sign of [-1, 1]) {
    box(room, m.plaster, 0.119, 3.5, 0.28, sign * 2.686, 0.97, -1.76)
    archOpening(room, sign * 2.082, 0.545, m)
  }
  for (const z of [-1.57, 0.76, 2.839]) box(room, m.plaster, 0.235, 3.5, 0.168, -2.86, 0.97, z, 0.005)
  box(room, m.plaster, 0.235, 0.658, 5.31, -2.861, 2.395, 1)
  box(room, m.plaster, 0.235, 2.88, 0.861, -2.86, 0.62, 3.21)
  rod(
    room,
    m.bronze,
    [
      [-2.67, 2.38, -1.4],
      [-1.21, 2.38, -1.4],
    ],
    0.014,
  )
  return fabric(room, cloth, -2.409, 0.81, -1.37, 0.497, 3.16, 0.123, 5)
}

function boards(room, m, theme) {
  const count = theme === 'court' ? 18 : 6
  const spacing = 5.3 / count
  box(room, theme === 'court' ? m.beam : m.floor, 5.5, 0.07, 5.3, 0, f - 0.066, 1)
  for (let i = 0; i < count; i++) {
    const tile = box(
      room,
      theme === 'court' ? m.timber : m.floor,
      5.49,
      0.052,
      spacing - 0.002,
      0,
      f - 0.026,
      -1.65 + (i + 0.5) * spacing,
      0.003,
    )
    const uv = tile.geometry.attributes.uv
    for (let k = 0; k < uv.count; k++)
      uv.setXY(k, uv.getX(k) * 2 + i * 0.278, uv.getY(k) * spacing * 0.78 + i * 0.417)
  }
}

export function buildings(parent, kit, targets) {
  const { m } = kit
  const cloth = new T.MeshStandardMaterial({
    color: 0xfffcf8,
    side: T.DoubleSide,
    roughness: 0.98,
    emissive: 0xfff9ef,
    emissiveIntensity: 0.16,
    transparent: true,
    opacity: 0.925,
    depthWrite: false,
  })
  cloth.color.setHex(0xe1d9cd)
  cloth.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, kit.uniforms)
    s.vertexShader =
      'varying vec2 fold;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfold=uv;')
    s.fragmentShader =
      'uniform sampler2D foliageMap; uniform float shadowClock,leafStrength,passage,air; varying vec2 fold;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      float edgeShade=1.-smoothstep(.0,.23,fold.x);
      float foldPhase=fold.x*79.+cos(fold.y*3.+fold.x*11.)*.72;
      float gather=.032*cos(foldPhase)+.022*cos(foldPhase*1.98);
      float gradient=1.08-.38*smoothstep(.16,.93,fold.x)+.19*fold.y;
      float movement=.02*air*sin(shadowClock*.72+fold.y*9.);
      float patterned=texture2D(foliageMap,fold*vec2(1.43,1.19)+vec2(passage+movement,-movement)).r;
      float dapple=patterned*leafStrength*(.12+.26*(1.-smoothstep(.05,.56,fold.x)));
      outgoingLight*=clamp(gradient-gather-.07*edgeShade-dapple,.46,1.25);
      #include <opaque_fragment>`,
      )
  }
  cloth.customProgramCacheKey = () => 'atelier-window-voile'
  cloth.forceSinglePass = true
  const themes = {}
  const tableTarget = { action: 'table', label: '回到工作台' }
  targets.push(tableTarget)
  for (const [name, build] of Object.entries({ glass: gallery, court, arch: provence })) {
    const wing = group(parent, name)
    const fixed = group(wing, 'walls')
    boards(fixed, m, name)
    const curtain = build(fixed, m, cloth)
    wing.attach(curtain)
    const table = workbench(wing, name, m)
    batch(fixed)
    themes[name] = { wing, table, curtain, rest: curtain.position.z }
  }
  const win = group(parent, 'garden window', -2.704, 0.597, -0.42)
  win.rotation.y = Math.PI / 2
  const slider = group(win, 'sliding sash')
  const panes = []
  for (const [s, dx] of [
    [win, 0.558],
    [slider, -0.558],
  ]) {
    const dz = s === win ? -0.029 : 0.028
    panes.push(pane(s, m.pane, 1.108, 2.627, dx, 0, dz))
    for (const y of [-1.322, 1.322]) box(s, m.trim, 1.136, 0.037, 0.038, dx, y, dz)
    for (const x of [-0.55, 0.55]) box(s, m.trim, 0.032, 2.659, 0.039, dx + x, 0, dz)
  }
  for (const sign of [-1, 1]) box(win, m.trim, 0.104, 2.84, 0.074, 1.166 * sign, 0.039, 0, 0.004)
  box(win, m.trim, 2.31, 0.132, 0.068, 0, 1.411, 0, 0.003)
  box(win, m.trim, 2.37, 0.05, 0.072, 0, -1.352, 0, 0.003)
  rod(
    slider,
    m.bronze,
    [
      [-1.103, -0.39, 0.045],
      [-1.103, -0.36, 0.114],
      [-1.103, -0.1, 0.114],
      [-1.103, -0.07, 0.045],
    ],
    0.015,
  )
  batch(slider)
  batch(win)
  pickBox(win, 2.24, 0.06, -1.33, 1.33)
  targets.push({ object: win, action: 'window', label: '推拉窗扇' })
  const phase = group(parent, 'daytime lamp', -0.6, 2.692, 2.75)
  rod(
    phase,
    m.bronze,
    [
      [0, -0.444, 0],
      [0, 0, 0],
    ],
    0.007,
  )
  turn(
    phase,
    m.copper,
    [
      [0.124, -0.46],
      [0.128, -0.459],
      [0.121, -0.434],
      [0.05, -0.38],
      [0.011, -0.357],
    ],
    0,
    0,
    0,
    32,
  )
  turn(
    phase,
    m.lamp,
    [
      [0, -0.537],
      [0.05, -0.512],
      [0.059, -0.461],
      [0.04, -0.43],
      [0, -0.416],
    ],
    0,
    0,
    0,
    24,
  )
  let current
  function updateRoom(settings, t, dt, sun) {
    const theme = settings.theme in themes ? settings.theme : 'glass'
    if (theme !== current) {
      for (const [name, part] of Object.entries(themes)) part.wing.visible = name === theme
      tableTarget.object = themes[theme].table
      current = theme
    }
    const { curtain, rest } = themes[theme]
    const breeze = settings.wind * (settings.windowOpen ? 1 : 0.34)
    curtain.position.z = rest + breeze * 0.113 * (0.54 + 0.44 * Math.sin(1.33 * t))
    curtain.rotation.x = -breeze * (0.035 + 0.031 * Math.cos(t * 1.32))
    cloth.emissiveIntensity = 0.016 + sun * 0.112
    slider.position.x = T.MathUtils.damp(slider.position.x, settings.windowOpen ? 1.096 : 0, 4, dt)
  }
  return { panes, updateRoom }
}
