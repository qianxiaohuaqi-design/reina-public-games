// Single-click foreground extraction. Everything, including model fitting, runs locally.
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
export function chooseSeed({ width: w, height: h, data: d }, box = { x: 0, y: 0, w, h }) {
  let result,
    best = -Infinity
  const stride = Math.max(1, Math.round(Math.min(box.w, box.h) / 76))
  for (let y = box.y; y < box.y + box.h; y += stride)
    for (let x = box.x; x < box.x + box.w; x += stride) {
      const i = (y * w + x) * 4,
        r = d[i],
        g = d[i + 1],
        b = d[i + 2]
      const distance = ((x - box.x) / box.w - 0.5) ** 2 + ((y - box.y) / box.h - 0.5) ** 2
      const score =
        Math.max(r - g, (b - g) * 0.84, (r + g + b) / 3 - 118) +
        r * 0.12 -
        565 * distance +
        d[i + 3] -
        255 +
        Math.max(0, Math.min(r, b) - g) * 0.52
      if (score > best) {
        best = score
        result = { x, y }
      }
    }
  return result
}

// Seeded farthest-point k-means; hard-EM estimate of Gaussian mixture with
// per-channel variance floors to tolerate changes of illumination across petals.
function train(rows, k, muted) {
  const means = [rows[0]]
  for (let i = 1; i < k; i++) {
    let maxDist = 12 ** 2,
      candidate
    for (const [r, b, l] of rows) {
      let nearest = Infinity
      for (const a of means) nearest = Math.min(nearest, (r - a[0]) ** 2 + (b - a[1]) ** 2 + (l - a[2]) ** 2)
      if (nearest > maxDist) {
        candidate = [r, b, l]
        maxDist = nearest
      }
    }
    if (!candidate) break
    means.push(candidate)
  }
  let sums
  for (let iter = 0; iter < 5; iter++) {
    sums = means.map(() => [0, 0, 0, 0, 0, 0, 0])
    for (const [r, b, l] of rows) {
      let nearest = Infinity,
        n = 0
      for (let j = 0; j < means.length; j++) {
        const a = means[j],
          d = (r - a[0]) ** 2 + (b - a[1]) ** 2 + (l - a[2]) ** 2
        if (d < nearest) {
          nearest = d
          n = j
        }
      }
      const t = sums[n]
      t[0] += r
      t[1] += b
      t[2] += l
      t[3] += r * r
      t[4] += b * b
      t[5] += l * l
      t[6]++
    }
    for (let i = 0; i < sums.length; i++)
      if (sums[i][6]) means[i] = sums[i].slice(0, 3).map((s) => s / sums[i][6])
  }
  const models = []
  for (let i = 0; i < means.length; i++) {
    const t = sums[i],
      n = t[6]
    if (!n) continue
    const [r, b, l] = means[i]
    const chroma = muted ? 11 : 29,
      light = muted ? 7 : 28
    const vr = chroma ** 2 + t[3] / n - r * r,
      vb = chroma ** 2 + t[4] / n - b * b,
      vl = light ** 2 + t[5] / n - l * l
    models.push({
      r,
      b,
      l,
      sr: 1 / vr,
      sb: 1 / vb,
      sl: 1 / vl,
      bias: Math.log(vr * vb * vl) - 1.7 * Math.log(n / rows.length),
    })
  }
  return models
}
function cost(models, r, b, l) {
  let best = Infinity
  for (let i = 0; i < models.length; i++) {
    const m = models[i]
    best = Math.min(best, (r - m.r) ** 2 * m.sr + (b - m.b) ** 2 * m.sb + (l - m.l) ** 2 * m.sl + m.bias)
  }
  return best
}

