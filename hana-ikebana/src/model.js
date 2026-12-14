export const catalog = Object.freeze({
  bougainvillea: '三角梅',
  poppy: '虞美人',
  peony: '芍药',
  tulip: '郁金香',
  rose: '玫瑰',
  hydrangea: '绣球',
  orchid: '蝴蝶兰',
  daisy: '滨菊',
  eucalyptus: '尤加利',
  delphinium: '飞燕草',
  grass: '线叶',
})
export const kinds = Object.keys(catalog)
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi))
export const round = (n) => Math.round(n * 1000) / 1000
export const vessels = { basin: '白瓷水盘', glass: '竖纹玻璃瓶', celadon: '青瓷小口瓶', stone: '砂陶钵' }
export const LIMIT = 24
export function createWork(sample = true) {
  const w = {
    title: '未命名花作',
    vessel: 'basin',
    size: 1,
    glaze: '',
    water: 0.72,
    stems: [],
    nextId: 1,
    scraps: [],
  }
  if (sample) {
    addStem(w, 'bougainvillea', { x: -0.186, y: 0.449, z: -0.01, bend: 0.23, seed: 15 })
    addStem(w, 'poppy', { x: 0.18, y: 0.3, z: -0.05, seed: 508 })
    addStem(w, 'poppy', { x: 0.245, y: 0.184, z: 0.03, scale: 0.84, turn: 0.32, seed: 51 })
    addStem(w, 'grass', { x: 0.397, y: 0.12, z: 0.11, bend: 0.04, seed: 92 })
  }
  return w
}
export function history(initial) {
  let value = initial,
    past = [],
    future = [],
    base = null
  function finish() {
    if (!base) return false
    const prev = base
    base = null
    if (JSON.stringify(prev) === JSON.stringify(value)) return false
    past.push(prev)
    if (past.length > 80) past.shift()
    future = []
    return true
  }
  function begin() {
    if (!base) {
      base = value
      value = structuredClone(value)
    }
  }
  function preview(mutator) {
    begin()
    mutator(value)
  }
  function cancel() {
    if (base) value = base
    base = null
  }
  return {
    get value() {
      return value
    },
    get canUndo() {
      return past.length > 0
    },
    get canRedo() {
      return future.length > 0
    },
    begin,
    preview,
    finish,
    cancel,
    commit(fn) {
      finish()
      try {
        preview(fn)
        return finish()
      } catch (e) {
        cancel()
        throw e
      }
    },
    undo() {
      finish()
      if (past.length) {
        future.push(value)
        value = past.pop()
      }
    },
    redo() {
      finish()
      if (future.length) {
        past.push(value)
        value = future.pop()
      }
    },
    replace(w) {
      return this.commit((s) => Object.assign(s, structuredClone(w)))
    },
  }
}
export function rootPoint(w, id) {
  const flat = w.vessel === 'basin' || w.vessel === 'stone'
  const a = id * 2.399963,
    r = Math.sqrt(((id * 13) % 29) / 29) * (flat ? 0.032 : 0.009)
  return [
    (w.vessel === 'basin' ? -0.083 : 0) + r * Math.cos(a),
    flat ? 0.015 : w.vessel === 'glass' ? 0.19 : 0.22,
    r * Math.sin(a),
  ].map((v) => v * w.size)
}
const bounds = {
  x: [-0.5, 0.5],
  y: [0.12, 0.72],
  z: [-0.32, 0.32],
  bend: [-1, 1],
  turn: [-Math.PI, Math.PI],
  open: [0, 1],
  scale: [0.5, 1.6],
  leaves: [0, 1],
}
export function alterStem(w, id, patch) {
  const s = w.stems.find((f) => f.id === id)
  if (!s) return
  for (const [k, b] of Object.entries(bounds))
    if (Number.isFinite(patch[k])) s[k] = round(clamp(patch[k], ...b))
  if (kinds.includes(patch.kind)) {
    if (patch.kind !== s.kind) {
      delete s.pruned
      delete s.fragment
    }
    s.kind = patch.kind
  }
  if (Array.isArray(patch.pruned)) s.pruned = [...new Set(patch.pruned.filter(validPart))].slice(0, 256)
  if (validPart(patch.fragment)) s.fragment = patch.fragment
  if (patch.fragment === '') delete s.fragment
  if (patch.color === '' || /^#[a-f\d]{6}$/i.test(patch.color)) s.color = patch.color
  if (patch.source !== undefined) s.source = String(patch.source).slice(0, 80)
  if (patch.memory !== undefined) s.memory = String(patch.memory).slice(0, 320)
  return s
}
export function addStem(w, kind, opts = {}) {
  if (w.stems.length >= LIMIT || !kinds.includes(kind)) return null
  const id = w.nextId++,
    a = id * 2.4
  const s = {
    id,
    kind,
    x: round(0.2 * Math.sin(a)),
    y: round(0.36 + 0.13 * Math.cos(a)),
    z: round(0.1 * Math.cos(a)),
    seed: opts.seed ?? id * 373,
    bend: 0.12,
    turn: 0,
    open: 1,
    leaves: 1,
    scale: 1,
    color: '',
    source: '',
    memory: '',
  }
  w.stems.push(s)
  return alterStem(w, id, opts)
}
// Only move the new bloom. A few bounded projections preserve the chosen silhouette.
const radius = (f) =>
  (({ peony: 0.05, hydrangea: 0.064, tulip: 0.024, grass: 0.004 })[f.kind] ?? 0.033) *
  f.scale *
  (0.72 + 0.28 * f.open)
export function settle(w, id) {
  const f = w.stems.find((s) => s.id === id)
  if (!f || f.kind === 'grass') return
  const [x, y, z] = rootPoint(w, id)
  for (let pass = 0; pass < 4; pass++) {
    let touched = false
    for (const other of w.stems) {
      if (other === f || other.kind === 'grass') continue
      const [ox, oy, oz] = rootPoint(w, other.id)
      let dx = x + f.x - ox - other.x,
        dy = y + f.y - oy - other.y,
        dz = z + f.z - oz - other.z
      let d = Math.hypot(dx, dy, dz),
        delta = radius(f) + radius(other) - d
      if (delta <= 0.001) continue
      if (d < 0.004) {
        dx = f.x > 0 ? -0.68 : 0.68
        dy = 0.14
        dz = f.z > 0 ? -0.72 : 0.72
        d = 1
      }
      const k = Math.min(0.054, delta) / d
      alterStem(w, id, { x: f.x + dx * k, y: f.y + dy * k, z: f.z + dz * k })
      touched = true
    }
    if (!touched) break
  }
}
export const validPart = (v) => typeof v === 'string' && /^[a-zA-Z][a-zA-Z0-9]{0,11}$/.test(v)
// Low blades may arc higher than their tip. Measure their horizontal reach.
export function stemMeasure(f) {
  return f.kind === 'grass' ? Math.hypot(f.x, f.z) : f.y
}
export const minMeasure = (f) => (f.kind === 'grass' ? 0.05 : 0.12)
export function prune(work, cut) {
  const f = work.stems.find((v) => v.id === cut.id)
  if (!f) return false
  const { type, part, ratio } = cut
  const saved = structuredClone(f)
  if (type === 'stem') {
    if (!Number.isFinite(ratio) || ratio >= 1 || stemMeasure(f) <= minMeasure(f) + 0.0005) return false
    trimStem(work, f.id, ratio)
    if (stemMeasure(f) >= stemMeasure(saved)) return false
  } else {
    if (!['branch', 'leaf', 'petal', 'bloom'].includes(type) || !validPart(part)) return false
    if (f.pruned?.includes(part) || f.pruned?.length >= 256) return false
    ;(f.pruned ??= []).push(part)
  }
  const scraps = (work.scraps ??= [])
  const key = (scraps.at(-1)?.key ?? 0) + 1
  scraps.push({ key, type, part, stem: saved, length: stemMeasure(saved) - stemMeasure(f) })
  if (scraps.length > 8) scraps.shift()
  return true
}
export function replant(work, key, pos = {}) {
  const part = work.scraps?.find((p) => p.key === key)
  if (!part || !['bloom', 'branch'].includes(part.type)) return null
  const original = part.stem
  const f = addStem(work, original.kind, {
    ...original,
    x: -original.x * 0.44,
    y: 0.174,
    z: 0.092,
    ...pos,
    fragment: part.part,
  })
  if (!f) return null
  settle(work, f.id)
  work.scraps = work.scraps.filter((p) => p.key !== key)
  return f
}
export function trimStem(w, id, ratio) {
  const f = w.stems.find((s) => s.id === id)
  if (!f) return
  const k = clamp(ratio, minMeasure(f) / (stemMeasure(f) || 1), 1)
  alterStem(w, id, { x: f.x * k, y: f.y * k, z: f.z * k })
}
