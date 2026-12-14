import * as T from 'three'
import { box, turn, contact, group, batch, rod, pickBox, pickVolume } from './geometry.js'
import { floorY } from './walk.js'

const spherePot = [
  [0, 0],
  [0.061, 0],
  [0.061, 0.009],
  [0.08, 0.029],
  [0.101, 0.088],
  [0.096, 0.135],
  [0.084, 0.161],
  [0.049, 0.193],
  [0.044, 0.211],
  [0.049, 0.219],
  [0.043, 0.22],
  [0.038, 0.207],
  [0.04, 0.19],
  [0.083, 0.147],
  [0.088, 0.052],
  [0.05, 0.01],
  [0, 0.01],
]
const tallPot = [
  [0, 0],
  [0.071, 0],
  [0.071, 0.011],
  [0.093, 0.074],
  [0.088, 0.134],
  [0.075, 0.18],
  [0.037, 0.218],
  [0.029, 0.291],
  [0.034, 0.309],
  [0.03, 0.309],
  [0.024, 0.3],
  [0.023, 0.244],
  [0.049, 0.19],
  [0.068, 0.06],
  [0.04, 0.01],
  [0, 0.01],
]
const bowl = [
  [0, 0],
  [0.112, 0],
  [0.12, 0.008],
  [0.152, 0.026],
  [0.164, 0.063],
  [0.164, 0.092],
  [0.158, 0.094],
  [0.15, 0.058],
  [0.135, 0.033],
  [0.109, 0.019],
  [0, 0.019],
]
const bucket = [
  [0, 0],
  [0.086, 0],
  [0.09, 0.004],
  [0.118, 0.274],
  [0.123, 0.28],
  [0.123, 0.287],
  [0.118, 0.288],
  [0.115, 0.28],
  [0.084, 0.017],
  [0, 0.017],
]

function cabinet(host, m, w, high) {
  box(host, m.timber, w, 0.052, 0.5, 0, high - 0.026, 0, 0.005)
  box(host, m.wood, w - 0.05, high - floorY - 0.127, 0.451, 0, (high + floorY) / 2 + 0.012, -0.015, 0.007)
  for (const s of [-1, 1]) {
    const x = ((w - 0.061) * s) / 4
    box(
      host,
      m.timber,
      w / 2 - 0.044,
      high - floorY - 0.155,
      0.026,
      x,
      (high + floorY) / 2 + 0.012,
      0.224,
      0.004,
    )
    for (const hy of [high - 0.127, floorY + 0.157])
      box(host, m.wood, w / 2 - 0.12, 0.015, 0.012, x, hy, 0.236, 0.003)
    for (const dx of [w * 0.25 - 0.062, 0.062 - w * 0.25])
      box(
        host,
        m.wood,
        0.014,
        high - floorY - 0.282,
        0.012,
        x + dx,
        (high + floorY) / 2 + 0.015,
        0.236,
        0.003,
      )
    turn(
      host,
      m.bronze,
      [
        [0, 0],
        [0.013, 0],
        [0.011, 0.023],
        [0.025, 0.031],
        [0.025, 0.038],
        [0, 0.043],
      ],
      s * 0.065,
      high - 0.18,
      0.239,
      18,
    ).rotation.x = Math.PI / 2
  }
  box(host, m.dark, w - 0.083, 0.099, 0.413, 0, floorY + 0.043, 0, 0.001)
  contact(host, m, 0, floorY, 0, w * 1.78, 1.34)
}

