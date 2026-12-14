import { createScene, places } from './scene.js'
import {
  history,
  createWork,
  alterStem,
  addStem,
  prune,
  replant,
  catalog,
  clamp,
  settle,
  LIMIT,
} from './model.js'
import { photos } from './album.js'
import { openLibrary, unpack } from './library.js'
import { readBackup } from './backup.js'
import { frame, toast, $, ask } from './ui.js'
import { drawPanel, layouts } from './panels.js'
import { soundscape } from './audio.js'
import { photograph, orbitClip, download } from './camera.js'
import { shareURL, saveGift, openPresent, saveWebGift } from './gift.js'
import { bindGestures } from './gestures.js'
const canvas = $('scene'),
  arm = () => crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)
const a = {
  s: {
    theme: 'glass',
    weather: 'sun',
    hour: 9,
    wind: 0.36,
    quality: innerWidth < 700 ? 1 : 3,
    windowOpen: true,
    view: 'edit',
    motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
    volume: 0.38,
    music: false,
    realtime: false,
  },
  panel: '',
  picked: null,
  page: 0,
  photos,
  custom: [],
  works: [],
  credits: [],
  basket: [],
  card: { paper: 0, ribbon: 0, message: '', to: '', from: '', wrapped: true },
  link: '',
  edge: 2560,
  stop: 'table',
  audio: soundscape(),
  clip: false,
  fine: false,
  stars: [],
  hidden: false,
  reading: false,
}
const { s, audio } = a
let db,
  g,
  h,
  lastView = 'edit',
  saveWarning = false,
  lastPerf = 0
