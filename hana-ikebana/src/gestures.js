import { liftPhoto } from './album.js'
import { Vector3 } from 'three'
import { catalog, alterStem, clamp, settle } from './model.js'
import { $, toast } from './ui.js'
export function bindGestures(a, c) {
  const { g, s, audio } = a,
    canvas = $('scene'),
    hover = $('hover')
  const call = (action) => c.act(action).catch(c.error)
  const points = new Map()
  let down = null,
    span = 0,
    pending,
    moveAt = 0
  const markers = g.album.pages.map(() => {
    const p = document.createElement('div')
    p.className = 'pick'
    $('markers').append(p)
    return p
  })
  const cut = document.createElement('img')
  cut.hidden = true
  cut.className = 'photoCut'
  $('markers').append(cut)
  const v = new Vector3()
  const studio = $('studio')
  let lastActivity = performance.now(),
    previewVisible = false,
    bladeAim = null,
    lastHover = null
  function wake() {
    lastActivity = performance.now()
    if (studio.classList.contains('idle')) studio.classList.remove('idle')
  }
  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'focusin'])
    document.addEventListener(type, wake, { passive: true, capture: true })
  const pin = document.createElement('div')
  pin.style.cssText =
    'position:fixed;pointer-events:none;transform:translate(-50%,-50%);width:14px;height:14px;border-radius:50%;border:1px solid #fff;box-shadow:0 0 0 1px #27413299, 0 1px 5px #1c291e42;z-index:2'
  studio.append(pin)
  pin.hidden = true
  function unmark() {
    lastHover = null
    pin.hidden = true
    if (previewVisible) {
      hover.hidden = true
      delete hover.dataset.cut
    }
    previewVisible = false
    bladeAim = null
  }
  function aim(x, y, touch) {
    const point = g.aimCut(x, y, touch, a.fine)
    g.shears.move(x, y, point)
    canvas.style.cursor = 'none'
    previewVisible = true
    bladeAim = point
    pin.hidden = hover.hidden = !point
    if (!point) {
      if (a.h.value.scraps?.length) {
        const scrap = g.pick(x, y)
        if (scrap?.action === 'scrap') {
          hover.hidden = false
          hover.textContent = scrap.label
          hover.style.left = clamp(x, 98, innerWidth - 98) + 'px'
          hover.style.top = Math.max(66, y - 24) + 'px'
        }
      }
      return
    }
    hover.dataset.cut = point.blocked ? 'safe' : point.type
    hover.textContent = point.label
    hover.style.left = clamp(point.x, 112, innerWidth - 112) + 'px'
    hover.style.top = clamp(point.y - (touch ? 52 : 29), 64, innerHeight - 88) + 'px'
    pin.style.left = point.x + 'px'
    pin.style.top = point.y + 'px'
    pin.style.background = point.blocked ? '#efe8df8c' : '#7a9d7630'
  }
  function hand(e, x, y, fromDesk) {
    if (fromDesk) call('trim')
    down = { action: fromDesk ? 'take' : 'clip', id: e.pointerId, x, y, startX: x, startY: y, moved: false }
    aim(x, y, e.pointerType === 'touch')
  }
  // Touch browsers can synthesize a second activation on the replacement dock button.
  let takenPointer = null
  studio.addEventListener(
    'click',
    (e) => {
      if (takenPointer === null || e.detail === 0 || !e.target.closest('[data-action="trim"]')) return
      if (e.pointerId != null && e.pointerId !== takenPointer) return
      takenPointer = null
      e.preventDefault()
      e.stopPropagation()
    },
    true,
  )
  studio.addEventListener('pointerdown', (e) => {
    takenPointer = null
    if (
      e.target.closest('[data-action="trim"]') &&
      !a.block &&
      !a.reading &&
      !a.clip &&
      e.button === 0 &&
      !down
    ) {
      e.preventDefault()
      takenPointer = e.pointerId
      points.set(e.pointerId, { x: e.clientX, y: e.clientY })
      canvas.setPointerCapture(e.pointerId)
      hand(e, e.clientX, e.clientY, true)
    }
  })
  function update() {
    if (lastHover && a.clip && !down) aim(...lastHover)
    lastHover = null
    if (!a.clip) {
      if (previewVisible) unmark()
      if (canvas.style.cursor === 'none') canvas.style.cursor = ''
    }
    if (!a.clip && down && ['clip', 'take'].includes(down.action)) cancel()
    if (
      !a.panel &&
      !a.hidden &&
      !a.clip &&
      !a.block &&
      !down &&
      !a.reading &&
      s.view !== 'room' &&
      performance.now() - lastActivity > 7200 &&
      !document.querySelector('dialog[open]')
    ) {
      if (!studio.classList.contains('idle')) {
        studio.classList.add('idle')
        hover.hidden = true
      }
    }
    markers.forEach((m, i) => {
      m.hidden = s.view !== 'edit' || !!down || a.hidden || a.clip
      if (m.hidden) return
      const page = g.album.pages[i],
        p = g.project(page.localToWorld(v.set(i === 0 ? -0.114 : 0.114, 0.042, 0)))
      m.style.left = p.x + 'px'
      m.style.top = p.y + 'px'
      if (p.hidden || p.y < 100 || p.y > innerHeight - 80) m.hidden = true
    })
    if (pending && down) {
      const action = pending
      pending = null
      action()
    }
  }
  function cancel() {
    if (down?.preview) {
      a.h.cancel()
      g.holdFrame(false)
      g.sync(a.h.value)
    }
    g.clearGhost()
    unmark()
    g.shears.hover(false)
    down = null
    pending = null
    hover.hidden = cut.hidden = true
    cut.style.opacity = ''
    canvas.style.cursor = ''
  }
  function over(hit, x, y) {
    g.shears.hover(hit?.action === 'scissors')
    canvas.style.cursor = a.clip
      ? 'crosshair'
      : hit?.action === 'page' || hit?.action === 'stem'
        ? 'grab'
        : hit
          ? 'pointer'
          : ''
    const label =
      hit?.label ||
      (hit?.action === 'stem'
        ? (a.clip ? '修剪' : '') + catalog[a.h.value.stems.find((f) => f.id === hit.id)?.kind]
        : '')
    hover.hidden = !label || !!a.hidden || !!a.reading || !!a.panel
    if (hover.hidden) return
    hover.textContent = label
    hover.style.left = clamp(x, 90, innerWidth - 90) + 'px'
    hover.style.top = Math.max(55, y - 8) + 'px'
  }
  function pinch() {
    const [p, q] = [...points.values()]
    return Math.hypot(p.x - q.x, p.y - q.y)
  }
  canvas.onpointerdown = (e) => {
    if (a.block || e.button > 2) return
    const { clientX: x, clientY: y, pointerId: id } = e
    points.set(id, { x, y })
    canvas.setPointerCapture(id)
    if (points.size > 1) {
      cancel()
      span = pinch()
      return
    }
    hover.hidden = true
    if (a.reading && g.orbit.auto) call('spin')
    if (a.clip && e.button === 2) {
      points.delete(id)
      call('trim')
      return
    }
    const hit = a.reading || (a.hidden && !['edit', 'white'].includes(s.view)) ? null : g.pick(x, y)
    if (a.clip && (hit?.action !== 'scrap' || g.aimCut(x, y, e.pointerType === 'touch', a.fine))) {
      hand(e, x, y, false)
      return
    }
    if (a.panel && !['stem', 'camera'].includes(a.panel)) {
      c.open()
      if (!hit || s.view === 'room') return
    }
    const pan = e.shiftKey || e.button !== 0
    if (!pan && hit?.action === 'scissors') {
      hand(e, x, y, true)
      return
    }
    down = {
      x,
      y,
      id,
      startX: x,
      startY: y,
      hit,
      action: pan ? 'pan' : s.view === 'room' ? 'look' : hit?.action || 'orbit',
      pan,
      moved: false,
    }
    if (down.action === 'page') {
      const entry = (hit.entry = liftPhoto(hit))
      if (entry.cut) {
        cut.src = entry.cut
        cut.hidden = false
        cut.style.left = x + 'px'
        cut.style.top = y + 'px'
      }
      audio.play('paper')
    }
    if (down.action === 'stem') {
      const head = g.stemPos(hit.id)
      down.dx = head.x - x
      down.dy = head.y - y
      down.depth = head.depth
    }
    canvas.style.cursor = 'grabbing'
  }
  canvas.onpointermove = (e) => {
    const { clientX: x, clientY: y, pointerId: id } = e
    if (points.has(id)) points.set(id, { x, y })
    if (points.size > 1) {
      const d = pinch()
      if (d > 5 && span > 5) g.zoom(Math.log(span / d) * 900)
      span = d
      return
    }
    if (!down) {
      if (a.clip) {
        lastHover = [x, y, e.pointerType === 'touch']
        return
      }
      if (e.pointerType === 'mouse' && performance.now() - moveAt > 32) {
        moveAt = performance.now()
        over(g.pick(x, y), x, y)
      }
      return
    }
    if (id !== down.id) return
    const d = down
    if (Math.hypot(x - d.startX, y - d.startY) > 5) d.moved = true
    if (!d.moved) return
    if (d.action === 'clip' || d.action === 'take') {
      pending = () => aim(x, y, e.pointerType === 'touch')
    } else if (d.action === 'scrap') {
      if (d.hit.reusable) pending = () => g.showGhost(d.hit.entry, x, y)
    } else if (d.action === 'page') {
      const dist = Math.hypot(x - d.startX, y - d.startY)
      const reach = clamp(innerWidth * 0.22, 118, 248)
      pending = () => g.showGhost(d.hit.entry, x, y, clamp(dist / reach, 0, 1))
      if (d.hit.entry.cut) {
        cut.style.left = x + 'px'
        cut.style.top = y + 'px'
        cut.style.opacity = clamp(1 - dist / (reach * 0.45), 0, 1)
      }
    } else if (d.action === 'stem' && !a.clip) {
      pending = () => {
        const pos = g.position(x + d.dx, y + d.dy, d.hit.id, d.depth)
        if (!pos) return
        if (!d.preview) g.holdFrame(true)
        d.preview = true
        a.h.preview((w) => alterStem(w, d.hit.id, pos))
        g.sync(a.h.value)
      }
    } else g.rotate(x - d.x, y - d.y, d.pan)
    d.x = x
    d.y = y
  }
  function release(e) {
    points.delete(e.pointerId)
    if (!down || e.pointerId !== down.id) return
    if (e.type !== 'pointerup') {
      cancel()
      return
    }
    if (pending) {
      pending()
      pending = null
    }
    const d = down,
      { hit } = d
    down = null
    const lifted = g.liftedPoint
    if (!lifted || !['page', 'scrap'].includes(d.action)) g.clearGhost()
    canvas.style.cursor = ''
    cut.hidden = true
    cut.style.opacity = ''
    if (d.action === 'clip' || d.action === 'take') {
      if (!a.clip) return
      if (d.action === 'take' && !d.moved) {
        g.shears.move(clamp(d.x, 74, innerWidth - 135), Math.min(d.y - 46, innerHeight - 165), null)
      }
      if (d.action === 'clip' || d.moved) {
        aim(e.clientX, e.clientY, e.pointerType === 'touch')
        if (bladeAim && !bladeAim.blocked) c.cut(bladeAim)
        else if (bladeAim?.blocked) toast(bladeAim.label, 1250)
      }
      unmark()
      canvas.style.cursor = 'none'
      return
    }
    if (a.hidden && (!hit || a.reading)) {
      if (!d.moved) call('quiet')
      return
    }
    if (a.reading) return
    if (d.action === 'scrap') {
      if (!d.moved || hit.reusable)
        c.rescue(hit, d.moved ? g.position(e.clientX, e.clientY, a.h.value.nextId) || {} : {}, lifted)
      g.clearGhost()
      return
    }
    if (d.action === 'page') {
      const x = e.clientX,
        y = e.clientY
      if (d.moved) {
        const dest = g.project(g.arrangement.localToWorld(v.set(0, 0.03, 0)))
        const near = Math.abs(x - dest.x) < innerWidth * 0.39 && y < dest.y + innerHeight * 0.14
        if (!near || g.pick(x, y)?.action === 'page') {
          g.clearGhost()
          toast('将花拖到花器上方再松手')
          return
        }
      }
      c.add(hit.entry, d.moved ? g.position(x, y, a.h.value.nextId) || {} : {}, d.moved ? lifted : hit.point)
      g.clearGhost()
    } else if (d.preview) {
      g.holdFrame(false)
      a.h.preview((w) => settle(w, hit.id))
      a.h.finish()
      a.picked = hit.id
      c.finish()
      g.reseat(hit.id)
    } else if (!d.moved) {
      if (s.view === 'photo' && g.autofocus(d.x, d.y)) {
        c.paint(true)
        toast('已对焦 · ' + Math.round(g.photo.focus * 100) + ' cm', 1150)
      } else if (s.view === 'room') c.handleRoom(hit).catch(c.error)
      else if (hit?.action === 'stem') {
        if (!a.clip) c.edit(hit.id)
      } else if (hit?.action === 'pour') call('pour')
      else if (hit?.action === 'scissors') call('trim')
      else if (hit?.action === 'pot') call('vessel')
      else if (hit?.action === 'water') {
        g.touchWater(hit)
        audio.play('water')
      } else if (a.panel) c.open()
    }
  }
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onpointerleave = () => {
    g.shears.hover(false)
    hover.hidden = true
    if (!down) unmark()
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    if (a.block || s.view === 'room' || down) return
    if (g.pick(e.clientX, e.clientY)?.action === 'page' && !a.reading && !a.clip) {
      if (performance.now() - moveAt > 330) {
        call(e.deltaY > 0 ? 'next' : 'prev')
        moveAt = performance.now()
      }
    } else g.zoom(e.deltaY)
  }
  document.addEventListener('keydown', (e) => {
    if (a.block || document.querySelector('dialog[open]')) return
    if (e.code === 'Escape') {
      if (a.clip) {
        cancel()
        call('trim')
        return
      }
      if (down) {
        cancel()
        return
      }
      if (a.hidden) {
        call('quiet')
        return
      }
      if (a.panel || a.clip) c.open()
      else if (!a.reading && s.view !== 'edit') call(s.view === 'photo' ? 'back' : 'view:edit')
      return
    }
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return
    if (e.code === 'KeyH' && !e.ctrlKey) return call('quiet')
    if (a.reading) return
    if (e.ctrlKey || e.metaKey) {
      const k = e.key.toLowerCase()
      if (['s', 'y', 'z'].includes(k)) {
        e.preventDefault()
        call(k === 's' ? 'save' : k === 'y' || e.shiftKey ? 'redo' : 'undo')
      }
      return
    }
    if (s.view === 'room') {
      if (e.code === 'KeyE' && !e.repeat) return call('interact')
      g.keys.add(e.code)
    } else {
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') g.rotate(e.code === 'ArrowLeft' ? -10 : 10, 0)
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown') g.rotate(0, e.code === 'ArrowUp' ? -10 : 10)
      if (e.code === 'Delete' && a.panel === 'stem') call('remove')
    }
  })
  addEventListener('keyup', (e) => g.keys.delete(e.code))
  addEventListener('blur', () => {
    cancel()
    points.clear()
    g.keys.clear()
  })
  $('roomtools').onpointerdown = (e) => {
    const el = e.target.closest('[data-move]')
    if (el) {
      e.preventDefault()
      el.setPointerCapture(e.pointerId)
      g.keys.add(el.dataset.move)
    }
  }
  const stop = (e) => {
    const el = e.target.closest('[data-move]')
    if (el) g.keys.delete(el.dataset.move)
  }
  $('roomtools').onpointerup = $('roomtools').onpointercancel = $('roomtools').onlostpointercapture = stop
  return { update }
}
