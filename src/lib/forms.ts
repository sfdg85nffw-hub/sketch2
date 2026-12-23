/**
 * The practice forms as parametric surfaces, with the contour lines that wrap them.
 * `around` goes round a form, `along` runs its length; both from 0 to 1.
 */
import { add, clamp, cross, dot, len, lerp, norm, scale, sub, type Vec3 } from './math/vec'

export type FormName = 'sphere' | 'egg' | 'cylinder' | 'cone' | 'box' | 'torus' | 'tube' | 'capsule' | 'crossing' | 'torso'

export interface Part {
  point: (around: number, along: number) => Vec3
  /** The surface also joins up end to end, like a ring. */
  loopsAlong: boolean
  /** Flat faces with sharp edges rather than one smooth skin. */
  faceted: boolean
  /** Flat ends to close: at along = 0, at along = 1. */
  caps: [boolean, boolean]
  /** Negative inside the form, positive outside. Used where forms run through each other. */
  field: (p: Vec3) => number
  /** Middle line, for the axis. */
  axis: Vec3[]
}

export interface Form {
  name: FormName
  label: string
  parts: Part[]
  tip: string
}

const TAU = Math.PI * 2

/** A form turned on a lathe: `profile` gives radius and height at each point along it. */
function lathe(profile: (t: number) => [number, number], o: { caps?: [boolean, boolean]; place?: (p: Vec3) => Vec3; unplace?: (p: Vec3) => Vec3; squash?: number } = {}): Part {
  const place = o.place ?? ((p) => p)
  const unplace = o.unplace ?? ((p) => p)
  const squash = o.squash ?? 1
  const N = 160
  const rows = Array.from({ length: N + 1 }, (_, i) => profile(i / N))
  const [, top] = rows[0] as [number, number]
  const [, bottom] = rows[N] as [number, number]
  return {
    point: (a, t) => {
      const [r, y] = profile(t)
      return place([r * Math.sin(a * TAU), y, r * Math.cos(a * TAU) * squash])
    },
    loopsAlong: false,
    faceted: false,
    caps: o.caps ?? [false, false],
    field: (q) => {
      const p = unplace(q)
      const rho = Math.hypot(p[0], p[2] / squash)
      const past = Math.max(p[1] - top, bottom - p[1])
      if (past > 0) return Math.max(past, 0.001)
      let r = 0
      for (let i = 0; i < N; i++) {
        const [r0, y0] = rows[i] as [number, number]
        const [r1, y1] = rows[i + 1] as [number, number]
        if (p[1] <= y0 && p[1] >= y1) {
          r = lerp(r0, r1, y0 === y1 ? 0 : (y0 - p[1]) / (y0 - y1))
          break
        }
      }
      return Math.max(rho - r, past)
    },
    axis: [place([0, top, 0]), place([0, bottom, 0])],
  }
}