const current = () => h.value.stems.find((f) => f.id === a.picked)
function persist() {
  if (!db || a.reading) return
  db.put('desk', {
    id: 'current',
    work: h.value,
    settings: { ...s, view: 'edit' },
    stand: a.stand || null,
    basket: a.basket,
    stars: a.stars,
    stored: a.stored || '',
  }).catch(() => {
    if (!saveWarning) {
      saveWarning = true
      toast('本机空间不足，请及时导出备份。')
    }
  })
}
function showPages(dir = 0) {
  const all = [...photos, ...a.custom]
  const total = Math.ceil(all.length / 2)
  a.page = (a.page + dir + total) % total
  const p = a.page * 2
  if ($('pageNo'))
    $('pageNo').textContent = String(a.page + 1).padStart(2, '0') + ' / ' + String(total).padStart(2, '0')
  const next = all[p + 1] || all[0]
  if (dir || g.album.pages[0].userData.entry !== all[p] || g.album.pages[1].userData.entry !== next)
    g.album.show([all[p], next], s.motion ? dir : 0)
}
function paint(keep = false) {
  if (a.panel === 'stem' && !current()) a.panel = ''

  g.shears.set(a.clip)
  frame({
    view: s.view,
    paperBackdrop: g.photo.bg !== 'room',
    panel: a.panel,
    sound: audio.enabled,
    h,
    clipping: a.clip,
    fine: a.fine,
    pieces: h.value.scraps?.length || 0,
    motion: s.motion,
    reading: a.reading,
    spinning: !!g.orbit.auto,
    hidden: a.hidden,
    canFull: document.fullscreenEnabled,
  })
  showPages()
  if (a.panel) drawPanel(a.panel, a, keep)
  $('studio').classList.toggle('editing', a.panel === 'stem')
}
function open(k = '', keep = false) {
  if (k !== 'flowers') a.replaceId = null
  if (k !== 'gift') a.link = ''
  a.panel = k
  if (k) a.hidden = false
  a.clip = false
  a.fine = false
  paint(keep)
}
function finish(id, keep = true) {
  a.link = ''
  g.sync(h.value, id)
  paint(keep)
  persist()
}
function commit(fn) {
  h.commit(fn)
  finish()
}
async function view(mode, stop = 'table') {
  if (!['edit', 'room', 'white', 'photo'].includes(mode)) return
  if (mode === 'room' || mode === 'photo') {
    const room = await g.loadRoom()
    if (a.stand && !a.hasDisplay) {
      g.showStand(a.stand)
      a.hasDisplay = true
    }
  }
  g.transition()
  if (mode === 'room') {
    a.stop = g.place(stop)
  }
  if (mode === 'photo') {
    lastView = s.view
    g.photo.anchor = null
  }
  s.view = mode
  a.hidden = false
  g.keys.clear()
  g.reset()
  g.sync(h.value)
  open()
  if (mode === 'room') toast('拖动环视 · 点击物品互动')
}
function ensureStore() {
  if (!db) throw Error('当前浏览器限制了本机存储。请开启网站存储权限。')
}
function add(p, pos = {}, point = null) {
  const replacing = a.replaceId
  const opts = { color: p.color || '', source: p.id || '', kind: p.kind, ...pos }
  let id
  if (!replacing && h.value.stems.length >= LIMIT) {
    toast('花器已有 24 枝，请先取出一枝。')
    return false
  }
  h.commit((w) => {
    const f = replacing
      ? alterStem(w, replacing, { ...opts, memory: '', pruned: [], fragment: '' })
      : addStem(w, p.kind, opts)
    id = f?.id
    settle(w, id)
  })
  a.picked = id
  a.replaceId = null
  a.panel = replacing ? 'stem' : ''
  g.launch(point)
  finish(id, false)
  if (replacing || !s.motion) toast(replacing ? '已替换花材' : '已插入' + catalog[p.kind], 1200)
  return true
}
function edit(id) {
  a.picked = id
  open('stem')
}
function cut(target) {
  if (!target || target.blocked || !h.value.stems.some((f) => f.id === target.id)) return
  if (!h.commit((w) => prune(w, target))) {
    toast('花枝已到最短长度')
    return
  }
  g.cuttings.drop(target.point || g.stemCutPoint(target.id, target.ratio))
  g.tools.clip()
  g.shears.strike(target.point ? target : null)
  finish()
  g.recoil(target.id)
  audio.play('clip')
  if (target.type === 'bloom' || target.type === 'branch')
    toast(s.view === 'white' ? '已放在桌上，切回「插花」可拾取' : '点落下的花枝可重新插入', 2200)
  else if (!a.clip) toast('已剪短', 950)
}
function rescue(piece, pos = {}, lifted = null) {
  if (piece.reusable && h.value.stems.length >= LIMIT) {
    toast('花器已满')
    return
  }
  let id
  h.commit((w) => {
    if (piece.reusable) id = replant(w, piece.key, pos)?.id
    else w.scraps = w.scraps.filter((s) => s.key !== piece.key)
  })
  if (id) g.launch(lifted || piece.point)
  finish(id)
  if (!id) audio.play('paper')
}
async function handleRoom(hit) {
  if (!hit) {
    toast('请对准要操作的物件')
    return
  }
  const { action } = hit
  if (action === 'table') return view('edit')
  if (action === 'garden') return view('room', 'garden')
  if (action === 'pick') {
    if (a.basket.some((p) => p.kind === hit.kind)) {
      toast('花篮里已有' + catalog[hit.kind] + '，可以重复取用')
      return
    }
    if (a.basket.length >= 24) {
      toast('花篮已满')
      return
    }
    a.basket.push({ kind: hit.kind, id: 'garden' })
    hit.object.visible = false
    audio.play('clip')
    toast(catalog[hit.kind] + ' 已放进花篮')
    paint()
    persist()
    return
  }
  if (action === 'window') {
    s.windowOpen = !s.windowOpen
    toast(s.windowOpen ? '已打开窗户' : '已关窗')
    persist()
    return
  }
  if (action === 'sink') {
    audio.play('water')
    h.commit((w) => (w.water = 1))
    finish()
    toast('水已接满')
    return
  }
  if (action === 'display') return open('display')
  if (action === 'rack' || action === 'vases') {
    await view('edit')
    open(action === 'rack' ? 'flowers' : 'vessel')
  }
}
function file(accept) {
  return new Promise((res) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.oncancel = () => res(null)
    input.onchange = () => res(input.files[0])
    input.click()
  })
}
function cleanWork(w) {
  return structuredClone({ ...w, scraps: [] })
}
async function save(overwrite = false, received = false) {
  ensureStore()
  const title = received ? '收到的花' : $('workTitle')?.value.trim() || '未命名花作'
  if (!received) h.commit((w) => (w.title = title))
  const id = overwrite && a.stored ? a.stored : arm()
  const row = { id, at: Date.now(), work: cleanWork(h.value), cover: g.snapshot(680) }
  await db.put('works', row)
  a.works = [row, ...a.works.filter((v) => v.id !== id)]
  if (received) {
    toast('已收藏，可回到工作台查看')
    return
  }
  a.stored = id
  persist()
  audio.play('save')
  open()
  toast('已保存到本机作品集')
}
function backupRow() {
  return { id: arm(), at: Date.now(), work: cleanWork(h.value), cover: g.snapshot(640) }
}
async function installWork(w, id) {
  const dirty =
    !a.works.some((v) => JSON.stringify(cleanWork(v.work)) === JSON.stringify(cleanWork(h.value))) &&
    JSON.stringify(h.value) !== JSON.stringify(createWork())
  if (dirty && h.value.stems.length && db) {
    const draft = backupRow()
    draft.work.title = ('草稿 · ' + draft.work.title).slice(0, 36)
    await db.put('works', draft)
    a.works.unshift(draft)
  }
  a.card = { paper: 0, ribbon: 0, message: '', to: '', from: '', wrapped: true }
  a.link = ''
  a.picked = null
  a.stored = id
  a.panel = ''
  a.clip = false
  if (id) h = a.h = history(structuredClone(w))
  else h.replace(w)
  g.reset()
  finish()
}
async function receive(gift) {
  a.reading = true
  a.received = gift.card
  a.previous = h
  h = a.h = history(gift.work)
  await view('white')
  g.orbit.auto = s.motion ? 0.16 : 0
  paint()
  openPresent(gift.card, () => {
    audio.play('paper')
  })
}
function bindControls() {
  $('upload').onchange = async (e) => {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    try {
      ensureStore()
      const { openPhotoLab } = await import('./photoLab.js')
      const record = await openPhotoLab(f)
      if (!record) return
      const p = { ...record, id: arm() }
      await db.put('pictures', p)
      a.custom.push(p)
      a.page = Math.floor((photos.length + a.custom.length - 1) / 2)
      if (a.replaceId) return add(p)
      if (s.view !== 'edit') await view('edit')
      open()
      audio.play('paper')
      toast('已放入相册，点照片或拖出花枝')
    } catch (e) {
      error(e)
    }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-action]')
    if (b && $('studio').contains(b) && !b.disabled) act(b.dataset.action).catch(error)
  })
  const preview = (el) => {
    const key = el.dataset.range
    if (!key) return
    const [scope, field] = key.split('.')
    const val = el.type === 'color' ? el.value : Number(el.value)
    const out = el.nextElementSibling
    if (out) out.textContent = val + out.dataset.unit
    if (scope === 'stem' || scope === 'work') {
      const v = typeof val === 'string' ? val : field === 'turn' ? (val * Math.PI) / 180 : val / 100
      h.preview((w) => {
        if (scope === 'stem') alterStem(w, a.picked, { [field]: v })
        else w[field] = v
      })
      g.sync(h.value)
    } else if (scope === 'setting') {
      s[field] = field === 'hour' ? val : val / 100
      if (field === 'hour') s.realtime = false
    } else if (scope === 'photo') {
      if (field === 'focus') g.photo.anchor = null
      g.photo[field] = field === 'focus' ? val / 100 : val
    }
  }
  $('sheet').addEventListener('input', (e) => {
    const el = e.target
    if (el.dataset.card) {
      a.card[el.dataset.card] = el.value
      a.link = ''
      if ($('giftURL')) {
        $('giftURL').nextElementSibling?.remove()
        $('giftURL').remove()
      }
    } else preview(el)
  })
  $('sheet').addEventListener('change', (e) => {
    if (!e.target.dataset.range) return
    if (h.finish()) {
      g.sync(h.value)
      frameUpdateUndo()
    }
    if (e.target.dataset.range === 'setting.hour') paint(true)
    persist()
  })
  addEventListener('pagehide', persist)
  addEventListener('resize', g.resize)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      g.keys.clear()
      audio.pause()
      persist()
    } else audio.resume()
  })
}
function frameUpdateUndo() {
  for (const [k, can] of [
    ['undo', h.canUndo],
    ['redo', h.canRedo],
  ]) {
    const b = document.querySelector('[data-action="' + k + '"]')
    if (b) b.disabled = !can
  }
}
async function act(action) {
  const [key, v] = action.split(':')
  if (
    a.block ||
    (a.reading && !['return', 'sound', 'openCard', 'receive', 'quiet', 'fullscreen', 'spin'].includes(key))
  )
    return
  if (
    [
      'flowers',
      'vessel',
      'light',
      'stems',
      'gift',
      'help',
      'library',
      'map',
      'basket',
      'display',
      'camera',
      'save',
      'credits',
    ].includes(key)
  ) {
    if (key === 'gift' && !h.value.stems.length) {
      toast('请先插一枝花')
      return
    }
    open(a.panel === key ? '' : key)
    return
  }
  switch (key) {
    case 'close':
      open()
      break
    case 'view':
      await view(v)
      break
    case 'back':
      await view(lastView)
      break
    case 'goto':
      await view('room', v)
      break
    case 'toGarden':
      await view('room', 'garden')
      break
    case 'interact':
      await handleRoom(g.pick(innerWidth / 2, innerHeight / 2))
      break
    case 'quiet':
      a.hidden = !a.hidden
      open()
      break
    case 'fullscreen':
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
      break
    case 'home':
      if (s.view === 'room') a.stop = g.place()
      g.reset()
      break
    case 'next':
    case 'prev':
      showPages(key === 'next' ? 1 : -1)
      audio.play('paper')
      open()
      break
    case 'upload':
      $('upload').click()
      break
    case 'sound':
      audio.toggle(!audio.enabled)
      paint(true)
      break
    case 'undo':
    case 'redo':
      h[key]()
      g.shears.move(null, null, null)
      finish()
      break
    case 'trim':
      if (a.clip) {
        toast('')
        audio.play('park')
        open()
        break
      }
      a.panel = ''
      a.replaceId = null
      a.fine = false
      a.clip = true
      audio.play('pick')
      paint()
      toast('对准枝叶 · 点击或松手剪下', 1600)
      break
    case 'fine':
      a.fine = !a.fine
      paint()
      toast(a.fine ? '精剪 · 花瓣或花心' : '普通修剪 · 保护花朵', 1200)
      break
    case 'sweep':
      commit((w) => (w.scraps = []))
      audio.play('paper')
      break
    case 'star':
      if (![...photos, ...a.custom].some((p) => (p.id || p.kind) === v)) return
      a.stars = a.stars.includes(v) ? a.stars.filter((k) => k !== v) : [...a.stars, v]
      persist()
      paint(true)
      break
    case 'cut':
      cut({ id: a.picked, type: 'stem', ratio: 0.82 })
      break
    case 'pluck':
      commit((w) => alterStem(w, a.picked, { leaves: current().leaves - 0.25 }))
      audio.play('clip')
      break
    case 'remove':
      a.panel = ''
      commit((w) => (w.stems = w.stems.filter((f) => f.id !== a.picked)))
      break
    case 'replace':
      a.replaceId = a.picked
      open('flowers')
      break
    case 'dupe': {
      const f = current()
      add(f, { ...f, x: f.x + 0.07, z: f.z + 0.065 })
      break
    }
    case 'natural':
      commit((w) => alterStem(w, a.picked, { color: '' }))
      break
    case 'remember': {
      const memory = $('memory').value
      commit((w) => alterStem(w, a.picked, { memory }))
      edit(a.picked)
      toast('已记下')
      break
    }
    case 'source':
      open('source')
      break
    case 'stem':
      edit(+v)
      break
    case 'add':
    case 'custom':
      add((key === 'custom' ? a.custom : photos)[+v])
      break
    case 'grass':
      add({ kind: 'grass' }, { x: 0.34, y: 0.12, z: 0.12 })
      break
    case 'window':
    case 'music':
    case 'motion':
    case 'realtime': {
      const field = key === 'window' ? 'windowOpen' : key
      s[field] = !s[field]
      if (s.music && field === 'music') audio.toggle(true)
      paint(true)
      persist()
      break
    }
    case 'quality':
    case 'weather':
    case 'theme':
      s[key] = key === 'quality' ? +v : v
      g.resize()
      g.sync(h.value)
      paint(true)
      persist()
      break
    case 'vase':
      commit((w) => {
        w.vessel = v
        w.glaze = ''
      })
      break
    case 'unglaze':
      commit((w) => (w.glaze = ''))
      break
    case 'pour':
      g.nextPour(true)
      g.tools.pour()
      audio.play('pour')
      commit((w) => (w.water = clamp(w.water + 0.28, 0, 1)))
      setTimeout(() => g.splash(), 580)
      toast('水位 ' + Math.round(h.value.water * 100) + '%')
      break
    case 'drain':
      g.nextPour()
      commit((w) => (w.water = 0))
      break
    case 'plant':
    case 'plantAll': {
      if (!a.basket.length) return
      if (h.value.stems.length >= LIMIT) {
        toast('请先取出一枝花')
        return
      }
      const n = key === 'plant' ? 1 : Math.min(a.basket.length, LIMIT - h.value.stems.length)
      const use = key === 'plant' ? [a.basket[+v]] : a.basket.slice(0, n)
      await view('edit')
      h.commit((w) => use.forEach((p) => settle(w, addStem(w, p.kind, { source: 'garden' }).id)))
      finish(h.value.stems.slice(-use.length).map((f) => f.id))
      break
    }
    case 'reset':
    case 'clear':
    case 'preset': {
      const isEmpty = key === 'clear'
      if (
        h.value.stems.length &&
        !(await ask(isEmpty ? '清空花器？' : '切换构图？', '可以通过撤销找回当前花枝。', '继续'))
      )
        return
      const w = createWork(!isEmpty && (!v || v === 'initial'))
      if (layouts[v]) for (const [kind, x, y] of layouts[v]) addStem(w, kind, { x, y })
      await installWork(w, '')
      break
    }
    case 'saveAs':
    case 'overwrite':
      await save(key === 'overwrite')
      break
    case 'load': {
      const row = a.works.find((vv) => vv.id === v)
      await view('edit')
      await installWork(row.work, v)
      break
    }
    case 'delete':
      if (await ask('移除这件作品？', '这会删除作品集中的本机副本。', '删除')) {
        await db.remove('works', v)
        a.works = a.works.filter((vv) => vv.id !== v)
        if (a.stored === v) a.stored = ''
        paint(true)
        persist()
      }
      break
    case 'place':
    case 'arrange':
    case 'standClear': {
      a.stand =
        key === 'standClear'
          ? null
          : structuredClone(key === 'arrange' ? h.value : a.works.find((vv) => vv.id === v).work)
      await view('room', 'display')
      g.showStand(a.stand)
      a.hasDisplay = !!a.stand
      persist()
      break
    }
    case 'backUp':
      download(
        new Blob([JSON.stringify({ version: 1, works: [backupRow(), ...a.works], pictures: a.custom })], {
          type: 'application/json',
        }),
        '拾花-含个人照片备份.json',
      )
      break
    case 'restore': {
      ensureStore()
      const f = await file('.json')
      if (!f) return
      if (f.size > 150e6) throw Error('备份文件过大')
      const { works, pictures } = readBackup(await f.text())
      const remap = new Map()
      for (const p of pictures) {
        const id = arm()
        remap.set(p.id, id)
        p.id = id
        await db.put('pictures', p)
        a.custom.push(p)
      }
      for (const w of works) {
        w.id = arm()
        w.work.stems.forEach((s) => {
          if (s.source && s.source !== 'garden') s.source = remap.get(s.source) || ''
        })
        await db.put('works', w)
        a.works.push(w)
      }
      paint()
      toast('已导入 ' + works.length + ' 件作品')
      break
    }
    case 'shoot':
      await view('photo')
      open('camera')
      break
    case 'background':
      if ((g.photo.bg === 'room') !== (v === 'room')) g.transition()
      g.photo.bg = v
      paint(true)
      break
    case 'edge':
      a.edge = +v
      paint(true)
      break
    case 'snapshot':
    case 'video': {
      a.block = true
      open()
      g.step(0)
      try {
        if (key === 'snapshot') {
          audio.play('shoot')
          await photograph(g, a.edge, g.photo.bg === 'alpha')
          toast('照片已导出')
        } else {
          await orbitClip(g, (n) => toast('正在录制 · ' + Math.ceil(n * 8.5) + ' 秒'))
          toast('环绕视频已导出')
        }
      } finally {
        a.block = false
      }
      break
    }
    case 'wrap':
    case 'paper':
    case 'ribbon':
      a.link = ''
      if (key === 'wrap') a.card.wrapped = v === 'yes'
      else a.card[key] = +v
      paint(true)
      audio.play('paper')
      break
    case 'share':
      a.link = shareURL(h.value, a.card)
      paint(true)
      $('giftURL').select()
      break
    case 'copylink':
      try {
        await navigator.clipboard.writeText(a.link)
        toast('已复制花礼链接')
      } catch {
        $('giftURL').select()
        toast('链接已选中，可手动复制')
      }
      break
    case 'webGift':
      await saveWebGift(h.value, a.card)
      break
    case 'giftFile':
      saveGift(h.value, a.card)
      break
    case 'loadGift': {
      const f = await file('.hana')
      if (!f) return
      if (f.size > 12000) throw Error('花礼文件过大')
      await receive(unpack((await f.text()).trim()))
      break
    }
    case 'pregift':
      openPresent(a.card, () => toast('这是收礼人看到的贺卡'))
      break
    case 'spin':
      g.orbit.auto = g.orbit.auto ? 0 : 0.16
      paint()
      break
    case 'openCard':
      openPresent(a.received, () => {}, true)
      break
    case 'receive':
      await save(false, true)
      break
    case 'return':
      a.reading = false
      h = a.h = a.previous
      historyReplace()
      await view('edit')
      break
  }
}
function historyReplace() {
  const u = new URL(location.href)
  u.hash = ''
  window.history.replaceState(null, '', u.href)
}
function error(e) {
  console.error(e)
  toast(e.message || '操作没有完成，请重试。', 4100)
}
async function init() {
  try {
    db = await openLibrary()
    const draft = await db.get('desk', 'current')
    a.custom = await db.all('pictures')
    a.works = (await db.all('works')).sort((x, y) => y.at - x.at)
    if (draft) {
      Object.assign(s, draft.settings)
      a.stand = draft.stand
      a.basket = draft.basket || []
      a.stars = Array.isArray(draft.stars) ? draft.stars : []
      a.stored = draft.stored
    }
    h = a.h = history(draft?.work || createWork())
  } catch {
    h = a.h = history(createWork())
    toast('浏览器存储不可用，本次仅临时创作。')
  }
  g = a.g = createScene(canvas, s)
  g.onSeat(audio.play)
  g.sync(h.value)
  bindControls()
  const input = bindGestures(a, {
    open,
    act,
    finish,
    persist,
    handleRoom,
    edit,
    add,
    cut,
    rescue,
    error,
    paint,
  })
  paint()
  fetch(globalThis.HANA_FILES?.credits || './photos/credits.json')
    .then((r) => r.json())
    .then((r) => (a.credits = r))
    .catch(error)
  const present = location.hash.startsWith('#gift=')
    ? location.hash.slice(6)
    : document.querySelector('meta[name=hana-gift]')?.content
  if (present) {
    try {
      await receive(unpack(present))
    } catch {
      toast('没有读到完整的花礼，已回到工作台。')
      historyReplace()
    }
  }
  let last = performance.now(),
    steps = 0,
    tick = 0
  function loop(t) {
    const dt = Math.max(0, t - last) / 1000
    last = Math.max(last, t)
    if (s.realtime) {
      const now = new Date()
      s.hour = now.getHours() + now.getMinutes() / 60
    }
    input.update()
    g.step(dt)
    steps++
    if (t - tick > 320) {
      audio.update(s)
      tick = t
    }
    if (t - lastPerf > 1000) {
      if (import.meta.env.DEV || location.search.includes('inspect=1'))
        window.__THREE_GAME_DIAGNOSTICS__ = {
          renderer: g.metrics(),
          fps: (steps * 1000) / (t - lastPerf),
          stems: h.value.stems.length,
          view: s.view,
        }
      steps = 0
      lastPerf = t
    }
    requestAnimationFrame(loop)
  }
  loop(last)
  $('splash').hidden = true
}
const ready = init()
if (import.meta.env.DEV || location.search.includes('inspect=1'))
  window.__THREE_GAME_TEST_HOOKS__ = {
    desk() {
      return { ...g.inspect(), held: a.clip, fine: a.fine, motion: s.motion, page: a.page }
    },
    knife(x, y, touch = false) {
      const v = g.aimCut(x, y, touch, a.fine)
      return v ? { id: v.id, type: v.type, blocked: v.blocked, part: v.part, label: v.label } : null
    },
    async setState(k) {
      await ready
      if (!['room', 'edit', 'white', 'garden'].includes(k)) throw Error('Unknown view')
      await view(k === 'garden' ? 'room' : k, k === 'garden' ? 'garden' : 'table')
      toast('')
      g.step(0)
      window.__THREE_GAME_DIAGNOSTICS__ = { renderer: g.metrics(), stems: h.value.stems.length, view: s.view }
      return { state: k }
    },
    async setPausedForScreenshot(v) {
      await ready
      g.paused = v
    },
    setReducedMotion(v) {
      s.motion = !v
    },
  }
ready.catch((e) => {
  console.error(e)
  $('splash').querySelector('p').textContent = '需要启用 WebGL 2。请在支持硬件加速的浏览器中打开并刷新。'
})
