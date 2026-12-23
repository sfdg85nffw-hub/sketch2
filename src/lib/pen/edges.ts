/** Outlines worth drawing: edges linked into long, smooth lines, and the borders of shadow shapes. */
import { blur } from '../color/regions'
import { dist2, type Vec2 } from '../math/vec'
import { gradient, quantile } from './segments'

export interface Chain {
  points: Vec2[]
  /** Edge strength along the line, 0 to 1. */
  force: number[]
  length: number
  score: number
}

/** Smooth a chain with a running average that keeps its ends. */
export function relax(p: readonly Vec2[], r: number): Vec2[] {
  return p.map((_, i) => {
    const k = Math.min(r, i, p.length - 1 - i)
    let [x, y] = [0, 0]
    for (let j = i - k; j <= i + k; j++) {
      x += (p[j] as Vec2)[0]
      y += (p[j] as Vec2)[1]
    }
    return [x / (2 * k + 1), y / (2 * k + 1)]
  })
}

export function findChains(L: Float32Array, w: number, h: number, r: number, most: number, least: number): Chain[] {
  const { gx, gy, mag } = gradient(blur(blur(L, w, h, r), w, h, r), w, h)
  const peak = new Float32Array(w * h)
  for (let y = 2; y < h - 2; y++)
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x
      const m = mag[i] as number
      if (m < 0.15) continue
      // Keep only the crest of each edge.
      const t = Math.atan2(gy[i] as number, gx[i] as number)
      const o = Math.round(Math.sin(t)) * w + Math.round(Math.cos(t))
      if (m >= (mag[i + o] as number) && m > (mag[i - o] as number)) peak[i] = m
    }
  const crest = Float32Array.from(peak.filter((v) => v > 0))
  if (!crest.length) return []
  const hi = quantile(crest, 1 - most)
  const lo = hi * 0.42
  const top = quantile(crest, 0.985) || 1
  const used = new Uint8Array(w * h)
  const walk = (start: number, sign: 1 | -1): number[] => {
    const out: number[] = []
    let i = start
    let [dx, dy] = [-(gy[i] as number) * sign, (gx[i] as number) * sign]
    for (;;) {
      let next = -1
      let best = 0.1
      const m = Math.hypot(dx, dy) || 1
      for (let oy = -2; oy <= 2; oy++)
        for (let ox = -2; ox <= 2; ox++) {
          if (!ox && !oy) continue
          const j = i + oy * w + ox
          if (j < 0 || j >= peak.length || used[j] || (peak[j] as number) < lo) continue
          const d = Math.hypot(ox, oy)
          const c = (ox * dx + oy * dy) / (d * m)
          const s = c - (d - 1) * 0.35
          if (c > 0.5 && s > best) {
            best = s
            next = j
          }
        }
      if (next < 0) return out
      const [ox, oy] = [(next % w) - (i % w), Math.floor(next / w) - Math.floor(i / w)]
      used[next] = 1
      // Mark the crest's near-duplicates too, or a second line starts beside this one.
      for (const j of [next - 1, next + 1, next - w, next + w]) if ((peak[j] as number) > 0 && (peak[j] as number) <= (peak[next] as number)) used[j] = 1
      out.push(next)
      dx = dx / m * 0.7 + ox * 0.3
      dy = dy / m * 0.7 + oy * 0.3
      i = next
    }
  }
  const seeds = Array.from({ length: peak.length }, (_, i) => i).filter((i) => (peak[i] as number) >= hi).sort((a, b) => (peak[b] as number) - (peak[a] as number))
  const chains: Chain[] = []
  for (const s of seeds) {
    if (used[s]) continue
    used[s] = 1
    const ids = [...walk(s, -1).reverse(), s, ...walk(s, 1)]
    if (ids.length < least * 0.6) continue
    const points = relax(ids.map((i): Vec2 => [i % w, Math.floor(i / w)]), 4)
    const length = points.reduce((t, p, i) => (i ? t + dist2(p, points[i - 1] as Vec2) : 0), 0)
    if (length < least) continue
    const force = ids.map((i) => Math.min(1, (peak[i] as number) / top))
    const mean = force.reduce((a, b) => a + b, 0) / force.length
    chains.push({ points, force, length, score: length * (0.25 + mean) })
  }
  return chains.sort((a, b) => b.score - a.score)
}

/** The outline of an area, as closed or edge-to-edge lines, by marching squares on a softened mask. */
export function outlines(mask: Uint8Array, w: number, h: number, least: number): Vec2[][] {
  const step = 3
  const soft = blur(blur(Float32Array.from(mask), w, h, 3), w, h, 3)
  const [cols, rows] = [Math.floor((w - 1) / step), Math.floor((h - 1) / step)]
  const v = (i: number, j: number) => soft[j * step * w + i * step] as number
  /** Each crossing belongs to a grid edge; lines are joined through those shared edges. */
  const links = new Map<string, { p: Vec2; to: string[] }>()
  const cut = (i: number, j: number, k: 0 | 1): string => {
    const key = `${i},${j},${k}`
    if (!links.has(key)) {
      const a = v(i, j)
      const b = k ? v(i, j + 1) : v(i + 1, j)
      const t = (0.5 - a) / (b - a || 1)
      links.set(key, { p: k ? [i * step, (j + t) * step] : [(i + t) * step, j * step], to: [] })
    }
    return key
  }
  const join = (a: string, b: string) => {
    links.get(a)?.to.push(b)
    links.get(b)?.to.push(a)
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const [a, b, c, d] = [v(i, j) > 0.5, v(i + 1, j) > 0.5, v(i + 1, j + 1) > 0.5, v(i, j + 1) > 0.5]
      const e: string[] = []
      if (a !== b) e.push(cut(i, j, 0))
      if (b !== c) e.push(cut(i + 1, j, 1))
      if (c !== d) e.push(cut(i, j + 1, 0))
      if (d !== a) e.push(cut(i, j, 1))
      if (e.length === 2) join(e[0] as string, e[1] as string)
      else if (e.length === 4) {
        join(e[0] as string, e[1] as string)
        join(e[2] as string, e[3] as string)
      }
    }
  const done = new Set<string>()
  const out: Vec2[][] = []
  const trace = (start: string) => {
    const line: Vec2[] = []
    let at: string | undefined = start
    while (at && !done.has(at)) {
      done.add(at)
      const n = links.get(at) as { p: Vec2; to: string[] }
      line.push(n.p)
      at = n.to.find((t) => !done.has(t))
    }
    return { line, closed: line.length > 3 && (links.get(start)?.to.length ?? 0) > 1 }
  }
  // Open lines first, from their ends, then the loops that are left.
  for (const [k, n] of links) if (n.to.length === 1 && !done.has(k)) out.push(trace(k).line)
  for (const k of links.keys())
    if (!done.has(k)) {
      const { line } = trace(k)
      if (line.length > 3) out.push([...line, line[0] as Vec2])
    }
  return out.map((l) => relax(l, 2)).filter((l) => l.reduce((t, p, i) => (i ? t + dist2(p, l[i - 1] as Vec2) : 0), 0) >= least)
}
