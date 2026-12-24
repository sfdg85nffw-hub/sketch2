/** The photo as fude line work: every line has a width at every point, in millimeters on an A5 page. */
import { blur } from '../color/regions'
import { clamp, dist2, type Vec2 } from '../math/vec'
import { findChains, outlines, type Chain } from './edges'
import type { Field } from './field'
import { dice, hatch } from './hatch'
import { quantile, type Segment } from './segments'
import type { Tones, Treatment, Zones } from './zones'

export interface Nib {
  /** Millimeters. */
  thin: number
  thick: number
}

export interface Line {
  points: Vec2[]
  /** Width in picture pixels at each point. */
  widths: number[]
}

export interface Linework {
  shapes: Line[]
  shadows: Line[]
  first: Line[]
  second: Line[]
  blacks: Line[]
  accents: Line[]
}

/** A head: the middle of it, the radius of its ball, and which way its neck points. */
export interface Focus {
  x: number
  y: number
  r: number
  down: Vec2
}

export interface LineworkInput {
  tones: Tones
  zones: Zones
  treatments: readonly Treatment[]
  field: Field
  nib: Nib
  /** 1 draws everything; less time keeps only what matters most. */
  effort: number
  /** The part that matters, such as a head: it gets finer lines, and first call on the time. */
  focus?: Focus | null
  /** Straight edges of a building: roofline, corners and ground come before anything smaller. */
  straight?: readonly Segment[] | null
  /** 1 where the paper stays bare: no clouds, no wires. */
  sky?: Uint8Array | null
}

/** Long side of the drawing on an A5 page. */
const PAGE = 200
export const pixelsPerMm = (w: number, h: number) => Math.max(w, h) / PAGE

