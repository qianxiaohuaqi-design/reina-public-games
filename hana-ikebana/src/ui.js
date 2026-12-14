import {
  createElement,
  Undo2,
  Redo2,
  Camera,
  Gift,
  Bookmark,
  LibraryBig,
  Sun,
  Volume2,
  VolumeX,
  Scissors,
  Flower2,
  Leaf,
  Amphora,
  Maximize,
  Minimize,
  CircleHelp,
  X,
  Plus,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  RotateCcw,
  Trash2,
  Copy,
  Check,
  Settings2,
  Hand,
  Droplets,
  Move,
  Save,
  Download,
  PenLine,
  Images,
  House,
  Expand,
  Focus,
  Wind,
  Compass,
  Share2,
  BookOpen,
  Upload,
  Music,
  Pause,
  Play,
  Aperture,
  Ellipsis,
  Brush,
  ChevronDown,
  RotateCw,
  ArrowLeft,
  ArrowUp,
  ArrowRight,
  ArrowDown,
  EyeOff,
  Eye,
  Heart,
  MailOpen,
  ExternalLink,
  FlipHorizontal2,
  Palette,
  SlidersHorizontal,
  Armchair,
} from 'lucide'
const icons = {
  Undo2,
  Redo2,
  Camera,
  Gift,
  Bookmark,
  LibraryBig,
  Sun,
  Volume2,
  VolumeX,
  Scissors,
  Flower2,
  Leaf,
  Amphora,
  Maximize,
  Minimize,
  CircleHelp,
  X,
  Plus,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  RotateCcw,
  Trash2,
  Copy,
  Check,
  Settings2,
  Hand,
  Droplets,
  Move,
  Save,
  Download,
  PenLine,
  Images,
  House,
  Expand,
  Focus,
  Wind,
  Compass,
  Share2,
  BookOpen,
  Upload,
  Music,
  Pause,
  Play,
  Aperture,
  Ellipsis,
  Brush,
  ChevronDown,
  RotateCw,
  ArrowLeft,
  ArrowUp,
  ArrowRight,
  ArrowDown,
  EyeOff,
  Eye,
  Heart,
  MailOpen,
  ExternalLink,
  FlipHorizontal2,
  Palette,
  SlidersHorizontal,
  Armchair,
}
export const $ = (id) => document.getElementById(id)
export const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
// The desk tools are engraved in the same fine line as the HANA sprig on the book.
const engravings = {
  Sprig:
    '<path d="M10.5 23c4-5 4.2-11.4-.8-15.5m3.8 8.8c4.8-1.8 6.6-5.3 6.2-9.3M12.5 19C9 18.9 5.2 16 4 12.1c3.8.1 7.5 2.9 8.5 6.9ZM11 22c1.9-3.3 5.5-4.6 9.1-4.3-1.6 2.4-4 4.4-9.1 4.3Z"/><path class="wash" d="M10.8 9.1C7.7 10 4.3 7.6 3.8 4c1.4 0 2.7.4 3.7 1.1C7.3 3.7 7.9 2.2 9 1.6c1.5.5 2.2 2 2.2 3.2.8-1.2 2.1-1.6 3.3-1.7-.1 3.4-1.4 5.3-3.7 6zM19.8 8c-2-.8-1.6-3.4-.2-4.5 1.4.3 2.4 2.8.2 4.5Z"/>',
  Porcelain:
    '<path d="M5.8 2.8H18c-2.3 2.9-2.4 5.7-.4 8.2 2.9 3.7 2.4 7-1 10H7.4c-3.5-3-4-6.3-1-10 2-2.5 1.9-5.3-.6-8.2Z"/><path d="M8.6 5.8h6.8M7.9 22.2h8.2m-6-10.9C8.4 13 8 15 8.5 17.5"/>',
  Shears:
    '<path d="M9.2 16.1 20 2.5c-2.5 8.4-6.2 9-10.8 13.6Zm5.6 0L4 2.5c2.5 8.4 6.2 9 10.8 13.6Z"/><ellipse cx="6" cy="18" rx="4.8" ry="2.9" transform="rotate(-41 6 18)"/><ellipse cx="18" cy="18" rx="4.8" ry="2.9" transform="rotate(41 18 18)"/><circle cx="12" cy="12.3" r="1.3" fill="var(--paper)"/>',
  Daylight:
    '<circle cx="12" cy="12" r="5"/><path d="M12 1.3v3.3M12 19.4v3.3m10.7-10.7h-3.3M4.6 12H1.3M4.4 4.4l2.4 2.4m10.4 10.4 2.4 2.4m0-15.2-2.4 2.4M6.8 17.2l-2.4 2.4M8 2.5l.5 1.2M16 20.4l.5 1.2M2.4 16.2l1.1-.4m17-7.4 1.1-.5"/>',
  Lens: '<rect x="1.5" y="6.5" width="21" height="14.5" rx="2.4"/><circle cx="12" cy="13.9" r="5.1"/><path d="M9.3 13.9c0-1.6 1.2-2.8 2.7-2.8M7.4 6l1.7-3h5.8l1.7 3M4.2 4.5h1.5M19 9.3h.5"/>',
  Parcel:
    '<path d="M1.7 8.2H22.3v4.4H1.7zM3.5 13V21.5H20.5V13M11 8.2V21.5M13 8.2V21.5"/><path class="wash" d="M12 8.2c-1-5-4.4-7.1-6.4-5-2.4 2.6.3 5 6.4 5 1-5 4.4-7.1 6.4-5 2.4 2.6-.3 5-6.4 5Z"/>',
}
const cache = Object.create(null)
export function icon(name) {
  if (!name) return ''
  if (!cache[name])
    cache[name] = engravings[name]
      ? `<svg xmlns="http://www.w3.org/2000/svg" class="engraved" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${engravings[name]}</svg>`
      : createElement(icons[name], { 'aria-hidden': 'true' }).outerHTML
  return cache[name]
}
export function btn(action, label, glyph = '', cls = '', extra = '') {
  return `<button type="button" data-action="${esc(action)}" class="${cls}" aria-label="${esc(label)}" title="${esc(label)}" ${extra}>${icon(glyph)}<span>${esc(label)}</span></button>`
}
export const ico = (a, l, i, c = '', e = '') => btn(a, l, i, 'ico ' + c, e)
export function range(key, title, min, max, step, value, unit = '') {
  return `<label class="slide"><span>${title}</span><input aria-label="${title}" data-range="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"><output data-unit="${unit}">${Number(value).toFixed(step < 1 ? 1 : 0)}${unit}</output></label>`
}
export const choice = (act, opts, v) =>
  `<div class="choices" data-choices="${esc(act)}">${Object.entries(opts)
    .map(([id, n]) =>
      btn(
        act + ':' + id,
        n,
        '',
        id === String(v) ? 'chosen' : '',
        'aria-pressed="' + (id === String(v)) + '"',
      ),
    )
    .join('')}</div>`