export function isolate({ width: w, height: h, data: d }, seed, strength = 50, box = { x: 0, y: 0, w, h }) {
  const x0 = box.x,
    y0 = box.y,
    x1 = x0 + box.w,
    y1 = y0 + box.h
  const sx = clamp(Math.round(seed.x), x0, x1 - 1),
    sy = clamp(Math.round(seed.y), y0, y1 - 1)
  const size = Math.min(box.w, box.h),
    reach = Math.max(1, Math.round(size * 0.075))
  const center = sy * w + sx,
    fg = [],
    bg = []
  const sample = (x, y, list) => {
    const i = (y * w + x) * 4,
      r = d[i],
      g = d[i + 1],
      b = d[i + 2]
    list.push([r - g, b - g, (r + g * 2 + b) * 0.145])
  }
  sample(sx, sy, fg)
  const gap = Math.max(1, Math.ceil(Math.max(box.w, box.h) / 40))
  for (let y = y0; y < y1; y += gap)
    for (let x = x0; x < x1; x += gap) {
      if ((x - sx) ** 2 + (y - sy) ** 2 < (size * 0.22) ** 2) continue
      if (x - x0 >= gap && x1 - x > gap && y - y0 >= gap && y1 - y > gap && (x - x0 + (y - y0)) % (4 * gap))
        continue
      sample(x, y, bg)
    }
  if (!bg.length) bg.push(fg[0])
  const muted = Math.hypot(fg[0][0], fg[0][1]) < 43
  const other = train(bg, 6, muted)
  const step = Math.max(1, Math.ceil(size / 225))
  for (let y = Math.max(y0, sy - reach); y < Math.min(y1, sy + reach); y += step) {
    for (let x = Math.max(x0, sx - reach); x < Math.min(x1, sx + reach); x += step) {
      if ((x - sx) ** 2 + (y - sy) ** 2 > reach * reach) continue
      const i = (y * w + x) * 4,
        r = d[i],
        g = d[i + 1],
        b = d[i + 2]
      const delta =
        (r - g - fg[0][0]) ** 2 + (b - g - fg[0][1]) ** 2 + ((r + 2 * g + b) * 0.145 - fg[0][2]) ** 2
      const tolerance = muted ? 7 + strength * 0.1 : 48 + strength * 0.4
      if (
        d[i + 3] > 6 &&
        (delta < tolerance ** 2 || cost(other, r - g, b - g, (r + 2 * g + b) * 0.145) > (muted ? 22 : 25.5))
      )
        sample(x, y, fg)
    }
  }
  const flower = train(fg, 4, muted)
  const labels = new Uint8Array(w * h),
    mask = new Uint8ClampedArray(w * h)
  const scale = 9 / (size * size),
    threshold = (strength - 50) * 0.2
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const index = y * w + x,
        i = index * 4,
        r = d[i] - d[i + 1],
        b = d[i + 2] - d[i + 1],
        l = (d[i] + d[i + 1] * 2 + d[i + 2]) * 0.145
      const distance = ((x - sx) ** 2 + (y - sy) ** 2) * scale
      const anchor = ((r - fg[0][0]) ** 2 + (b - fg[0][1]) ** 2 + (l - fg[0][2]) ** 2) / 10500
      const affinity = cost(other, r, b, l) - cost(flower, r, b, l) + threshold + 1.6 - distance - anchor
      if (d[i + 3] > 6 && (affinity > 0 || distance < 0.001)) labels[index] = 1
    }

  // Restrict to the component touched by the user.
  const q = new Uint32Array(w * h)
  let head = 0,
    end = 0
  function push(i) {
    if (labels[i]) {
      q[end++] = i
      labels[i] = 0
    }
  }
  push(center)
  while (head < end) {
    const i = q[head++],
      x = i % w
    mask[i] = d[i * 4 + 3]
    if (x > x0) {
      push(i - 1)
      push(i - w - 1)
      push(i + w - 1)
    }
    if (x + 1 < x1) {
      push(i + 1)
      push(i - w + 1)
      push(i + w + 1)
    }
    push(i - w)
    push(i + w)
  }
  // Flood the background from outside. A contrasting heart fully enclosed by petals
  // remains part of the flower. Never replace alpha lost in the original picture.
  head = 0
  end = 0
  for (let i = 0; i < mask.length; i++) labels[i] = mask[i] ? 0 : 1
  for (let x = 0; x < w; x++) {
    push(x)
    push((h - 1) * w + x)
  }
  for (let y = 0; y < h; y++) {
    push(y * w)
    push(y * w + w - 1)
  }
  while (head < end) {
    const i = q[head++],
      x = i % w
    if (x) push(i - 1)
    if (x + 1 < w) push(i + 1)
    push(i - w)
    push(i + w)
  }
  for (let i = 0; i < mask.length; i++) if (labels[i]) mask[i] = d[4 * i + 3]
  const softened = new Uint8ClampedArray(w * h)
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = y * w + x
      softened[i] = Math.min(
        d[4 * i + 3],
        (mask[i] * 4 +
          (x ? mask[i - 1] : 0) +
          (x + 1 < w ? mask[i + 1] : 0) +
          (mask[i - w] || 0) +
          (mask[i + w] || 0)) /
          8,
      )
    }
  return softened
}

export function inspectMask({ width: w, height: h, data: d }, mask) {
  let minX = w,
    minY = h,
    maxX = -1,
    maxY = -1,
    cx = 0,
    cy = 0,
    total = 0,
    weight = 0,
    cr = 0,
    cg = 0,
    cb = 0
  for (let i = 0; i < w * h; i++) {
    if (mask[i] < 90) continue
    const x = i % w,
      y = Math.floor(i / w),
      r = d[i * 4],
      g = d[i * 4 + 1],
      b = d[i * 4 + 2]
    const k = ((1 + Math.max(0, r - g, b - g) * 0.02) * (Math.max(r, g, b) + 50)) / 256
    cr += k * r
    cg += k * g
    cb += k * b
    weight += k
    minX = Math.min(x, minX)
    minY = Math.min(y, minY)
    maxX = Math.max(x, maxX)
    maxY = Math.max(y, maxY)
    cx += x
    cy += y
    total++
  }
  if (!total) return null
  const rgb = [cr, cg, cb].map((v) => Math.round(v / weight))
  return {
    x: minX,
    y: minY,
    w: maxX + 1 - minX,
    h: maxY + 1 - minY,
    cx: cx / total,
    cy: cy / total,
    total,
    rgb,
    color: '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join(''),
  }
}
