import { dist2, type Vec2 } from '../math/vec'

export type CurveKind = 'open' | 'closed' | 'corners'

/** Solve a tridiagonal system in place (Thomas). */
function tridiagonal(a: number[], b: number[], c: number[], d: number[]): number[] {
  const n = b.length
  for (let i = 1; i < n; i++) {
    const m = (a[i] as number) / (b[i - 1] as number)
    b[i] = (b[i] as number) - m * (c[i - 1] as number)
    d[i] = (d[i] as number) - m * (d[i - 1] as number)
  }
  const x = new Array<number>(n).fill(0)
  for (let i = n - 1; i >= 0; i--) x[i] = ((d[i] as number) - (i < n - 1 ? (c[i] as number) * (x[i + 1] as number) : 0)) / (b[i] as number)
  return x
}

/** Second derivatives of a natural cubic spline. */
function natural(t: readonly number[], y: readonly number[]): number[] {
  const n = t.length
  if (n < 3) return new Array<number>(n).fill(0)
  const a: number[] = [0], b: number[] = [1], c: number[] = [0], d: number[] = [0]
  for (let i = 1; i < n - 1; i++) {
    const h0 = (t[i] as number) - (t[i - 1] as number)
    const h1 = (t[i + 1] as number) - (t[i] as number)
    a.push(h0)
    b.push(2 * (h0 + h1))
    c.push(h1)
    d.push(6 * (((y[i + 1] as number) - (y[i] as number)) / h1 - ((y[i] as number) - (y[i - 1] as number)) / h0))
  }
  a.push(0); b.push(1); c.push(0); d.push(0)
  return tridiagonal(a, b, c, d)
}

/** A smooth curve through the knots, as evenly spaced points. Few knots and a natural spline keep it one flowing sweep. */
export function sampleCurve(knots: readonly Vec2[], kind: CurveKind = 'open', count = 72): Vec2[] {
  const k = knots.filter((p, i) => i === 0 || dist2(p, knots[i - 1] as Vec2) > 0.01)
  if (k.length < 2) return k
  if (kind === 'corners') return resample([...k, k[0] as Vec2], count)
  let list: Vec2[] = k
  let from = 0
  let to = k.length - 1
  if (kind === 'closed') {
    // Wrap a couple of extra laps of knots round each end, so the join is as smooth as the rest.
    const pad = Math.min(3, k.length)
    list = [...k.slice(-pad), ...k, ...k.slice(0, pad + 1)]
    from = pad
    to = pad + k.length
  }
  const t = [0]
  for (let i = 1; i < list.length; i++) t.push((t[i - 1] as number) + Math.sqrt(dist2(list[i] as Vec2, list[i - 1] as Vec2)) + 1e-6)
  const xs = list.map((p) => p[0])
  const ys = list.map((p) => p[1])
  const mx = natural(t, xs)
  const my = natural(t, ys)
  const at = (u: number, i: number): Vec2 => {
    const t0 = t[i] as number
    const h = (t[i + 1] as number) - t0
    const A = ((t[i + 1] as number) - u) / h
    const B = (u - t0) / h
    const f = (v: number[], m: number[]) => A * (v[i] as number) + B * (v[i + 1] as number) + (((A ** 3 - A) * (m[i] as number) + (B ** 3 - B) * (m[i + 1] as number)) * h * h) / 6
    return [f(xs, mx), f(ys, my)]
  }
  const fine: Vec2[] = []
  for (let i = from; i < to; i++) for (let s = 0; s < 24; s++) fine.push(at((t[i] as number) + (((t[i + 1] as number) - (t[i] as number)) * s) / 24, i))
  fine.push(list[to] as Vec2)
  return resample(fine, count)
}

export const lengthOf = (p: readonly Vec2[]) => p.reduce((s, q, i) => (i ? s + dist2(q, p[i - 1] as Vec2) : 0), 0)

