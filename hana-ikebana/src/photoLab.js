import { catalog } from './model.js'
import { chooseSeed, isolate, inspectMask } from './lab/matte.js'
import { suggest } from './lab/match.js'
import { decodePhoto, region } from './lab/files.js'
import { css } from './lab/theme.js'

function buildDialog() {
  const dialog = document.createElement('dialog')
  dialog.id = 'sh-photo'
  dialog.lang = 'zh-CN'
  dialog.setAttribute('aria-labelledby', 'ph-heading')
  dialog.innerHTML = `<style>${css}</style>
  <div class="ph-bar"><span class="ph-title" id="ph-heading">从照片里摘花</span>
    <button class="ph-close" type="button" aria-label="取消导入">×</button></div>
  <div class="ph-main">
    <div class="ph-figure">
      <div class="ph-mount"><canvas class="ph-camera" tabindex="0" aria-label="选取花朵，方向键移动，空格确认" aria-describedby="ph-help"></canvas></div>
      <div class="ph-tools" role="group" aria-label="取花方式">
        <button data-mode="pick" type="button">点选</button><button data-mode="crop" type="button">框选</button>
        <button data-mode="keep" type="button">补回</button><button data-mode="erase" type="button">擦除</button>
        <span class="ph-space"></span>
        <button class="ph-undo" type="button">撤销</button><button class="ph-again" type="button">重置</button>
      </div>
      <label class="ph-adjust"><span></span><input type="range" min="0" max="100" value="58"></label>
      <div class="ph-note ph-advice" id="ph-help" role="status"></div>
    </div>
    <div class="ph-side">
      <div class="ph-preview"><canvas aria-label="透明花材预览"></canvas></div>
      <div class="ph-row"><label>立体花型<select>${Object.entries(catalog)
        .map(([key, name]) => '<option value="' + key + '">' + name + '</option>')
        .join('')}</select></label>
        <label class="ph-paint">花色<input type="color"></label></div>
      <label>花名<input type="text" maxlength="12" autocomplete="off" spellcheck="false" placeholder="为花朵取名"></label>
      <div class="ph-note ph-tip"></div>
    </div>
  </div>
  <div class="ph-end"><span class="ph-note">仅在本机处理，照片不会上传。</span>
    <button class="ph-ok" type="button">收入相册</button></div>`
  return dialog
}

const clamp = (x, limit) => Math.max(0, Math.min(Math.round(x), limit - 1))
const copyState = (s) => ({ ...s, mask: s.mask.slice() })
function brush(image, mask, p, q, radius, keep) {
  const { width: w, height: h, data } = image
  const count = Math.ceil(Math.hypot(p.x - q.x, p.y - q.y) / Math.max(1, radius * 0.45)) || 1
  for (let n = 0; n <= count; n++) {
    const cx = p.x + ((q.x - p.x) * n) / count,
      cy = p.y + ((q.y - p.y) * n) / count
    for (let y = clamp(cy - radius, h); y <= clamp(cy + radius, h); y++)
      for (let x = clamp(cx - radius, w); x <= clamp(cx + radius, w); x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 > radius * radius) continue
        mask[y * w + x] = keep ? data[4 * (y * w + x) + 3] : 0
      }
  }
}

