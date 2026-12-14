import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { addStem, createWork, vessels, kinds, LIMIT, clamp, validPart } from './model.js'

const fields = ['x', 'y', 'z', 'turn', 'scale', 'open', 'leaves', 'bend']
const hue = (v) => (/^#[0-9a-f]{6}$/i.test(v) ? v : '')
const text = (v, n = 160) => (typeof v === 'string' ? v.slice(0, n) : '')
const integer = (n, max = 3) => (Number.isInteger(n) && n >= 0 && n <= max ? n : 0)
function sanitizeCard(c = {}) {
  return {
    paper: integer(c.paper),
    ribbon: integer(c.ribbon),
    message: text(c.message),
    from: text(c.from, 30),
    to: text(c.to, 30),
    wrapped: c.wrapped !== false,
  }
}
// A positional format deliberately leaves out all source images, notes, and identifiers.
export function pack(work, card) {
  const { vessel, size, glaze, water, stems } = work
  const payload = [
    1,
    vessel,
    size,
    hue(glaze),
    water,
    stems.map((s) => [
      kinds.indexOf(s.kind),
      s.seed,
      ...fields.map((k) => Math.round(s[k] * 1000)),
      hue(s.color),
      s.id,
      ...(s.pruned?.length || s.fragment ? [s.pruned || [], s.fragment || ''] : []),
    ]),
    sanitizeCard(card),
  ]
  return btoa(String.fromCharCode(...deflateSync(strToU8(JSON.stringify(payload)))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}
export function unpack(token) {
  const reject = () => {
    throw Error('花礼格式无效，请确认链接完整。')
  }
  if (!/^[\w-]{8,12000}$/.test(token)) reject()
  const bin = Uint8Array.from(atob(token.replaceAll('-', '+').replaceAll('_', '/')), (ch) => ch.charCodeAt(0))
  const json = inflateSync(bin, { out: new Uint8Array(131072) })
  if (json.length >= 131072) reject()
  const [v, vessel, size, glaze, water, stems, card] = JSON.parse(strFromU8(json))
  if (
    v !== 1 ||
    !Object.hasOwn(vessels, vessel) ||
    ![size, water].every(Number.isFinite) ||
    !Array.isArray(stems) ||
    stems.length > LIMIT ||
    !card
  )
    reject()
  const w = Object.assign(createWork(false), {
    title: '收到的花',
    vessel,
    size: clamp(size, 0.72, 1.35),
    water: clamp(water, 0, 1),
    glaze: hue(glaze),
  })
  for (const row of stems) {
    if (
      !Array.isArray(row) ||
      ![11, 12, 14].includes(row.length) ||
      !Number.isInteger(row[0]) ||
      !kinds[row[0]] ||
      !row.slice(1, 10).every(Number.isFinite)
    )
      reject()
    const opts = Object.fromEntries(fields.map((key, i) => [key, row[i + 2] / 1000]))
    if (row.length === 14) {
      const ids = row[12],
        piece = row[13]
      if (
        !Array.isArray(ids) ||
        ids.length > 256 ||
        !ids.every(validPart) ||
        (piece !== '' && !validPart(piece))
      )
        reject()
      opts.pruned = ids
      opts.fragment = piece
    }
    addStem(w, kinds[row[0]], { ...opts, seed: integer(row[1], 2147483647), color: hue(row[10]) })
    if (row.length >= 12 && !integer(row[11], 999999)) reject()
  }
  w.stems.forEach((f, i) => {
    if (stems[i].length >= 12) f.id = stems[i][11]
  })
  if (new Set(w.stems.map((f) => f.id)).size !== w.stems.length) reject()
  w.nextId = 1 + Math.max(0, ...w.stems.map((f) => f.id))
  return { work: w, card: sanitizeCard(card) }
}
export async function openLibrary() {
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open('hana-ateliers', 1)
    r.onupgradeneeded = () => ['works', 'pictures', 'desk'].forEach((k) => r.result.createObjectStore(k))
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
  function request(table, method, ...args) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(table, method === 'get' || method === 'getAll' ? 'readonly' : 'readwrite')
      const r = tx.objectStore(table)[method](...args)
      tx.oncomplete = () => resolve(r.result)
      tx.onabort = tx.onerror = () => reject(tx.error || r.error)
    })
  }
  return {
    get: (t, id) => request(t, 'get', id),
    all: (t) => request(t, 'getAll'),
    put: (t, row) => request(t, 'put', row, row.id),
    remove: (t, id) => request(t, 'delete', id),
  }
}