export function resample(p: readonly Vec2[], count: number): Vec2[] {
  const total = lengthOf(p)
  if (p.length < 2 || total === 0) return [...p]
  const out: Vec2[] = [p[0] as Vec2]
  let i = 1
  let done = 0
  for (let n = 1; n < count - 1; n++) {
    const want = (total * n) / (count - 1)
    while (i < p.length - 1 && done + dist2(p[i] as Vec2, p[i - 1] as Vec2) < want) {
      done += dist2(p[i] as Vec2, p[i - 1] as Vec2)
      i++
    }
    const a = p[i - 1] as Vec2
    const b = p[i] as Vec2
    const k = (want - done) / (dist2(a, b) || 1)
    out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k])
  }
  out.push(p[p.length - 1] as Vec2)
  return out
}

/** Four knots of the single cubic sweep that passes closest to a path, keeping its two ends. */
export function sweep(path: readonly Vec2[]): Vec2[] {
  const p = resample(path, 60)
  const a = p[0] as Vec2
  const d = p[p.length - 1] as Vec2
  let s11 = 0, s12 = 0, s22 = 0
  const r1: [number, number] = [0, 0]
  const r2: [number, number] = [0, 0]
  p.forEach((q, i) => {
    const t = i / (p.length - 1)
    const u = 1 - t
    const b1 = 3 * u * u * t
    const b2 = 3 * u * t * t
    s11 += b1 * b1
    s12 += b1 * b2
    s22 += b2 * b2
    for (const k of [0, 1] as const) {
      const rest = q[k] - u ** 3 * a[k] - t ** 3 * d[k]
      r1[k] += b1 * rest
      r2[k] += b2 * rest
    }
  })
  const det = s11 * s22 - s12 * s12
  const b: Vec2 = [(r1[0] * s22 - r2[0] * s12) / det, (r1[1] * s22 - r2[1] * s12) / det]
  const c: Vec2 = [(r2[0] * s11 - r1[0] * s12) / det, (r2[1] * s11 - r1[1] * s12) / det]
  const at = (t: number): Vec2 => {
    const u = 1 - t
    const f = (k: 0 | 1) => u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k]
    return [f(0), f(1)]
  }
  return [a, at(1 / 3), at(2 / 3), d]
}

export interface Bend {
  shape: 'C' | 'S' | 'straight'
  /** The furthest the line strays from the straight between its ends, as a share of that straight. Positive is right of the direction of travel, as seen on screen. */
  bow: number
}

/** Is a line a C, an S or a straight? */
export function bendOf(points: readonly Vec2[]): Bend {
  const a = points[0] as Vec2
  const b = points[points.length - 1] as Vec2
  const L = dist2(a, b) || 1
  const off = points.map((p) => ((p[1] - a[1]) * (b[0] - a[0]) - (p[0] - a[0]) * (b[1] - a[1])) / (L * L))
  const hi = Math.max(...off)
  const lo = Math.min(...off)
  const bow = hi > -lo ? hi : lo
  if (Math.max(hi, -lo) < 0.03) return { shape: 'straight', bow }
  return { shape: Math.min(hi, -lo) > 0.025 && Math.min(hi, -lo) > Math.max(hi, -lo) * 0.3 ? 'S' : 'C', bow }
}

/** Outline of a set of points, clockwise on screen, with near-duplicates merged. */
export function hull(points: readonly Vec2[], merge = 0): Vec2[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const turn = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: Vec2[]) => {
    const h: Vec2[] = []
    for (const q of list) {
      while (h.length > 1 && turn(h[h.length - 2] as Vec2, h[h.length - 1] as Vec2, q) <= 0) h.pop()
      h.push(q)
    }
    h.pop()
    return h
  }
  const all = [...half(p), ...half([...p].reverse())]
  const out: Vec2[] = []
  for (const q of all) {
    const last = out[out.length - 1]
    if (last && dist2(last, q) < merge) out[out.length - 1] = [(last[0] + q[0]) / 2, (last[1] + q[1]) / 2]
    else out.push(q)
  }
  if (out.length > 3 && dist2(out[0] as Vec2, out[out.length - 1] as Vec2) < merge) out.pop()
  return out
}