export function furnishings(parent, m, targets, flower) {
  const anchor = (name, label, z) => {
    const node = group(parent, name, 2.465, 0, z)
    node.rotation.y = -Math.PI * 0.5
    targets.push({ object: node, action: name, label })
    return node
  }
  const sink = anchor('sink', '取水', -0.797)
  cabinet(sink, m, 1.218, 0.071)
  box(sink, m.workStone, 1.213, 0.024, 0.517, 0, 0.083, 0, 0.006)
  box(sink, m.workStone, 1.191, 0.12, 0.046, 0, 0.148, -0.214, 0.005)
  turn(
    sink,
    m.porcelain,
    [
      [0, 0],
      [0.15, 0],
      [0.164, 0.011],
      [0.18, 0.03],
      [0.198, 0.09],
      [0.198, 0.113],
      [0.188, 0.113],
      [0.182, 0.084],
      [0.165, 0.038],
      [0.144, 0.028],
      [0, 0.027],
    ],
    0,
    0.096,
    0.039,
    48,
  ).scale.x = 1.41
  turn(
    sink,
    m.water,
    [
      [0.16, 0],
      [0, 0.001],
    ],
    0,
    0.142,
    0.039,
    48,
  ).scale.x = 1.41
  rod(
    sink,
    m.copper,
    [
      [0, 0.194, -0.185],
      [0, 0.348, -0.185],
      [0, 0.49, -0.163],
      [0, 0.527, -0.076],
      [0, 0.47, 0.032],
      [0, 0.409, 0.037],
    ],
    0.018,
  )
  turn(
    sink,
    m.bronze,
    [
      [0, 0],
      [0.035, 0],
      [0.034, 0.025],
      [0.018, 0.053],
    ],
    0,
    0.194,
    -0.185,
  )
  turn(
    sink,
    m.bronze,
    [
      [0, 0],
      [0.023, 0],
      [0.023, 0.034],
      [0, 0.034],
    ],
    0,
    0.393,
    0.037,
  )
  rod(
    sink,
    m.bronze,
    [
      [0.013, 0.246, -0.184],
      [0.05, 0.246, -0.184],
      [0.146, 0.302, -0.184],
    ],
    0.011,
  )
  turn(sink, m.jade, spherePot, 0.44, 0.095, 0.02, 32).scale.setScalar(0.8)
  batch(sink)

  const vases = anchor('vases', '挑选花器', 0.576)
  cabinet(vases, m, 1.39, 0.072)
  for (const side of [-1, 1]) box(vases, m.wood, 0.043, 1.393, 0.364, 0.655 * side, 0.774, -0.04, 0.005)
  const vesselTypes = [
    [bowl, tallPot, spherePot],
    [spherePot, bowl, tallPot],
    [tallPot, spherePot, bowl],
  ]
  for (let row = 0; row < 3; row++) {
    const h = 0.074 + row * 0.45
    box(vases, m.wood, 1.34, 0.034, 0.401, 0, h + 0.017, -0.01, 0.005)
    vesselTypes[row].forEach((profile, col) => {
      const x = (col - 1) * 0.399,
        y = h + 0.034
      const pot = turn(vases, [m.jade, m.pot, m.clay][(col + 2 * row) % 3], profile, x, y, 0)
      pot.scale.setScalar(1 + Math.sin(col + row * 4) * 0.15)
      if (profile === bowl) pot.scale.z = 0.733
      contact(vases, m, x, y, 0, 0.45, 0.365)
    })
  }
  box(vases, m.timber, 1.393, 0.055, 0.419, 0, 1.475, -0.013, 0.005)
  batch(vases)
  pickBox(vases, 1.34, 0.4, 0.074, 1.475)

  const rack = anchor('rack', '花材架', 2.073)
  cabinet(rack, m, 1.46, 0.072)
  for (let row = 0; row < 2; row++) {
    const y = 0.073 + row * 0.265
    if (row === 1) box(rack, m.timber, 1.442, 0.268, 0.212, 0, 0.208, -0.128, 0.004)
    for (let col = 0; col < 4; col++) {
      const x = (col - 1.5) * 0.331,
        z = 0.118 - row * 0.243
      turn(rack, row === 0 ? m.pot : m.trim, bucket, x, y, z, 22)
      contact(rack, m, x, y, z, 0.36, 0.25)
      const kinds = row
        ? ['bougainvillea', 'delphinium', 'eucalyptus', 'orchid']
        : ['poppy', 'peony', 'tulip', 'rose']
      for (let i = -1; i < 2; i++) {
        const stem = flower({
          kind: kinds[col],
          seed: 2519 + row * 11 + col * 3 + i,
          x: i * 0.094,
          y: 0.426 + 0.068 * Math.cos(i * 2 + col),
          z: i * 0.03,
          turn: 0.35 * i,
          scale: 0.92,
        })
        stem.position.set(x, y + 0.116, z)
        rack.add(stem)
      }
    }
  }
  batch(rack)
  pickBox(rack, 1.41, 0.47, 0.073, 0.98)

  const display = group(parent, 'display', -0.6, 0, 3.28)
  display.rotation.y = Math.PI
  cabinet(display, m, 1.638, 0.027)
  box(display, m.workStone, 1.638, 0.023, 0.632, 0, 0.0385, 0, 0.005)
  for (const sign of [-1, 1]) {
    const x = sign * 0.718
    turn(
      display,
      m.bronze,
      [
        [0, 0],
        [0.055, 0],
        [0.052, 0.011],
        [0.018, 0.036],
        [0.018, 0.16],
        [0.044, 0.183],
        [0.044, 0.197],
        [0.026, 0.201],
        [0, 0.201],
      ],
      x,
      0.05,
      -0.121,
      24,
    )
    turn(
      display,
      m.porcelain,
      [
        [0.026, 0],
        [0.026, 0.136],
        [0.02, 0.134],
        [0, 0.135],
      ],
      x,
      0.251,
      -0.121,
      20,
    )
    turn(
      display,
      m.lamp,
      [
        [0, 0],
        [0.009, 0.008],
        [0.01, 0.018],
        [0, 0.044],
      ],
      x,
      0.385,
      -0.121,
      12,
    )
    contact(display, m, x, 0.05, -0.121, 0.23, 0.2)
  }
  batch(display)
  pickVolume(display, 0.38, 0.05, 0.726)
  targets.push({ object: display, action: 'display', label: '摆放花作' })
  return new T.Vector3(-0.6, 0.05, 3.28)
}
