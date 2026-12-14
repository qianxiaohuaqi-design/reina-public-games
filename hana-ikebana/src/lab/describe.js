// Rotation-insensitive features on the selected region. Most weight goes to
// chromaticity, followed by silhouette occupancy, contour and value variation.
export function describe({ width: w, data: d }, mask, info) {
  const {
    x,
    y,
    w: rw,
    h: rh,
    total,
    rgb: [r, g, b],
  } = info
  let light = 0,
    light2 = 0,
    edge = 0,
    core = 0,
    saturated = 0
  const step = Math.max(1, Math.round(Math.max(rw, rh) / 96))
  const scale = Math.max(32, r + g + b)
  for (let j = y; j < y + rh; j++)
    for (let k = x; k < x + rw; k++) {
      const i = j * w + k
      if (mask[i] < 90) continue
      const r0 = d[i * 4],
        g0 = d[i * 4 + 1],
        b0 = d[i * 4 + 2]
      const y0 = (r0 + 2 * g0 + b0) / 4
      light += y0
      light2 += y0 * y0
      if (r0 > b0 + 48 && g0 > b0 + 36) core++
      if (Math.max(r0, g0, b0) - Math.min(r0, g0, b0) > 75) saturated++
      if (k + step >= x + rw || j + step >= y + rh || mask[i + step] < 90 || mask[i + step * w] < 90) edge++
    }
  const value = light / total,
    variance = Math.max(0, light2 / total - value ** 2)
  return [
    ((r - g) / scale) * 2.6,
    ((b - g) / scale) * 2.6,
    value / 390,
    Math.sqrt(variance) / 155,
    (total / (rw * rh)) * 0.9,
    (Math.min(rw, rh) / Math.max(rw, rh)) * 0.58,
    Math.min(1, (edge / total) * 2) * 0.5,
    (core / total) * 0.42,
    (saturated / total) * 0.3,
  ]
}
