/** Which way to hatch, everywhere in the picture. Angles have no arrowhead: 0 and π are the same stroke. */
import { blur } from '../color/regions'
import { apply, clamp, cross, dot, norm, poseMatrix, scale, add, type Vec2, type Vec3 } from '../math/vec'
import { buildConstruction } from '../loomis/construction'
import type { HeadFit } from '../loomis/fit'
import { gradient, toward, type Perspective, type Segment } from './segments'

/** Directions on a coarse grid, stored as double angles so that opposite strokes agree instead of canceling. */
export interface Field {
  cols: number
  rows: number
  cell: number
  c2: Float32Array
  s2: Float32Array
}

export const angleAt = (f: Field, x: number, y: number): number => {
  const i = clamp(Math.floor(x / f.cell), 0, f.cols - 1)
  const j = clamp(Math.floor(y / f.cell), 0, f.rows - 1)
  const k = j * f.cols + i
  return 0.5 * Math.atan2(f.s2[k] as number, f.c2[k] as number)
}

const CELL = 6
/** A right-hander's easiest stroke, up to the right. Used where the picture says nothing. */
export const EASY = -Math.PI / 4

const empty = (w: number, h: number): Field => {
  const [cols, rows] = [Math.ceil(w / CELL), Math.ceil(h / CELL)]
  return { cols, rows, cell: CELL, c2: new Float32Array(cols * rows), s2: new Float32Array(cols * rows) }
}
const normalize = (f: Field) => {
  for (let k = 0; k < f.c2.length; k++) {
    const m = Math.hypot(f.c2[k] as number, f.s2[k] as number) || 1
    f.c2[k] = (f.c2[k] as number) / m
    f.s2[k] = (f.s2[k] as number) / m
  }
  return f
}

/** From the image alone: strokes run along edges, as the shapes around them do, and fall back to the easy diagonal. */
export function flowField(L: Float32Array, w: number, h: number): Field {
  const f = empty(w, h)
  const { gx, gy } = gradient(blur(blur(L, w, h, 2), w, h, 2), w, h)
  const [a, b] = [new Float32Array(f.c2.length), new Float32Array(f.c2.length)]
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const k = Math.floor(y / CELL) * f.cols + Math.floor(x / CELL)
      const [p, q] = [gx[i] as number, gy[i] as number]
      // The stroke runs across the gradient, hence the minus.
      a[k] = (a[k] as number) - (p * p - q * q)
      b[k] = (b[k] as number) - 2 * p * q
    }
  const soften = (v: Float32Array) => blur(blur(v, f.cols, f.rows, 3), f.cols, f.rows, 3)
  // Tame the strongest edges, or one hard contour would steer everything near it.
  for (let k = 0; k < a.length; k++) {
    const m = Math.hypot(a[k] as number, b[k] as number)
    const t = m > 0 ? Math.sqrt(m) / m : 0
    a[k] = (a[k] as number) * t
    b[k] = (b[k] as number) * t
  }
  const [c2, s2] = [soften(a), soften(b)]
  const mean = c2.reduce((t, v, k) => t + Math.hypot(v, s2[k] as number), 0) / c2.length + 1e-4
  for (let k = 0; k < c2.length; k++) {
    f.c2[k] = (c2[k] as number) + Math.cos(2 * EASY) * mean * 0.5
    f.s2[k] = (s2[k] as number) + Math.sin(2 * EASY) * mean * 0.5
  }
  return normalize(f)
}

/** On buildings: along each wall toward its vanishing point, and down the slope of roofs. */
export function wallField(segments: readonly Segment[], p: Perspective, w: number, h: number): Field {
  const f = empty(w, h)
  if (!segments.length) {
    f.c2.fill(Math.cos(2 * EASY))
    f.s2.fill(Math.sin(2 * EASY))
    return f
  }
  const n = f.c2.length
  const votes = p.points.map(() => new Float32Array(n))
  const slope = [new Float32Array(n), new Float32Array(n), new Float32Array(n)] as const
  const reach = Math.max(w, h) * 0.075
  segments.forEach((s, i) => {
    const g = p.groups[i]
    if (g === 'upright' || g === undefined) return
    const [ux, uy] = [(s.b[0] - s.a[0]) / s.length, (s.b[1] - s.a[1]) / s.length]
    const pad = reach * 2.4
    const [i0, i1] = [Math.floor((Math.min(s.a[0], s.b[0]) - pad) / CELL), Math.ceil((Math.max(s.a[0], s.b[0]) + pad) / CELL)]
    const [j0, j1] = [Math.floor((Math.min(s.a[1], s.b[1]) - pad) / CELL), Math.ceil((Math.max(s.a[1], s.b[1]) + pad) / CELL)]
    for (let r = Math.max(0, j0); r < Math.min(f.rows, j1); r++)
      for (let c = Math.max(0, i0); c < Math.min(f.cols, i1); c++) {
        const [x, y] = [(c + 0.5) * CELL - s.a[0], (r + 0.5) * CELL - s.a[1]]
        const t = clamp(x * ux + y * uy, 0, s.length)
        const d = Math.hypot(x - ux * t, y - uy * t)
        const k = r * f.cols + c
        if (typeof g === 'number') {
          const v = votes[g] as Float32Array
          v[k] = (v[k] as number) + Math.min(s.length, reach * 3) * Math.exp(-((d / reach) ** 2))
        } else {
          // A sloped edge speaks only for what is right beside it.
          const q = Math.min(s.length, reach * 3) * 0.8 * Math.exp(-((d / (reach * 0.5)) ** 2))
          slope[0][k] = (slope[0][k] as number) + q
          slope[1][k] = (slope[1][k] as number) + q * Math.cos(2 * s.angle)
          slope[2][k] = (slope[2][k] as number) + q * Math.sin(2 * s.angle)
        }
      }
  })
  const share = p.points.map((_, g) => segments.reduce((t, s, i) => t + (p.groups[i] === g ? s.length : 0), 0))
  const main = share.indexOf(Math.max(...share))
  for (let r = 0; r < f.rows; r++)
    for (let c = 0; c < f.cols; c++) {
      const k = r * f.cols + c
      const [x, y] = [(c + 0.5) * CELL, (r + 0.5) * CELL]
      let best = main
      let most = 0
      votes.forEach((v, g) => {
        if ((v[k] as number) > most) {
          most = v[k] as number
          best = g
        }
      })
      const lean = slope[0][k] as number
      if (lean > most && lean > 1) {
        f.c2[k] = slope[1][k] as number
        f.s2[k] = slope[2][k] as number
      } else if (best >= 0) {
        const t = toward(p.points[best] as [number, number, number], x, y)
        f.c2[k] = Math.cos(2 * t)
        f.s2[k] = Math.sin(2 * t)
      } else {
        f.c2[k] = Math.cos(2 * EASY)
        f.s2[k] = Math.sin(2 * EASY)
      }
    }
  return normalize(f)
}

