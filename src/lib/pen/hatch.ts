import type { Vec2 } from '../math/vec'
import { angleAt, type Field } from './field'

/** The same scatter every time, so a photo's plan doesn't change between visits. */
export function dice(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s >>>= 0
    s ^= s >>> 17
    s ^= s << 5
    s >>>= 0
    return s / 4294967296
  }
}

export interface HatchOptions {
  width: number
  height: number
  /** Is this pixel to be hatched? */
  on: (x: number, y: number) => boolean
  field: Field
  /** Added to the field's direction: 0 follows the form, more crosses it. */
  turn: number
  /** Distance between lines. */
  spacing: number
  /** Longest single stroke of the hand. */
  reach: number
  seed: number
}

/** Evenly spaced strokes that follow a direction field and stop at the edge of their area. */
export function hatch(o: HatchOptions): Vec2[][] {
  const { width: w, height: h, spacing: gap } = o
  const rnd = dice(o.seed)
  const step = Math.max(2, Math.min(4, gap * 0.35))
  // Finished strokes, bucketed, so "is anything too close" stays quick.
  const size = gap
  const [cols, rows] = [Math.ceil(w / size), Math.ceil(h / size)]
  const cells: Vec2[][] = Array.from({ length: cols * rows }, () => [])
  const near = (p: Vec2, d: number) => {
    const [i, j] = [Math.floor(p[0] / size), Math.floor(p[1] / size)]
    for (let y = Math.max(0, j - 1); y <= Math.min(rows - 1, j + 1); y++)
      for (let x = Math.max(0, i - 1); x <= Math.min(cols - 1, i + 1); x++)
        for (const q of cells[y * cols + x] as Vec2[]) if ((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 < d * d) return true
    return false
  }
  const ok = (p: Vec2) => p[0] >= 0 && p[1] >= 0 && p[0] < w && p[1] < h && o.on(p[0], p[1])
  const run = (from: Vec2, sign: number, most: number): Vec2[] => {
    const out: Vec2[] = []
    let p = from
    let t = angleAt(o.field, p[0], p[1]) + o.turn
    let [dx, dy] = [Math.cos(t) * sign, Math.sin(t) * sign]
    for (let d = 0; d < most; d += step) {
      t = angleAt(o.field, p[0], p[1]) + o.turn
      let [ex, ey] = [Math.cos(t), Math.sin(t)]
      if (ex * dx + ey * dy < 0) [ex, ey] = [-ex, -ey]
      // A sharp change of plane ends the stroke. The next one starts fresh on the other side.
      if (ex * dx + ey * dy < 0.86) break
      // The hand turns gradually.
      dx = dx * 0.6 + ex * 0.4
      dy = dy * 0.6 + ey * 0.4
      const q: Vec2 = [p[0] + dx * step, p[1] + dy * step]
      if (!ok(q) || near(q, gap * 0.62)) break
      out.push(q)
      p = q
    }
    return out
  }
  const out: Vec2[][] = []
  const lay = (seed: Vec2) => {
    if (!ok(seed) || near(seed, gap * 0.94)) return null
    const most = o.reach * (0.55 + rnd() * 0.45)
    const back = run(seed, -1, most / 2).reverse()
    const line = [...back, seed, ...run(seed, 1, most / 2)]
    if (line.length * step < Math.max(gap * 1.1, 7)) return null
    for (const p of line) (cells[Math.floor(p[1] / size) * cols + Math.floor(p[0] / size)] as Vec2[]).push(p)
    out.push(line)
    return line
  }
  // Each stroke seeds its neighbors one gap away, so rows stay parallel; a loose grid of starts covers the rest.
  const queue: Vec2[][] = []
  const grow = () => {
    while (queue.length) {
      const line = queue.shift() as Vec2[]
      for (let i = 1; i < line.length - 1; i += Math.max(2, Math.floor(gap / step))) {
        const [a, b] = [line[i - 1] as Vec2, line[i + 1] as Vec2]
        const m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        const n: Vec2 = [-(b[1] - a[1]) / m, (b[0] - a[0]) / m]
        for (const s of [1, -1]) {
          const next = lay([(line[i] as Vec2)[0] + n[0] * gap * s, (line[i] as Vec2)[1] + n[1] * gap * s])
          if (next) queue.push(next)
        }
      }
    }
  }
  const stride = gap * 1.7
  for (let y = stride / 2; y < h; y += stride)
    for (let x = stride / 2; x < w; x += stride) {
      const line = lay([x + (rnd() - 0.5) * gap, y + (rnd() - 0.5) * gap])
      if (line) {
        queue.push(line)
        grow()
      }
    }
  return out
}
