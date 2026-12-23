/** Load an image so its pixels can be read. Remote images need CORS or the canvas is tainted. */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    if (/^https?:/.test(src)) img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('This photo could not be loaded.'))
    img.src = src
  })
}

export function fitWithin(w: number, h: number, max: number): { width: number; height: number } {
  const k = Math.min(1, max / Math.max(w, h))
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) }
}

export function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('This browser can’t draw to a canvas.')
  return [canvas, ctx]
}

export function imagePixels(img: HTMLImageElement | ImageBitmap | HTMLCanvasElement, max: number): ImageData {
  const w = 'naturalWidth' in img ? img.naturalWidth : img.width
  const h = 'naturalHeight' in img ? img.naturalHeight : img.height
  const size = fitWithin(w, h, max)
  const [, ctx] = makeCanvas(size.width, size.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, size.width, size.height)
  return ctx.getImageData(0, 0, size.width, size.height)
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The photo could not be saved.'))), 'image/jpeg', quality),
  )
}

/**
 * Decode a file the way the camera meant it, with EXIF rotation applied, and
 * store upright pixels. Every tool can then ignore EXIF completely.
 */
export async function normalizeUpload(
  file: Blob,
): Promise<{ blob: Blob; thumb: Blob; width: number; height: number }> {
  let source: ImageBitmap | HTMLImageElement
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    // Some browsers decode a format in <img> that createImageBitmap refuses.
    const url = URL.createObjectURL(file)
    try {
      source = await loadImage(url)
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  const w = source instanceof HTMLImageElement ? source.naturalWidth : source.width
  const h = source instanceof HTMLImageElement ? source.naturalHeight : source.height
  const draw = async (max: number, quality: number) => {
    const size = fitWithin(w, h, max)
    const [canvas, ctx] = makeCanvas(size.width, size.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, size.width, size.height)
    ctx.drawImage(source, 0, 0, size.width, size.height)
    return { blob: await toBlob(canvas, quality), ...size }
  }
  const full = await draw(2200, 0.9)
  const thumb = await draw(420, 0.8)
  if ('close' in source) source.close()
  return { blob: full.blob, thumb: thumb.blob, width: full.width, height: full.height }
}