const inside = (p: Vec2, poly: readonly Vec2[]) => {
  let on = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = [poly[i] as Vec2, poly[j] as Vec2]
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) on = !on
  }
  return on
}

/**
 * Over a head: each stroke lies flat on the plane it shades and wraps round the head's upright axis,
 * tipped a little so it reads as hatching and not as wrinkles. Everything else keeps the image's own flow.
 */
export function headField(fit: HeadFit, fallback: Field): Field {
  const f: Field = { ...fallback, c2: Float32Array.from(fallback.c2), s2: Float32Array.from(fallback.s2) }
  const m = poseMatrix(fit.pose)
  const c = buildConstruction(fit.shape)
  const up = apply(m, [0, 1, 0])
  const planes = c.planes
    .map((p) => {
      const pts = p.points.map((q) => apply(m, q))
      const mid = pts.reduce((s, q) => add(s, q), [0, 0, 0] as Vec3)
      let n = apply(m, normalOf(p.points))
      const out = scale(mid, 1 / pts.length)
      if (dot(n, out) < 0) n = scale(n, -1)
      return { poly: pts.map((q): Vec2 => [q[0], q[1]]), z: out[2], n }
    })
    .filter((p) => p.n[2] > 0.02)
    .sort((a, b) => b.z - a.z)
  const tip = (32 * Math.PI) / 180
  const stroke = (n: Vec3): Vec2 | null => {
    const round = cross(up, n)
    if (Math.hypot(...round) < 0.12) return null
    const t = norm(round)
    const s = cross(n, t)
    const d = add(scale(t, Math.cos(tip)), scale(s, Math.sin(tip)))
    return Math.hypot(d[0], d[1]) < 0.12 ? null : [d[0], d[1]]
  }
  const R = fit.radius
  for (let r = 0; r < f.rows; r++)
    for (let q = 0; q < f.cols; q++) {
      const p: Vec2 = [((q + 0.5) * f.cell - fit.center[0]) / R, -((r + 0.5) * f.cell - fit.center[1]) / R]
      let n = planes.find((x) => inside(p, x.poly))?.n
      const d = Math.hypot(p[0], p[1])
      // Hair and skull: the ball itself.
      if (!n && d < 1.04) n = [p[0], p[1], Math.sqrt(Math.max(0.02, 1 - d * d))]
      const v = n && stroke(n)
      if (!v) continue
      const t = Math.atan2(-v[1], v[0])
      f.c2[r * f.cols + q] = Math.cos(2 * t)
      f.s2[r * f.cols + q] = Math.sin(2 * t)
    }
  // Neighboring planes keep their own direction, but strokes shouldn't kink within a cell or two.
  f.c2 = blur(f.c2, f.cols, f.rows, 1) as Float32Array<ArrayBuffer>
  f.s2 = blur(f.s2, f.cols, f.rows, 1) as Float32Array<ArrayBuffer>
  return normalize(f)
}

function normalOf(points: readonly Vec3[]): Vec3 {
  let n: Vec3 = [0, 0, 0]
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length] as Vec3
    n = add(n, cross(a, b))
  })
  return norm(n)
}

/** Turn every cell for which `on` is true to one direction. */
export function redirect(f: Field, on: (x: number, y: number) => boolean, angle: number): Field {
  const out: Field = { ...f, c2: Float32Array.from(f.c2), s2: Float32Array.from(f.s2) }
  for (let r = 0; r < f.rows; r++)
    for (let c = 0; c < f.cols; c++)
      if (on((c + 0.5) * f.cell, (r + 0.5) * f.cell)) {
        out.c2[r * f.cols + c] = Math.cos(2 * angle)
        out.s2[r * f.cols + c] = Math.sin(2 * angle)
      }
  return out
}

