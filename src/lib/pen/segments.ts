/** Straight edges in a photo and the vanishing points they run to: what tells walls and roofs apart. */
import type { Vec2 } from '../math/vec'

export interface Segment {
  a: Vec2
  b: Vec2
  length: number
  /** Direction, 0 to π. */
  angle: number
}

export interface Gradient {
  gx: Float32Array
  gy: Float32Array
  mag: Float32Array
}

export function gradient(L: Float32Array, w: number, h: number): Gradient {
  const n = w * h
  const [gx, gy, mag] = [new Float32Array(n), new Float32Array(n), new Float32Array(n)]
  const at = (i: number) => L[i] as number
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const a = at(i + 1 - w) + 2 * at(i + 1) + at(i + 1 + w) - at(i - 1 - w) - 2 * at(i - 1) - at(i - 1 + w)
      const b = at(i + w - 1) + 2 * at(i + w) + at(i + w + 1) - at(i - w - 1) - 2 * at(i - w) - at(i - w + 1)
      gx[i] = a / 8
      gy[i] = b / 8
      mag[i] = Math.hypot(a, b) / 8
    }
  return { gx, gy, mag }
}

/** The value that a share of the numbers lies below. */
export function quantile(v: Float32Array, q: number): number {
  const s = Float32Array.from({ length: Math.min(v.length, 20000) }, (_, i) => v[Math.floor((i * v.length) / Math.min(v.length, 20000))] as number).sort()
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0
}

/** Grow regions of pixels whose edges point the same way, and keep the ones that are long and thin. */
export function findSegments(L: Float32Array, w: number, h: number, least = Math.max(w, h) * 0.035): Segment[] {
  const { gx, gy, mag } = gradient(L, w, h)
  const floor = Math.max(0.9, quantile(mag, 0.72))
  const used = new Uint8Array(w * h)
  const order = Array.from({ length: w * h }, (_, i) => i).filter((i) => (mag[i] as number) > floor).sort((a, b) => (mag[b] as number) - (mag[a] as number))
  const out: Segment[] = []
  const tol = Math.cos((20 * Math.PI) / 180)
  for (const start of order) {
    if (used[start]) continue
    let [dx, dy] = [gx[start] as number, gy[start] as number]
    const region = [start]
    used[start] = 1
    for (let k = 0; k < region.length && region.length < 6000; k++) {
      const i = region[k] as number
      const x = i % w
      for (let oy = -1; oy <= 1; oy++)
        for (let ox = -1; ox <= 1; ox++) {
          const j = i + oy * w + ox
          if (x + ox < 0 || x + ox >= w || j < 0 || j >= used.length || used[j] || (mag[j] as number) < floor) continue
          const d = Math.hypot(dx, dy)
          if (((gx[j] as number) * dx + (gy[j] as number) * dy) / (d * (mag[j] as number)) < tol) continue
          used[j] = 1
          region.push(j)
          dx += gx[j] as number
          dy += gy[j] as number
        }
    }
    if (region.length < least) continue
    // Weighted line through the region.
    let [m, sx, sy] = [0, 0, 0]
    for (const i of region) {
      const q = mag[i] as number
      m += q
      sx += q * (i % w)
      sy += q * Math.floor(i / w)
    }
    sx /= m
    sy /= m
    let [xx, xy, yy] = [0, 0, 0]
    for (const i of region) {
      const q = mag[i] as number
      const [x, y] = [(i % w) - sx, Math.floor(i / w) - sy]
      xx += q * x * x
      xy += q * x * y
      yy += q * y * y
    }
    const t = 0.5 * Math.atan2(2 * xy, xx - yy)
    const [c, s] = [Math.cos(t), Math.sin(t)]
    let [lo, hi, wide] = [Infinity, -Infinity, 0]
    for (const i of region) {
      const [x, y] = [(i % w) - sx, Math.floor(i / w) - sy]
      const along = x * c + y * s
      lo = Math.min(lo, along)
      hi = Math.max(hi, along)
      wide = Math.max(wide, Math.abs(-x * s + y * c))
    }
    const length = hi - lo
    if (length < least || wide > Math.max(3.5, length * 0.1)) continue
    out.push({ a: [sx + c * lo, sy + s * lo], b: [sx + c * hi, sy + s * hi], length, angle: ((t % Math.PI) + Math.PI) % Math.PI })
  }
  return out.sort((p, q) => q.length - p.length)
}

/** A point where receding lines meet, homogeneous, so lines that stay parallel meet at infinity. */
export type Vanish = readonly [number, number, number]

/** Direction from a place in the picture toward a vanishing point. */
export const toward = (v: Vanish, x: number, y: number) => Math.atan2(v[1] - y * v[2], v[0] - x * v[2])

/** Smallest angle between two undirected lines, 0 to π/2. */
export const lineGap = (a: number, b: number) => {
  const d = Math.abs(((a - b) % Math.PI) + Math.PI) % Math.PI
  return Math.min(d, Math.PI - d)
}

export const isUpright = (angle: number) => lineGap(angle, Math.PI / 2) < (17 * Math.PI) / 180

const TOLERANCE = (2.6 * Math.PI) / 180

const isLevel = (angle: number) => lineGap(angle, 0) < (1.3 * Math.PI) / 180

