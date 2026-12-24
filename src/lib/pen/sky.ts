/** Finds the sky in a photo of buildings, because a pen sketch leaves it as bare paper however dark its blue is. */
import { blur, labPlanes, patches, type Pixels } from '../color/regions'

const CELL = 6
/** How far apart two cells of the same sky can be: wires and thin branches cross it. */
const HOP = 3

/** 1 where there is sky, or null when none is clearly there. */
export function findSky(px: Pixels): Uint8Array | null {
  const { width: w, height: h } = px
  // Softened, so film grain doesn't pass for a wall.
  const planes = labPlanes(px).map((p) => blur(p, w, h, 1)) as [Float32Array, Float32Array, Float32Array]
  const [L, a, b] = planes
  const [cols, rows] = [Math.floor(w / CELL), Math.floor(h / CELL)]
  const mean = planes.map(() => new Float32Array(cols * rows))
  const like = new Uint8Array(cols * rows)
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const k = r * cols + c
      const sum = [0, 0, 0]
      let square = 0
      for (let y = r * CELL; y < (r + 1) * CELL; y++)
        for (let x = c * CELL; x < (c + 1) * CELL; x++) {
          const i = y * w + x
          planes.forEach((p, n) => (sum[n]! += p[i] as number))
          square += (L[i] as number) ** 2
        }
      const [l, ca, cb] = sum.map((s) => s / CELL ** 2) as [number, number, number]
      mean.forEach((m, n) => (m[k] = [l, ca, cb][n] as number))
      const rough = Math.sqrt(Math.max(0, square / CELL ** 2 - l * l))
      const blue = cb < -6 && l > 10
      const bright = l > 68 && Math.hypot(ca, cb) < 12
      if (rough < 1.9 && (blue || bright)) like[k] = 1
    }
  const gap = (i: number, l: number, ca: number, cb: number) => Math.hypot((mean[0]![i] as number) - l, (mean[1]![i] as number) - ca, (mean[2]![i] as number) - cb)
  const between = (i: number, j: number) => gap(i, mean[0]![j] as number, mean[1]![j] as number, mean[2]![j] as number)

  // Spread from the top edge. The color may drift slowly, as a sky does, but not jump, as it does at a wall.
  const on = new Uint8Array(cols * rows)
  const queue: number[] = []
  for (let c = 0; c < cols; c++) if (like[c]) queue.push(c)
  const top = queue.length / cols
  queue.forEach((k) => (on[k] = 1))
  for (let n = 0; n < queue.length; n++) {
    const k = queue[n] as number
    const [c, r] = [k % cols, Math.floor(k / cols)]
    for (let y = Math.max(0, r - HOP); y <= Math.min(rows - 1, r + HOP); y++)
      for (let x = Math.max(0, c - HOP); x <= Math.min(cols - 1, c + HOP); x++) {
        const j = y * cols + x
        if (on[j] || !like[j]) continue
        const far = Math.max(Math.abs(x - c), Math.abs(y - r))
        if (between(j, k) > (far === 1 ? 6 : 3)) continue
        on[j] = 1
        queue.push(j)
      }
  }
  let [sum, blueness, light] = [0, 0, 0]
  on.forEach((v, i) => {
    if (!v) return
    sum++
    blueness += mean[2]![i] as number
    light += mean[0]![i] as number
  })
  // A pale ceiling also touches the top. Real sky is blue, or brighter than any ceiling.
  if (top < 0.15 || sum < cols * rows * 0.04 || !(blueness / sum < -6 || light / sum > 84)) return null

  // Back to pixels: near a sky cell, and either of its color or, like a wire, with sky on both sides.
  const at = (c: number, r: number) => c >= 0 && r >= 0 && c < cols && r < rows && on[r * cols + c] === 1
  const mask = new Uint8Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [c, r] = [Math.min(cols - 1, Math.floor(x / CELL)), Math.min(rows - 1, Math.floor(y / CELL))]
      const i = y * w + x
      let closest = Infinity
      for (let q = -1; q <= 1; q++)
        for (let p = -1; p <= 1; p++)
          if (at(c + p, r + q)) closest = Math.min(closest, gap((r + q) * cols + c + p, L[i] as number, a[i] as number, b[i] as number))
      const crossed = (at(c - 1, r) && at(c + 1, r)) || (at(c, r - 1) && at(c, r + 1)) || (at(c - 1, r - 1) && at(c + 1, r + 1)) || (at(c - 1, r + 1) && at(c + 1, r - 1))
      if (closest < 13 || crossed) mask[i] = 1
    }
  patches(mask, w, h, w * h * 0.0018)
  return mask
}