export function drawLines({ tones, zones, treatments, field, nib, effort, focus, straight, sky }: LineworkInput): Linework {
  const { width: w, height: h, L } = tones
  const mm = pixelsPerMm(w, h)
  const [thin, thick] = [nib.thin * mm, nib.thick * mm]
  const long = Math.max(w, h)
  const rnd = dice(7)
  const zoneAt = (x: number, y: number) => zones.labels[Math.floor(y) * w + Math.floor(x)] as number
  const soft = blur(L, w, h, 3)
  const dark = (p: Vec2) => 1 - (soft[clamp(Math.floor(p[1]), 0, h - 1) * w + clamp(Math.floor(p[0]), 0, w - 1)] as number) / 100

  /** A brush-like width: heavier where the edge is strong and the shapes beside it are dark, tapered at both ends. */
  const contour = (c: Pick<Chain, 'points' | 'force'>, weight: number): Line => {
    const n = c.points.length - 1
    const raw = c.points.map((p, i) => {
      const t = i / Math.max(1, n)
      const ends = Math.min(1, Math.sin(Math.PI * clamp(t, 0.02, 0.98)) * 1.7)
      return thin + (thick - thin) * weight * clamp(((c.force[i] as number) * 0.55 + dark(p) * 0.6) ** 1.25, 0, 1) * ends
    })
    return { points: c.points, widths: raw.map((_, i) => mean(raw, i, 9)) }
  }

  // Big shapes: the longest edges at a coarse scale, up to a length a hand can manage.
  const r = Math.max(2, Math.round(long / 330))
  /** Share of a line that lies within k head radii of the middle of the head. */
  const within = (c: Chain, k: number) => (focus ? c.points.filter((p) => Math.hypot(p[0] - focus.x, p[1] - focus.y) < focus.r * k).length / c.points.length : 0)
  const bare = (points: readonly Vec2[]) => {
    if (!sky) return false
    const over = points.filter((p) => sky[clamp(Math.floor(p[1]), 0, h - 1) * w + clamp(Math.floor(p[0]), 0, w - 1)]).length
    return over > points.length * 0.75
  }
  const coarse = findChains(L, w, h, r, 0.34, long * 0.05).filter((c) => !bare(c.points))
  let shapes = budget(coarse, (w + h) * 4.6 * effort)
  let features: Chain[] = []
  if (focus) {
    // The head gets finer lines and its own share of the ink: outline now, features with the accents.
    const own = findChains(cropTo(L, w, h, focus), w, h, Math.max(1, Math.round(focus.r / 50)), 0.45, focus.r * 0.16).filter((c) => within(c, 1.35) > 0.7)
    features = budget(own.filter((c) => within(c, 0.86) > 0.6), focus.r * 9 * Math.max(0.35, effort))
    const rim = budget(own.filter((c) => within(c, 0.86) <= 0.6), focus.r * 11 * Math.max(0.6, effort))
    // The figure comes before its background.
    const [bx, by] = [focus.x + focus.down[0] * focus.r * 3.2, focus.y + focus.down[1] * focus.r * 3.2]
    const body = (c: Chain) => c.points.filter((p) => Math.hypot(p[0] - bx, p[1] - by) < focus.r * 3.3).length / c.points.length
    const rest = coarse.filter((c) => within(c, 1.35) < 0.5).map((c) => ({ ...c, score: c.score * (0.3 + body(c)) }))
    shapes = [...rim, ...budget(rest.sort((a, b) => b.score - a.score), (w + h) * 3 * effort)]
  }
  const taken = new Near(w, h, Math.max(4, mm * 1.5))
  if (straight?.length) {
    const beams = budget(straight.filter((s) => s.length > long * 0.09).map(beam).filter((c) => !bare(c.points)), (w + h) * 2.6 * Math.max(0.5, effort))
    beams.forEach((c) => c.points.forEach((p) => taken.add(p)))
    // Then whatever the straight edges don't already say.
    const more = coarse.filter((c) => c.points.filter((p) => taken.has(p)).length < c.points.length * 0.4)
    shapes = [...beams, ...budget(more, (w + h) * 2.4 * effort)]
  }
  for (const c of [...shapes, ...features]) c.points.forEach((p) => taken.add(p))
  if (sky) {
    // The skyline, wherever a pale roof against bare paper would otherwise have no edge at all.
    const inner = (p: Vec2) => p[0] > 4 && p[1] > 4 && p[0] < w - 5 && p[1] < h - 5
    for (const points of outlines(sky, w, h, long * 0.06).flatMap((l) => open(l, (p) => inner(p) && !taken.has(p), long * 0.022))) {
      shapes.push({ points, force: points.map(() => 0.35), length: points.length, score: 0 })
      points.forEach((p) => taken.add(p))
    }
  }

  // Shadow shapes: where the light half of the zones meets the dark half, drawn only where no contour runs already.
  const from = Math.max(1, treatments.findIndex((t) => t === 'cross' || t === 'dense' || t === 'black'))
  // The darkest zone gets an edge of its own, or a dark coat would melt into a dim background.
  const shadows: Vec2[][] = []
  for (const at of effort < 0.45 ? [] : from < treatments.length - 1 ? [from, treatments.length - 1] : [from]) {
    const more = outlines(zones.labels.map((v) => (v >= at ? 1 : 0)), w, h, long * 0.06).flatMap((l) => open(l, (p) => !taken.has(p), long * 0.022))
    more.forEach((l) => l.forEach((p) => taken.add(p)))
    shadows.push(...more)
  }

  const is = (...keys: Treatment[]) => {
    const on = treatments.map((t) => keys.includes(t))
    return (x: number, y: number) => on[zoneAt(x, y)] === true
  }
  const loose = effort < 0.7 ? 1.55 : effort < 0.9 ? 1.25 : 1
  const gap = Math.max(4.5, 1.75 * mm) * loose
  const lay = (on: (x: number, y: number) => boolean, turn: number, spacing: number, seed: number, weight: number): Line[] =>
    hatch({ width: w, height: h, on, field, turn, spacing, reach: 19 * mm, seed }).map((points) => ({
      points,
      // Hatching lands firmly and lifts off.
      widths: points.map((_, i) => Math.max(0.7, (thin + (thick - thin) * weight * (0.8 + rnd() * 0.1)) * (0.62 + 0.38 * Math.sin(Math.PI * clamp((i + 1) / points.length, 0.12, 0.8))))),
    }))

  const first = [...lay(is('single', 'cross'), 0, gap, 11, 0.05), ...lay(is('dense'), 0, gap * 0.72, 12, 0.13)]
  const second = [
    ...lay(is('cross'), 1.02, gap, 21, 0.05),
    ...lay(is('dense'), 1.02, gap * 0.72, 22, 0.13),
    ...lay(is('dense'), 0.5, gap * 0.85, 23, 0.1),
  ]
  // The broad side of the nib, strokes overlapping but not quite sealed.
  const blacks = hatch({ width: w, height: h, on: is('black'), field, turn: 0, spacing: Math.max(3, thick * 0.74), reach: 34 * mm, seed: 31 }).map((points) => ({
    points,
    widths: points.map((_, i) => Math.max(1.4, thick * (0.82 + rnd() * 0.12) * Math.min(1, 0.55 + (Math.min(i, points.length - 1 - i) / Math.max(1, points.length)) * 2.4))),
  }))

  // Accents: short, sharp, dark details that the big shapes missed.
  const cutoff = 1 - quantile(soft, 0.42) / 100
  const fine = findChains(L, w, h, Math.max(1, Math.round(long / 800)), 0.12, long * 0.014)
    .filter((c) => !bare(c.points))
    .filter((c) => c.points.filter((p) => taken.has(p)).length < c.points.length * 0.4 && c.points.reduce((s, p) => s + dark(p), 0) / c.points.length > cutoff && c.length < long * 0.2)
    .filter((c) => !is('black')(clampTo(c.points[Math.floor(c.points.length / 2)] as Vec2, w, h)[0], clampTo(c.points[Math.floor(c.points.length / 2)] as Vec2, w, h)[1]))
  const accents = budget(fine, (w + h) * 1.5 * effort)

  return {
    shapes: shapes.map((c) => contour(c, 0.75)),
    shadows: shadows.map((points) => ({ points, widths: points.map((_, i) => Math.max(0.7, thin * (0.75 + 0.35 * Math.sin((Math.PI * i) / points.length)))) })),
    first,
    second,
    blacks,
    accents: [...features.map((c) => contour(c, 0.42)), ...accents.map((c) => contour(c, 0.8))],
  }
}