export const line = (...items) => `<div class="row line">${items.join('')}</div>`
export const heading = (s) => `<h3>${s}</h3>`
export const hint = (s) => `<p class="hint">${s}</p>`
function markRange(input) {
  const pct = ((input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100
  input.style.setProperty('--pct', pct + '%')
}
function focusIn(el) {
  const node = document.activeElement
  if (!el.contains(node) || !node.matches(':focus-visible')) return null
  return node.dataset.action
    ? ['action', node.dataset.action]
    : node.dataset.range
      ? ['range', node.dataset.range]
      : null
}
function restoreFocus(el, focus) {
  if (!focus) return
  const [key, id] = focus
  const target = [...el.querySelectorAll('[data-' + key + ']')].find(
    (n) => n.dataset[key] === id && !n.disabled,
  )
  target?.focus({ preventScroll: true })
}
export function sheet(title, content, keep = false, { panel, side = 'right', onReady } = {}) {
  const el = $('sheet')
  const same = !el.hidden && el.dataset.panel === panel
  const scroll = same && keep ? el.querySelector('.paper')?.scrollTop : 0
  const expanded = same && keep && !!el.querySelector('details[open]')
  const focus = same && focusIn(el)
  const moveFocus = !same && document.activeElement.matches('button:focus-visible,summary:focus-visible')
  el.dataset.panel = panel
  el.dataset.side = side
  el.classList.toggle('switching', !same && !el.hidden)
  el.innerHTML = `<div class="sheetTop"><h2 id="panelTitle">${esc(title)}</h2>${ico('close', '关闭', 'X')}</div><div class="paper">${content}</div>`
  el.hidden = false
  const paper = el.querySelector('.paper')
  const details = el.querySelector('details')
  if (details) {
    details.open = expanded
    details.addEventListener('toggle', () => {
      if (details.open && paper.scrollTop === 0 && paper.scrollHeight > paper.clientHeight)
        paper.scrollTo({
          top: details.offsetTop - paper.offsetTop,
          behavior: reducedMotion() ? 'auto' : 'smooth',
        })
    })
  }
  for (const input of el.querySelectorAll('input[type="range"]')) {
    markRange(input)
    input.addEventListener('input', () => markRange(input))
  }
  onReady?.(paper)
  paper.scrollTop = scroll || 0
  if (moveFocus) el.querySelector('[data-action="close"]').focus({ preventScroll: true })
  else restoreFocus(el, focus)
}
function reducedMotion() {
  return $('studio').classList.contains('still') || matchMedia('(prefers-reduced-motion: reduce)').matches
}

let timer
export function toast(v, ms = 2200) {
  clearTimeout(timer)
  $('notice').textContent = v
  $('notice').classList.toggle('on', !!v)
  timer = setTimeout(() => $('notice').classList.remove('on'), ms)
}
export function ask(title, detail, ok = '确定') {
  const el = $('confirm')
  el.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><p>${esc(detail)}</p><div class="row line"><button value="cancel">取消</button><button value="yes" class="primary">${ok}</button></div></form>`
  el.returnValue = ''
  el.showModal()
  return new Promise((r) => {
    el.onclose = () => r(el.returnValue === 'yes')
  })
}
// Replace only groups that changed. Rebuilding all of them on every edit loses
// keyboard focus, interrupts hover transitions and drops captured touch input.
const groups = new WeakMap()
function group(id, html) {
  const el = $(id)
  if (groups.get(el) === html) return
  const focus = focusIn(el)
  el.innerHTML = html
  groups.set(el, html)
  restoreFocus(el, focus)
}
let watchFullscreen = false
function updateFullscreen() {
  const b = $('right').querySelector('[data-action="fullscreen"]')
  if (!b) return
  const full = !!document.fullscreenElement
  const name = full ? '退出全屏' : '全屏'
  b.title = name
  b.setAttribute('aria-label', name)
  b.innerHTML = icon(full ? 'Minimize' : 'Maximize') + '<span>' + name + '</span>'
}
export function frame({
  view,
  paperBackdrop = false,
  panel,
  sound,
  h,
  clipping,
  reading,
  spinning,
  hidden,
  canFull,
  motion = true,
  fine = false,
  pieces = 0,
}) {
  const work = view === 'edit' || view === 'white'
  const room = view === 'room',
    photo = view === 'photo'
  const studio = $('studio')
  if (canFull && !watchFullscreen) {
    watchFullscreen = true
    document.addEventListener('fullscreenchange', updateFullscreen)
  }
  // Slider edits update the undo controls without rebuilding the toolbar.
  for (const [key, can] of [
    ['undo', h.canUndo],
    ['redo', h.canRedo],
  ]) {
    const b = $('actions').querySelector('[data-action="' + key + '"]')
    if (b && b.disabled === can) b.disabled = !can
  }
  studio.dataset.view = view
  studio.dataset.panel = panel || ''
  for (const [k, v] of Object.entries({
    quiet: hidden,
    dark: room || (photo && !paperBackdrop),
    clipping,
    reading,
    still: !motion,
  }))
    studio.classList.toggle(k, !!v)
  const active = (k) => (k === panel ? 'chosen' : '')
  const nav = (v, l) =>
    btn('view:' + v, l, '', v === view ? 'current' : '', 'aria-pressed="' + (v === view) + '"')
  group(
    'views',
    reading
      ? ''
      : photo
        ? btn('back', '退出摄影', 'ArrowLeft')
        : nav('edit', '插花') + nav('white', '纯白') + nav('room', '花房'),
  )
  group(
    'actions',
    (work && !reading
      ? ico('undo', '撤销', 'Undo2', 'undo', h.canUndo ? '' : 'disabled') +
        ico('redo', '重做', 'Redo2', 'redo', h.canRedo ? '' : 'disabled') +
        '<i></i>'
      : '') +
      ico('sound', sound ? '关闭声音' : '打开声音', sound ? 'Volume2' : 'VolumeX') +
      (!reading
        ? ico('save', '保存作品', 'Bookmark', active('save')) +
          btn('library', '作品集', 'LibraryBig', 'library ' + active('library'))
        : ''),
  )
  group(
    'left',
    reading
      ? ''
      : work && view === 'edit'
        ? ico('prev', '上一页', 'ChevronLeft') +
          '<span id="pageNo"></span>' +
          ico('next', '下一页', 'ChevronRight') +
          '<i></i>' +
          ico('upload', '从照片摘花', 'ImagePlus')
        : room || photo
          ? ico('home', '复位视角', 'Focus')
          : '',
  )
  group(
    'right',
    (reading ? '' : ico('help', '使用指南', 'CircleHelp', active('help'))) +
      ico('quiet', hidden ? '显示操作' : '隐藏操作', hidden ? 'Eye' : 'EyeOff') +
      (canFull
        ? ico(
            'fullscreen',
            document.fullscreenElement ? '退出全屏' : '全屏',
            document.fullscreenElement ? 'Minimize' : 'Maximize',
          )
        : ''),
  )
  const dock = (k, title, i, sel) => btn(k, title, i, sel ?? active(k))
  group(
    'dock',
    reading
      ? btn('return', '工作台', 'ArrowLeft') +
          btn('spin', spinning ? '暂停' : '旋转', spinning ? 'Pause' : 'Play') +
          btn('openCard', '读贺卡', 'MailOpen') +
          btn('receive', '收藏花作', 'Heart', 'primary')
      : room
        ? dock('map', '探索', 'Compass') +
          dock('basket', '花篮', 'Leaf') +
          dock('light', '环境', 'Daylight') +
          dock('display', '展台', 'House') +
          dock('view:edit', '回桌', 'Armchair')
        : photo
          ? dock('camera', '镜头', 'Aperture') +
            dock('snapshot', '拍照', 'Lens', 'primary') +
            dock('video', '录制环绕', 'Play')
          : dock('flowers', '花材', 'Sprig') +
            dock('vessel', '花器', 'Porcelain') +
            btn(
              'trim',
              clipping ? '放回' : '修剪',
              'Shears',
              clipping ? 'chosen' : '',
              'aria-pressed="' + !!clipping + '"',
            ) +
            '<i></i>' +
            dock('light', '环境', 'Daylight') +
            dock('shoot', '摄影', 'Lens') +
            dock('gift', '花礼', 'Parcel'),
  )
  group(
    'roomtools',
    room
      ? `<div class="pad">${[
          ['W', '前进', 'ArrowUp'],
          ['A', '左移', 'ArrowLeft'],
          ['S', '后退', 'ArrowDown'],
          ['D', '右移', 'ArrowRight'],
        ]
          .map(([k, l, i]) => ico('move', l, i, '', `data-move="Key${k}"`))
          .join('')}</div>${btn('interact', '互动', 'Hand', 'interact')}`
      : '',
  )
  group(
    'modeTools',
    work && !reading
      ? clipping
        ? btn('fine', '精剪', 'Focus', fine ? 'chosen' : '', 'aria-pressed="' + !!fine + '"') +
          (pieces > 0 ? btn('sweep', '清理', 'Brush') : '')
        : ico('stems', '花枝与构图', 'Leaf', active('stems')) +
          ico('home', '复位视角', 'Focus') +
          ico('clear', '重新创作', 'RotateCcw')
      : '',
  )
  if (!panel) $('sheet').hidden = true
}