export async function openPhotoLab(file) {
  const { image, photo } = await decodePhoto(file)
  const { width: w, height: h } = image
  const dialog = buildDialog()
  const el = (q) => dialog.querySelector(q)
  const camera = el('.ph-camera'),
    ctx = camera.getContext('2d')
  const preview = el('.ph-preview canvas'),
    previewCtx = preview.getContext('2d')
  const tools = dialog.querySelectorAll('button[data-mode]')
  const kind = el('select'),
    color = el('[type=color]'),
    name = el('[type=text]'),
    range = el('[type=range]')
  const ok = el('.ph-ok'),
    undo = el('.ph-undo'),
    help = el('.ph-advice')
  const history = []
  const tips = {
    pick: '点一下要摘的花瓣。画面复杂时，先框住一朵花。',
    crop: '在照片上拖出矩形，单独选取框内的花朵。',
    keep: '涂过花瓣边缘，补回需要保留的部分。',
    erase: '涂过不需要的背景，把它擦掉。',
  }
  const initial = () => {
    const seed = chooseSeed(image),
      strength = 58
    return { seed, strength, mask: isolate(image, seed, strength), box: undefined }
  }
  let state = initial(),
    mode = 'pick',
    drag = null,
    radius = 12,
    latest = null,
    keyboard = null
  let changedColor = false,
    changedKind = false,
    changedName = false
  camera.width = w
  camera.height = h
  const overlay = ctx.createImageData(w, h)
  function save(reset = false) {
    history.push({
      selection: copyState(state),
      fields: reset
        ? { name: name.value, color: color.value, kind: kind.value, changedName, changedKind, changedColor }
        : null,
    })
    if (history.length > 18) history.shift()
    undo.disabled = false
  }
  function render(cursor = keyboard) {
    const { data } = overlay
    for (let i = 0; i < w * h; i++) {
      const a = 0.65 * (1 - state.mask[i] / 255),
        k = i * 4
      data[k] = image.data[k] * (1 - a) + 26 * a
      data[k + 1] = image.data[k + 1] * (1 - a) + 35 * a
      data[k + 2] = image.data[k + 2] * (1 - a) + 30 * a
      data[k + 3] = image.data[k + 3]
    }
    ctx.putImageData(overlay, 0, 0)
    ctx.save()
    const rect =
      drag?.mode === 'crop'
        ? { x: drag.start.x, y: drag.start.y, w: drag.last.x - drag.start.x, h: drag.last.y - drag.start.y }
        : state.box
    if (rect) {
      ctx.strokeStyle = '#203527'
      ctx.lineWidth = 2
      ctx.strokeRect(rect.x, rect.y, rect.w, rect.h)
      ctx.setLineDash([4, 4])
      ctx.strokeStyle = 'white'
      ctx.strokeRect(rect.x, rect.y, rect.w, rect.h)
      ctx.setLineDash([])
    }
    if (cursor && (cursor === keyboard || mode === 'erase' || mode === 'keep')) {
      ctx.beginPath()
      ctx.arc(cursor.x, cursor.y, mode === 'erase' || mode === 'keep' ? radius : 5, 0, Math.PI * 2)
      ctx.lineWidth = 2.3
      ctx.strokeStyle = '#203527'
      ctx.stroke()
      ctx.lineWidth = 1
      ctx.strokeStyle = 'white'
      ctx.stroke()
    }
    ctx.restore()
  }
  function inspect() {
    render()
    const info = inspectMask(image, state.mask)
    latest = null
    ok.disabled = !info || info.total < 12
    undo.disabled = history.length === 0
    previewCtx.clearRect(0, 0, preview.width, preview.height)
    if (ok.disabled) {
      help.textContent = '没有选到完整的花。换个位置点选，或用补回笔刷涂抹。'
      el('.ph-tip').textContent = ''
      return
    }
    latest = region(image, state.mask, info)
    preview.width = latest.copy.width
    preview.height = latest.copy.height
    previewCtx.drawImage(latest.copy, 0, 0)
    const best = suggest(image, state.mask, info)
    if (!changedKind) kind.value = best
    if (!changedName) name.value = catalog[kind.value]
    if (!changedColor) color.value = info.color
    el('.ph-tip').textContent = '按颜色和轮廓推荐了「' + catalog[best] + '」花型。可改成其他花型或颜色。'
    help.textContent = tips[mode]
  }
  function use(next) {
    mode = next
    tools.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)))
    el('.ph-adjust').hidden = mode === 'crop'
    const pen = mode === 'keep' || mode === 'erase'
    el('.ph-adjust span').textContent = pen ? '笔刷大小' : '选取范围'
    range.min = pen ? '1' : '0'
    range.max = pen ? '52' : '100'
    range.value = pen ? radius : state.strength
    help.textContent = tips[mode]
  }
  function pickAt(point) {
    const b = state.box
    if (b && (point.x < b.x || point.y < b.y || point.x >= b.x + b.w || point.y >= b.y + b.h))
      state.box = undefined
    state.seed = point
    state.mask = isolate(image, point, state.strength, state.box)
  }
  function stepBack() {
    if (!history.length) return
    const { selection, fields } = history.pop()
    state = selection
    if (fields) {
      name.value = fields.name
      kind.value = fields.kind
      color.value = fields.color
      changedName = fields.changedName
      changedKind = fields.changedKind
      changedColor = fields.changedColor
    }
    use(mode)
    inspect()
  }
  function crop(start, end) {
    const box = {
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      w: Math.abs(start.x - end.x) + 1,
      h: Math.abs(start.y - end.y) + 1,
    }
    if (box.w < 5 || box.h < 5) {
      stepBack()
      return
    }
    state.box = box
    pickAt(chooseSeed(image, state.box))
    use('pick')
  }
  const point = (e) => {
    const r = camera.getBoundingClientRect()
    return {
      x: clamp(((e.clientX - r.left) / r.width) * w, w),
      y: clamp(((e.clientY - r.top) / r.height) * h, h),
    }
  }
  camera.onpointerdown = (e) => {
    if (drag || e.button !== 0) return
    e.preventDefault()
    keyboard = null
    camera.setPointerCapture(e.pointerId)
    const p = point(e)
    drag = { id: e.pointerId, mode, start: p, last: p }
    save()
    if (mode === 'pick') pickAt(p)
    if (mode === 'keep' || mode === 'erase') brush(image, state.mask, p, p, radius, mode === 'keep')
    render(p)
  }
  camera.onpointermove = (e) => {
    keyboard = null
    const p = point(e)
    if (!drag) {
      if (mode === 'keep' || mode === 'erase') render(p)
      return
    }
    if (drag.id !== e.pointerId) return
    if (drag.mode === 'keep' || drag.mode === 'erase')
      brush(image, state.mask, drag.last, p, radius, drag.mode === 'keep')
    drag.last = p
    render(p)
  }
  camera.onpointerleave = () => {
    if (!drag) render()
  }
  camera.onpointerup = (e) => {
    if (!drag || drag.id !== e.pointerId) return
    const { start, mode: action } = drag,
      p = point(e)
    drag = null
    if (action === 'crop') crop(start, p)
    inspect()
  }
  camera.onlostpointercapture = camera.onpointercancel = (e) => {
    if (drag?.id === e.pointerId) {
      drag = null
      stepBack()
    }
  }
  camera.onkeydown = (e) => {
    if (drag && drag.id !== -1) return
    const arrow = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]
    if (arrow) {
      e.preventDefault()
      const p = keyboard || state.seed,
        step = e.shiftKey ? 18 : 3
      keyboard = { x: clamp(p.x + arrow[0] * step, w), y: clamp(p.y + arrow[1] * step, h) }
      if (drag) drag.last = keyboard
      render()
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      if (!drag) save()
      const p = keyboard || state.seed
      if (mode === 'keep' || mode === 'erase') brush(image, state.mask, p, p, radius, mode === 'keep')
      else if (mode === 'crop') {
        if (!drag) {
          drag = { mode, start: p, last: p, id: -1 }
          render()
          return
        }
        const start = drag.start
        drag = null
        crop(start, p)
      } else pickAt(p)
      inspect()
    }
  }
  for (const b of tools)
    b.onclick = () => {
      drag = null
      use(b.dataset.mode)
      render()
    }
  undo.onclick = () => {
    drag = null
    stepBack()
  }
  el('.ph-again').onclick = () => {
    save(true)
    drag = null
    keyboard = null
    changedColor = changedKind = changedName = false
    state = initial()
    use('pick')
    inspect()
  }
  range.oninput = () => {
    if (mode === 'pick') help.textContent = '松开后会重新分割照片，可撤销。'
    else radius = range.valueAsNumber
  }
  range.onchange = () => {
    if (mode !== 'pick') return
    save()
    state.strength = range.valueAsNumber
    pickAt(state.seed)
    inspect()
  }
  kind.onchange = () => {
    changedKind = true
    if (!changedName) name.value = catalog[kind.value]
  }
  name.oninput = () => {
    changedName = true
  }
  color.oninput = () => {
    changedColor = true
  }
  dialog.onkeydown = (e) => {
    e.stopPropagation()
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && e.target !== name) {
      e.preventDefault()
      drag = null
      stepBack()
    }
  }
  dialog.onkeyup = (e) => e.stopPropagation()
  use('pick')
  inspect()
  document.body.append(dialog)
  return new Promise((resolve, reject) => {
    let output = null
    dialog.onclose = () => {
      dialog.remove()
      resolve(output)
    }
    el('.ph-close').onclick = () => dialog.close()
    ok.onclick = () => {
      if (!latest || drag) return
      const { bounds, hotspot, copy } = latest
      output = {
        kind: kind.value,
        color: color.value,
        name: name.value.trim() || catalog[kind.value],
        cut: copy.toDataURL('image/webp', 0.94),
        photo,
        bounds,
        hotspot,
      }
      dialog.close()
    }
    try {
      dialog.showModal()
    } catch (error) {
      dialog.remove()
      reject(error)
    }
  })
}