/** A tube of changing width along a curved middle line. */
function tube(center: (t: number) => Vec3, radius: (t: number) => number, o: { loop?: boolean; caps?: [boolean, boolean]; squash?: number } = {}): Part {
  const N = 120
  const mid = Array.from({ length: N + 1 }, (_, i) => center(i / N))
  // Carry one direction along the curve without twisting it.
  const sides: Vec3[] = []
  const tangent = (i: number) => norm(sub(mid[Math.min(N, i + 1)] as Vec3, mid[Math.max(0, i - 1)] as Vec3))
  let side = norm(cross(tangent(0), Math.abs(tangent(0)[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1]))
  for (let i = 0; i <= N; i++) {
    const t = tangent(i)
    side = norm(sub(side, scale(t, dot(side, t))))
    sides.push(side)
  }
  const squash = o.squash ?? 1
  return {
    point: (a, t) => {
      const f = clamp(t, 0, 1) * N
      const i = Math.min(N - 1, Math.floor(f))
      const k = f - i
      const c = add(scale(mid[i] as Vec3, 1 - k), scale(mid[i + 1] as Vec3, k))
      const s = norm(add(scale(sides[i] as Vec3, 1 - k), scale(sides[i + 1] as Vec3, k)))
      const front = cross(norm(sub(mid[Math.min(N, i + 1)] as Vec3, mid[i] as Vec3)), s)
      const r = radius(t)
      return add(c, add(scale(s, r * Math.sin(a * TAU)), scale(front, r * squash * Math.cos(a * TAU))))
    },
    loopsAlong: o.loop === true,
    faceted: false,
    caps: o.caps ?? [!o.loop, !o.loop],
    field: (p) => {
      let best = Infinity
      for (let i = 0; i <= N; i += 2) {
        const v = sub(p, mid[i] as Vec3)
        const s = sides[i] as Vec3
        const f = cross(tangent(i), s)
        const flat = Math.hypot(dot(v, s), dot(v, f) / squash)
        const past = dot(v, tangent(i))
        best = Math.min(best, Math.hypot(flat, past) - radius(i / N))
      }
      return best
    },
    axis: mid,
  }
}

function box(w: number, h: number, d: number, place: (p: Vec3) => Vec3 = (p) => p, unplace: (p: Vec3) => Vec3 = (p) => p, taper = 1): Part {
  const half = (t: number): [number, number] => [(w / 2) * lerp(1, taper, t), (d / 2) * lerp(1, taper, t)]
  return {
    point: (a, t) => {
      const [x, z] = half(t)
      const s = ((((a % 1) + 1) % 1) * 4) % 4
      const k = s - Math.floor(s)
      const y = h / 2 - t * h
      const at: Vec3 = s < 1 ? [lerp(-x, x, k), y, z] : s < 2 ? [x, y, lerp(z, -z, k)] : s < 3 ? [lerp(x, -x, k), y, -z] : [-x, y, lerp(-z, z, k)]
      return place(at)
    },
    loopsAlong: false,
    faceted: true,
    caps: [true, true],
    field: (q) => {
      const p = unplace(q)
      const [x, z] = half(clamp((h / 2 - p[1]) / h, 0, 1))
      return Math.max(Math.abs(p[0]) - x, Math.abs(p[1]) - h / 2, Math.abs(p[2]) - z)
    },
    axis: [place([0, h / 2, 0]), place([0, -h / 2, 0])],
  }
}

/** Tilt around z then x, then move. Returned with its inverse. */
function placing(at: Vec3, tiltZ: number, tiltX = 0): [(p: Vec3) => Vec3, (p: Vec3) => Vec3] {
  const [cz, sz, cx, sx] = [Math.cos(tiltZ), Math.sin(tiltZ), Math.cos(tiltX), Math.sin(tiltX)]
  return [
    (p) => {
      const a: Vec3 = [p[0] * cz - p[1] * sz, p[0] * sz + p[1] * cz, p[2]]
      return add([a[0], a[1] * cx - a[2] * sx, a[1] * sx + a[2] * cx], at)
    },
    (q) => {
      const p = sub(q, at)
      const a: Vec3 = [p[0], p[1] * cx + p[2] * sx, -p[1] * sx + p[2] * cx]
      return [a[0] * cz + a[1] * sz, -a[0] * sz + a[1] * cz, a[2]]
    },
  ]
}

const ball = (r: number, tall = 1): ((t: number) => [number, number]) => (t) => [r * Math.sin(t * Math.PI), r * tall * Math.cos(t * Math.PI)]
const straight = (r0: number, r1: number, h: number): ((t: number) => [number, number]) => (t) => [lerp(r0, r1, t), h / 2 - t * h]

function capsuleProfile(r: number, h: number): (t: number) => [number, number] {
  const arc = (Math.PI / 2) * r
  const total = 2 * arc + h
  return (t) => {
    const d = t * total
    if (d < arc) return [r * Math.sin(d / r), h / 2 + r * Math.cos(d / r)]
    if (d < arc + h) return [r, h / 2 - (d - arc)]
    const a = (d - arc - h) / r
    return [r * Math.cos(a), -h / 2 - r * Math.sin(a)]
  }
}

/** Fuller at one end, like an egg or a head. */
const eggProfile = (r: number, tall: number): ((t: number) => [number, number]) => (t) => {
  const a = t * Math.PI
  return [r * Math.sin(a) * (1 + 0.16 * Math.cos(a)), r * tall * Math.cos(a)]
}

export const FORM_NAMES: Record<FormName, string> = {
  sphere: 'Sphere',
  egg: 'Egg',
  cylinder: 'Cylinder',
  cone: 'Cone',
  box: 'Box',
  torus: 'Torus',
  tube: 'Bent tube',
  capsule: 'Capsule',
  crossing: 'Two forms crossing',
  torso: 'Simplified torso',
}

const TIPS: Record<FormName, string> = {
  sphere: 'Every ring is a true circle seen at an angle. Rings near the edge get narrower and hug the outline.',
  egg: 'Rings follow the long axis. Their spacing looks tighter where the surface turns away from you.',
  cylinder: 'The short width of each ellipse always points along the cylinder’s axis. Both ends are ellipses, and the farther one is rounder.',
  cone: 'Rings shrink evenly toward the tip, but all share the same axis and the same roundness.',
  box: 'On flat planes the lines stay straight and only change direction at an edge. That corner is what tells the eye “box”.',
  torus: 'Rings around the tube turn as they travel: open where the tube points at you, narrow where it runs across.',
  tube: 'Watch each ring change from open to closed as the tube bends. It says whether that part comes toward you or goes away.',
  capsule: 'Rings stay even along the straight part, then shrink fast over the round ends.',
  crossing: 'The line where they meet belongs to both forms, so it bends with each of them.',
  torso: 'Ribcage and pelvis tilt against each other. The waist lines stretch on one side and bunch on the other.',
}

function parts(name: FormName): Part[] {
  switch (name) {
    case 'sphere':
      return [lathe(ball(1))]
    case 'egg':
      return [lathe(eggProfile(0.86, 1.3))]
    case 'cylinder':
      return [lathe(straight(0.62, 0.62, 2), { caps: [true, true] })]
    case 'cone':
      return [lathe(straight(0, 0.85, 2), { caps: [false, true] })]
    case 'box':
      return [box(1.25, 1.65, 1.05)]
    case 'torus':
      return [tube((t) => [0.78 * Math.cos(t * TAU), 0, 0.78 * Math.sin(t * TAU)], () => 0.33, { loop: true })]
    case 'tube':
      return [tube((t) => [-0.95 + 1.9 * t, 0.55 * Math.sin(t * 5.2 - 0.6), 0.6 * Math.cos(t * 3.6)], () => 0.3)]
    case 'capsule':
      return [lathe(capsuleProfile(0.52, 1.1))]
    case 'crossing': {
      const [p, u] = placing([0.12, 0.05, 0.1], 1.15, 0.45)
      return [lathe(ball(0.82)), lathe(straight(0.4, 0.4, 2.5), { caps: [true, true], place: p, unplace: u })]
    }
    case 'torso': {
      const [rp, ru] = placing([0.04, 0.55, 0], 0.17, -0.1)
      const [pp, pu] = placing([-0.02, -0.72, 0], -0.16, 0.12)
      const ribs = lathe((t) => {
        const a = t * Math.PI
        return [0.66 * Math.sin(a) ** 0.8 * (1 - 0.12 * Math.cos(a)), 0.78 * Math.cos(a)]
      }, { place: rp, unplace: ru, squash: 0.72 })
      const pelvis = box(1.14, 0.62, 0.8, pp, pu, 0.7)
      const waist = tube((t) => add(scale(rp([0, -0.35, 0]), 1 - t), add(scale(pp([0, 0.06, 0]), t), [0.05 * Math.sin(t * Math.PI), 0, 0.02])), (t) => 0.44 - 0.06 * Math.sin(t * Math.PI), { squash: 0.66 })
      const [np, nu] = placing([-0.09, 1.38, 0.03], 0.12, 0.18)
      return [ribs, waist, pelvis, lathe(straight(0.2, 0.23, 0.42), { caps: [true, true], place: np, unplace: nu })]
    }
  }
}

export function makeForm(name: FormName): Form {
  return { name, label: FORM_NAMES[name], parts: parts(name), tip: TIPS[name] }
}

function alongLength(p: Part, around: number, n = 60): number[] {
  const at = [0]
  for (let i = 1; i <= n; i++) at.push((at[i - 1] as number) + len(sub(p.point(around, i / n), p.point(around, (i - 1) / n))))
  return at
}

/** Positions from 0 to 1 that are evenly spaced on the surface, measured down one side. */
export function evenAlong(p: Part, spacing: number): number[] {
  const n = 60
  const at = alongLength(p, 0.13, n)
  const total = at[n] as number
  const count = Math.max(p.loopsAlong ? 6 : 2, Math.round(total / spacing))
  const out: number[] = []
  let j = 0
  for (let i = p.loopsAlong ? 0 : 1; i < count; i++) {
    const want = (i / count) * total
    while (j < n - 1 && (at[j + 1] as number) < want) j++
    const [a, b] = [at[j] as number, at[j + 1] as number]
    out.push((j + (want - a) / (b - a || 1)) / n)
  }
  return out
}

const RING = 96

function ring(p: Part, along: number): Vec3[] {
  return Array.from({ length: RING + 1 }, (_, i) => p.point(i / RING, along))
}

/** Cut a line wherever it runs inside another part. */
function outside(line: Vec3[], others: Part[]): Vec3[][] {
  if (others.length === 0) return [line]
  const out: Vec3[][] = []
  let run: Vec3[] = []
  for (const q of line) {
    if (others.some((o) => o.field(q) < -0.004)) {
      if (run.length > 1) out.push(run)
      run = []
    } else run.push(q)
  }
  if (run.length > 1) out.push(run)
  return out
}

export interface FormLines {
  /** Rings that wrap the form. */
  wrapping: Vec3[][]
  /** Lines that run its length. */
  running: Vec3[][]
  /** Rims, corners and the seams where forms meet: always drawn. */
  edges: Vec3[][]
  axis: Vec3[][]
}

export function formLines(form: Form, spacing: number): FormLines {
  const out: FormLines = { wrapping: [], running: [], edges: [], axis: [] }
  form.parts.forEach((p, i) => {
    const others = form.parts.filter((_, j) => j !== i)
    for (const t of evenAlong(p, spacing)) out.wrapping.push(...outside(ring(p, t), others))
    let widest = 0
    for (let k = 0; k <= 10; k++) {
      const r = ring(p, k / 10)
      widest = Math.max(widest, r.reduce((n, q, j) => n + (j ? len(sub(q, r[j - 1] as Vec3)) : 0), 0))
    }
    // Full round forms need fewer lengthwise lines than wrapping ones to read well.
    const count = Math.max(4, Math.round(widest / spacing / 4) * 4)
    for (let k = 0; k < count; k++) {
      if (p.faceted && k % (count / 4) === 0) continue
      // Where a form closes to a point, every other line stops short so they don't clot together.
      const short = k % 2 === 1
      const from = short && !p.caps[0] && !p.loopsAlong ? 0.2 : 0
      const to = short && !p.caps[1] && !p.loopsAlong ? 0.8 : 1
      out.running.push(...outside(Array.from({ length: 73 }, (_, j) => p.point(k / count, lerp(from, to, j / 72))), others))
    }
    if (p.caps[0]) out.edges.push(...outside(ring(p, 0), others))
    if (p.caps[1]) out.edges.push(...outside(ring(p, 1), others))
    if (p.faceted) for (let k = 0; k < 4; k++) out.edges.push(...outside(Array.from({ length: 25 }, (_, j) => p.point(k / 4, j / 24)), others))
    for (const o of others.slice(i)) out.edges.push(...meeting(p, o, others.filter((x) => x !== o)))
    const extend = (a: Vec3, b: Vec3) => add(a, scale(norm(sub(a, b)), 0.35))
    const ax = p.axis
    out.axis.push(p.loopsAlong ? [[0, 0.8, 0], [0, -0.8, 0]] : [extend(ax[0] as Vec3, ax[1] as Vec3), ...ax, extend(ax[ax.length - 1] as Vec3, ax[ax.length - 2] as Vec3)])
  })
  return out
}

/** Where one part's surface passes through another: the zero line of the second one's field on the first. */
function meeting(p: Part, o: Part, rest: Part[]): Vec3[][] {
  const U = 120
  const V = 90
  const f: number[][] = Array.from({ length: V + 1 }, (_, v) => Array.from({ length: U + 1 }, (_, u) => o.field(p.point(u / U, v / V))))
  const segs: [Vec3, Vec3][] = []
  for (let v = 0; v < V; v++)
    for (let u = 0; u < U; u++) {
      const c = [[u, v], [u + 1, v], [u + 1, v + 1], [u, v + 1]] as const
      const hit: Vec3[] = []
      for (let k = 0; k < 4; k++) {
        const [a, b] = [c[k] as readonly [number, number], c[(k + 1) % 4] as readonly [number, number]]
        const fa = f[a[1]]?.[a[0]] as number
        const fb = f[b[1]]?.[b[0]] as number
        if (fa > 0 === fb > 0) continue
        const t = fa / (fa - fb)
        hit.push(p.point(lerp(a[0], b[0], t) / U, lerp(a[1], b[1], t) / V))
      }
      if (hit.length >= 2) segs.push([hit[0] as Vec3, hit[1] as Vec3])
    }
  return segs.filter(([a]) => !rest.some((r) => r.field(a) < -0.004)).map((s) => [...s])
}