/** Flatten everything outside the part that matters, so edge strength is judged on that part alone. */
function cropTo(L: Float32Array, w: number, h: number, f: Focus): Float32Array {
  const out = new Float32Array(L.length)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const t = clamp(2.3 - Math.hypot(x - f.x, y - f.y) / f.r, 0, 1)
      out[y * w + x] = 50 + ((L[y * w + x] as number) - 50) * t * t * (3 - 2 * t)
    }
  return out
}

const clampTo = (p: Vec2, w: number, h: number): Vec2 => [clamp(p[0], 0, w - 1), clamp(p[1], 0, h - 1)]
const mean = (v: readonly number[], i: number, r: number) => {
  const [a, b] = [Math.max(0, i - r), Math.min(v.length - 1, i + r)]
  let s = 0
  for (let j = a; j <= b; j++) s += v[j] as number
  return s / (b - a + 1)
}

const beam = (s: Segment): Chain => {
  const n = Math.max(2, Math.round(s.length / 6))
  return {
    points: Array.from({ length: n + 1 }, (_, i): Vec2 => [s.a[0] + ((s.b[0] - s.a[0]) * i) / n, s.a[1] + ((s.b[1] - s.a[1]) * i) / n]),
    force: Array.from({ length: n + 1 }, () => 0.55),
    length: s.length,
    score: s.length,
  }
}

/** Best chains first, until their total length is spent. */
function budget(chains: readonly Chain[], length: number): Chain[] {
  const out: Chain[] = []
  let sum = 0
  for (const c of chains) {
    if (sum > length) break
    out.push(c)
    sum += c.length
  }
  return out
}

/** The stretches of a line where `keep` holds, dropping scraps. */
function open(line: readonly Vec2[], keep: (p: Vec2) => boolean, least: number): Vec2[][] {
  const out: Vec2[][] = []
  let run: Vec2[] = []
  const end = () => {
    if (run.reduce((s, p, i) => (i ? s + dist2(p, run[i - 1] as Vec2) : 0), 0) >= least) out.push(run)
    run = []
  }
  for (const p of line) {
    if (keep(p)) run.push(p)
    else end()
  }
  end()
  return out
}

/** Remembers where ink already is, on a coarse grid. */
class Near {
  private readonly on: Uint8Array
  private readonly cols: number
  constructor(w: number, h: number, private readonly cell: number) {
    this.cols = Math.ceil(w / cell) + 2
    this.on = new Uint8Array(this.cols * (Math.ceil(h / cell) + 2))
  }
  private at = (p: Vec2, dx = 0, dy = 0) => (Math.floor(p[1] / this.cell) + 1 + dy) * this.cols + Math.floor(p[0] / this.cell) + 1 + dx
  add(p: Vec2) {
    this.on[this.at(p)] = 1
  }
  has(p: Vec2) {
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (this.on[this.at(p, x, y)]) return true
    return false
  }
}
