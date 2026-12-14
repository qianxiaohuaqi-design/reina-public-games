import * as T from 'three'
export function download(blob, file) {
  if (!blob) throw Error('导出失败，请降低分辨率后重试。')
  const link = document.createElement('a')
  link.download = file
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}
// Accumulate physical lens samples around the focus plane. Each remains a real 3D render.
export async function photograph(g, longEdge = 2560, transparent = false) {
  const { renderer: r, camera, scene, photo } = g
  const { width, height } = r.getSize(new T.Vector2()),
    dpr = r.getPixelRatio(),
    bg = scene.background
  const k = longEdge / Math.max(width, height),
    w = Math.round(width * k),
    h = Math.round(height * k)
  const buffer = document.createElement('canvas')
  buffer.width = w
  buffer.height = h
  // Avoid 8-bit additive rounding, which turns a white studio grey across lens samples.
  const ctx = buffer.getContext('2d', photo.aperture ? { colorType: 'float16' } : {})
  const original = camera.position.clone(),
    offset = camera.filmOffset
  const target = g.arrangement.localToWorld(photo.anchor?.clone() ?? new T.Vector3(0, photo.focus, 0))
  const focal = Math.max(0.05, target.sub(original).dot(camera.getWorldDirection(new T.Vector3())))
  const aperture = photo.aperture * 0.00032
  const count = aperture ? 18 : 1
  try {
    g.paused = true
    r.setPixelRatio(1)
    r.setSize(w, h, false)
    if (transparent) {
      scene.background = null
      r.setClearColor(0x000000, 0)
    }
    for (let i = 0; i < count; i++) {
      const a = 2.39996 * i,
        rad = aperture * Math.sqrt(i / count)
      const x = Math.cos(a) * rad,
        y = Math.sin(a) * rad
      const scale = h / (2 * Math.tan((camera.fov * Math.PI) / 360) * Math.max(0.05, focal))
      camera.position.copy(original)
      camera.translateX(x)
      camera.translateY(y)
      camera.setViewOffset(w, h, -x * scale, y * scale, w, h)
      r.render(scene, camera)
      ctx.globalCompositeOperation = transparent ? 'lighter' : 'source-over'
      ctx.globalAlpha = transparent ? 1 / count : 1 / (i + 1)
      ctx.drawImage(r.domElement, 0, 0, w, h)
    }
  } finally {
    camera.position.copy(original)
    camera.clearViewOffset()
    camera.filmOffset = offset
    scene.background = bg
    r.setPixelRatio(dpr)
    r.setSize(width, height, false)
    g.paused = false
  }
  const blob = await new Promise((res) => buffer.toBlob(res, 'image/png'))
  download(blob, '拾花-' + Date.now() + '.png')
}
export async function orbitClip(g, notify) {
  if (!window.MediaRecorder || !g.renderer.domElement.captureStream)
    throw Error('此浏览器无法录制，请使用 Chrome 或 Edge。')
  const video = g.renderer.domElement.captureStream(30)
  const type = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find((t) =>
    MediaRecorder.isTypeSupported(t),
  )
  const rec = new MediaRecorder(video, { mimeType: type || '', videoBitsPerSecond: 9000000 }),
    chunks = []
  const done = new Promise((res, rej) => {
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    rec.onstop = res
    rec.onerror = rej
  })
  const yaw = g.orbit.yaw
  try {
    rec.start()
    const begin = performance.now()
    await new Promise((resolve) => {
      const loop = (t) => {
        const v = Math.min(1, (t - begin) / 8500)
        g.orbit.yaw = yaw + Math.PI * 2 * v
        notify(1 - v)
        if (v === 1 || document.hidden) resolve()
        else requestAnimationFrame(loop)
      }
      requestAnimationFrame(loop)
    })
    rec.stop()
    await done
    if (!chunks.length) throw Error('未录到画面。')
    const ext = rec.mimeType.includes('mp4') ? 'mp4' : 'webm'
    download(new Blob(chunks, { type: rec.mimeType }), '拾花-环绕.' + ext)
  } finally {
    video.getTracks().forEach((t) => t.stop())
    g.orbit.yaw = yaw
  }
}
