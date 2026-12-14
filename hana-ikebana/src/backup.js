import { pack, unpack } from './library.js'
import { kinds } from './model.js'
function check(ok) {
  if (!ok) throw Error('备份损坏或格式不正确。')
}
function image(v) {
  check(
    typeof v === 'string' &&
      v.length <= 4e6 &&
      /^data:image\/(?:jpeg|webp|png);base64,[a-zA-Z0-9+/]+=*$/.test(v),
  )
  return v
}
function id(v) {
  check(typeof v === 'string' && /^[a-z0-9_-]{1,80}$/i.test(v))
  return v
}
export function readBackup(raw) {
  const data = JSON.parse(raw)
  check(data.version === 1 && Array.isArray(data.works) && Array.isArray(data.pictures))
  const pictures = data.pictures.map((p) => {
    check(kinds.includes(p.kind) && /^#[\da-f]{6}$/i.test(p.color))
    return {
      id: id(p.id),
      name: String(p.name).slice(0, 24),
      kind: p.kind,
      color: p.color,
      photo: image(p.photo),
      cut: image(p.cut),
    }
  })
  const works = data.works.map((row) => {
    const orig = row.work
    check(orig.stems.length <= 24)
    const { work } = unpack(pack(orig, {}))
    work.title = String(orig.title).slice(0, 36)
    work.stems.forEach((v, i) => {
      const s = orig.stems[i]
      v.memory = String(s.memory || '').slice(0, 320)
      v.source = s.source ? id(s.source) : ''
      if (Number.isSafeInteger(s.id) && s.id > 0 && s.id < 1e6) v.id = s.id
    })
    check(new Set(work.stems.map((s) => s.id)).size === work.stems.length)
    work.nextId = 1 + Math.max(0, ...work.stems.map((s) => s.id))
    return { id: id(row.id), cover: image(row.cover), at: Number(row.at) || Date.now(), work }
  })
  return { works, pictures }
}