export interface Perspective {
  /** One or two sets of receding lines: usually one per visible wall. */
  points: Vanish[]
  /** For each segment: index of its set, 'upright', or 'slope' for roofs, stairs and gables. */
  groups: (number | 'upright' | 'slope')[]
  /** 0 to 1: how much the straight edges look like a building. */
  built: number
}

export function findPerspective(segments: readonly Segment[], w: number, h: number): Perspective {
  const groups: Perspective['groups'] = segments.map((s) => (isUpright(s.angle) ? 'upright' : 'slope'))
  const points: Vanish[] = []
  const mid = (s: Segment): Vec2 => [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2]
  const total = segments.reduce((t, s) => t + s.length, 0)
  const size = Math.max(w, h)
  const line = (s: Segment): Vanish => [s.a[1] - s.b[1], s.b[0] - s.a[0], s.a[0] * s.b[1] - s.b[0] * s.a[1]]
  const fits = (v: Vanish, s: Segment) => lineGap(toward(v, ...mid(s)), s.angle) < TOLERANCE
  for (let round = 0; round < 2; round++) {
    const free = segments.map((s, i) => ({ s, i })).filter(({ s, i }) => groups[i] === 'slope' && !isLevel(s.angle)).slice(0, 70)
    // A near miss counts for less, so the point settles where most lines truly meet.
    const scoreOf = (v: Vanish) => free.reduce((t, { s }) => t + s.length * Math.max(0, 1 - (lineGap(toward(v, ...mid(s)), s.angle) / TOLERANCE) ** 2), 0)
    let best: Vanish | null = null
    let most = 0
    for (let i = 0; i < free.length; i++)
      for (let j = i + 1; j < free.length; j++) {
        const [p, q] = [line((free[i] as { s: Segment }).s), line((free[j] as { s: Segment }).s)]
        const c: Vanish = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
        const k = Math.hypot(c[0], c[1], c[2] * size) || 1
        const v: Vanish = [c[0] / k, c[1] / k, c[2] / k]
        // Eye level is somewhere near the picture, so receding lines can't meet far above or below it, nor run steeply.
        if (Math.abs(v[2]) * size > 0.02 ? Math.abs(v[1] / v[2] - h / 2) > h * 1.6 : lineGap(Math.atan2(v[1], v[0]), 0) > 0.35) continue
        const score = scoreOf(v)
        if (score > most) {
          most = score
          best = v
        }
      }
    if (!best || most < Math.max(size * 0.35, total * 0.08)) break
    for (let pass = 0; pass < 4; pass++) {
      const v = refine(best, free.map(({ s }) => s).filter((s) => fits(best as Vanish, s)), size)
      if (!v || scoreOf(v) <= most) break
      most = scoreOf(v)
      best = v
    }
    points.push(best)
    for (const { i, s } of segments.map((s, i) => ({ s, i }))) if (groups[i] === 'slope' && fits(best, s)) groups[i] = round
  }
  // Level lines say nothing about a receding wall: a ground line would drag its point away. They do mark a wall seen head-on.
  const level = segments.reduce((t, s, i) => t + (groups[i] === 'slope' && isLevel(s.angle) ? s.length : 0), 0)
  if (points.length < 2 && level > Math.max(size * 0.5, total * 0.12)) {
    points.push([1, 0, 0])
    segments.forEach((s, i) => {
      if (groups[i] === 'slope' && isLevel(s.angle)) groups[i] = points.length - 1
    })
  }
  const share = (on: (g: Perspective['groups'][number]) => boolean) => segments.reduce((t, s, i) => t + (on(groups[i] as 'slope') ? s.length : 0), 0) / (total || 1)
  // Buildings have plenty of straight edge, and both uprights and receding lines among it.
  const enough = clamp01(total / (size * 7)) * clamp01(share((g) => g === 'upright') / 0.18) * clamp01(share((g) => typeof g === 'number') / 0.18)
  return { points, groups, built: enough * (1 - share((g) => g === 'slope')) }
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** The point nearest to all the given lines, each weighed by its length and by how near the point is to it. */
function refine(v: Vanish, segments: readonly Segment[], size: number): Vanish | null {
  if (Math.abs(v[2]) * size < 0.02) return null
  const [x, y] = [v[0] / v[2], v[1] / v[2]]
  let [xx, xy, yy, bx, by] = [0, 0, 0, 0, 0]
  for (const s of segments) {
    const [nx, ny] = [-(s.b[1] - s.a[1]) / s.length, (s.b[0] - s.a[0]) / s.length]
    const c = nx * s.a[0] + ny * s.a[1]
    const w = s.length ** 2 / (Math.hypot((s.a[0] + s.b[0]) / 2 - x, (s.a[1] + s.b[1]) / 2 - y) + 1) ** 2
    xx += w * nx * nx
    xy += w * nx * ny
    yy += w * ny * ny
    bx += w * nx * c
    by += w * ny * c
  }
  const det = xx * yy - xy * xy
  if (Math.abs(det) < 1e-9 * (xx + yy) ** 2) return null
  const p: Vec2 = [(bx * yy - by * xy) / det, (by * xx - bx * xy) / det]
  const k = Math.hypot(p[0], p[1], size)
  return [p[0] / k, p[1] / k, 1 / k]
}
