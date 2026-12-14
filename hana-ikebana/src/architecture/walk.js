// All measurements are metres, with the work surface at y = 0.
export const floorY = -0.78
export const roomStops = {
  table: { pos: [1.18, 0.78, 1.65], look: [-0.22, 0.24, 0] },
  garden: { pos: [-4.86, 0.78, 2.23], look: [-5.49, -0.045, 0.15] },
  rack: { pos: [0.83, 0.78, 2.1], look: [2.5, 0.49, 2.1] },
  vases: { pos: [0.64, 0.78, 0.89], look: [2.5, 0.76, 0.62] },
  sink: { pos: [1.36, 0.78, -0.8], look: [2.5, 0.15, -0.8] },
  display: { pos: [-0.6, 0.78, 1.82], look: [-0.6, 0.25, 3.28] },
  window: { pos: [-1.45, 0.78, 0.02], look: [-2.75, 0.56, 0.02] },
}

function push(point, xMin, xMax, zMin, zMax) {
  const { x, z } = point
  if (x <= xMin || x >= xMax || z <= zMin || z >= zMax) return
  const d = Math.min(x - xMin, xMax - x, z - zMin, zMax - z)
  if (d === x - xMin) point.x = xMin
  else if (d === xMax - x) point.x = xMax
  else if (d === z - zMin) point.z = zMin
  else point.z = zMax
}

export function collide(pos) {
  // Camera centre is always 16 cm clear of furniture and solid windows.
  pos.x = Math.min(2.56, Math.max(-8.01, pos.x))
  const indoors = pos.x > -2.75
  pos.z = indoors ? Math.min(3.41, Math.max(-1.36, pos.z)) : Math.min(4.31, Math.max(-2.61, pos.z))
  push(pos, -3.01, -2.47, -6, 1.06)
  push(pos, -3.01, -2.47, 2.54, 6)
  // Keep the same circulation space across themes, including the corner
  // occupied by the in-swinging casement and curtain of the arched hall.
  if (indoors) push(pos, -3.25, -1.33, -6, -0.976)
  push(pos, -1.21, 1.21, -0.685, 0.685)
  push(pos, 2.01, 3.8, -2, 3.03)
  push(pos, -1.63, 0.43, 2.795, 4.4)
  for (const z of [0.16, 3.4]) push(pos, -7.37, -3.54, z - 0.595, z + 0.595)
  for (const [x, z] of orchard) push(pos, x - 0.4, x + 0.4, z - 0.4, z + 0.4)
  return pos
}
export const orchard = [
  [-4.2, -1.95],
  [-6.4, -1.7],
  [-7.6, 0.15],
  [-7.65, 3.61],
]
