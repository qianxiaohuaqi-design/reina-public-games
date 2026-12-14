export function canvas(w, h) {
  const element = document.createElement('canvas')
  element.width = w
  element.height = h
  return element
}

function dimensions(w, h, longest) {
  const s = Math.min(1, longest / Math.max(w, h))
  return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))]
}

export async function decodePhoto(file) {
  if (
    !(file instanceof Blob) ||
    !file.size ||
    (file.type && !/^image\/(jpeg|png|webp|avif|bmp|gif|heic|heif|jpg)$/i.test(file.type))
  )
    throw Error('请选择 JPG、PNG 或 WebP 等照片。')
  if (file.size > 30 * 1024 * 1024) throw Error('照片超过 30 MB，请压缩后再试。')
  const objectURL = URL.createObjectURL(file)
  try {
    const im = new Image()
    im.src = objectURL
    await im.decode()
    const w = im.naturalWidth,
      h = im.naturalHeight
    if (!w || !h || Math.min(w, h) < 8 || w * h > 88000000) throw RangeError()
    const big = canvas(...dimensions(w, h, 1000))
    const g = big.getContext('2d')
    g.imageSmoothingQuality = 'high'
    g.drawImage(im, 0, 0, big.width, big.height)
    const small = canvas(...dimensions(w, h, 512))
    const gs = small.getContext('2d')
    gs.imageSmoothingQuality = 'high'
    gs.drawImage(big, 0, 0, small.width, small.height)
    g.globalCompositeOperation = 'destination-over'
    g.fillStyle = '#fcfaf6'
    g.fillRect(0, 0, big.width, big.height)
    return {
      image: gs.getImageData(0, 0, small.width, small.height),
      photo: big.toDataURL('image/jpeg', 0.84),
    }
  } catch (e) {
    if (e instanceof RangeError) throw Error('照片边长至少要有 8 像素，总像素请控制在 8800 万以内。')
    throw Error('无法读取这张照片，请试试 JPG、PNG 或 WebP。')
  } finally {
    URL.revokeObjectURL(objectURL)
  }
}

export function region(image, mask, info) {
  const { width: w, height: h, data } = image
  const x = Math.max(0, info.x - 2),
    y = Math.max(0, info.y - 2)
  const width = Math.min(w, info.x + info.w + 2) - x,
    height = Math.min(h, info.y + info.h + 2) - y
  const copy = canvas(width, height),
    g = copy.getContext('2d')
  const part = g.createImageData(width, height)
  let anchorX = info.cx,
    anchorY = info.cy,
    nearest = Infinity
  for (let j = 0; j < height; j++)
    for (let k = 0; k < width; k++) {
      const i = (y + j) * w + x + k,
        n = 4 * (j * width + k)
      if (!mask[i]) continue
      const distance = (y + j - info.cy) ** 2 + (x + k - info.cx) ** 2
      if (mask[i] > 89 && distance < nearest) {
        anchorX = x + k
        anchorY = y + j
        nearest = distance
      }
      part.data[n] = data[i * 4]
      part.data[n + 1] = data[i * 4 + 1]
      part.data[n + 2] = data[i * 4 + 2]
      part.data[n + 3] = mask[i]
    }
  g.putImageData(part, 0, 0)
  return {
    copy,
    bounds: [x / w, y / h, width / w, height / h],
    hotspot: [(anchorX + 0.5) / w, (anchorY + 0.5) / h],
  }
}
