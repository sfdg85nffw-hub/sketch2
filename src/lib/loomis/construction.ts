/**
 * The Loomis head as 3D lines, in units of the ball's radius: origin at the ball's center,
 * x to the viewer's right when the head faces them, y up, z toward the face.
 *
 * Everything that shows a Loomis head draws this same construction: the lesson, the fit
 * over a photo, the overlay on the skull, and the pen tool's hatching direction on faces.
 */
import { add, apply, cross, lerp, norm, scale, sub, type Mat3, type Vec3 } from '../math/vec'
import canonical from './canonical.json'

export const CANONICAL = canonical.points as unknown as readonly Vec3[]
export const MIRROR = canonical.mirror as readonly number[]

/** Half the width of the head: where the sides are sliced off. Leaves an oval 2/3 of the ball's height. */
export const IDEAL_SIDE = Math.sqrt(1 - (2 / 3) ** 2)
export const THIRD = 2 / 3

export interface HeadShape {
  /** The 468 face points of this head, in ball units. */
  points: readonly Vec3[]
  side: number
  hair: number
  eye: number
  nose: number
  mouth: number
  chin: number
}

/** Moves the canonical face onto Loomis's exact thirds. */
function idealShape(): HeadShape {
  const noseY = CANONICAL[2]?.[1] ?? -0.63
  const chinY = CANONICAL[152]?.[1] ?? -1.333
  const y = (v: number) => {
    if (v >= 0) return v
    if (v >= noseY) return (v / noseY) * -THIRD
    return lerp(-THIRD, -2 * THIRD, (v - noseY) / (chinY - noseY))
  }
  const points = CANONICAL.map((p): Vec3 => [p[0], y(p[1]), p[2]])
  return shapeFrom(points, IDEAL_SIDE)
}

export function shapeFrom(points: readonly Vec3[], side: number): HeadShape {
  const y = (...ids: number[]) => ids.reduce((n, i) => n + (points[i]?.[1] ?? 0), 0) / ids.length
  return { points, side, hair: THIRD, eye: y(33, 133, 263, 362), nose: y(2), mouth: y(13), chin: y(152) }
}

export const IDEAL_HEAD: HeadShape = idealShape()

export interface Stroke3 {
  id: string
  /** 1 to 10: the lesson step that draws it. */
  step: number
  points: Vec3[]
  /** Construction lines are drawn thinner than the lines that end up in the drawing. */
  kind: 'main' | 'guide'
  label?: string
  /** Which point the label hangs from, 0 to 1 along the stroke. */
  labelAt?: number
}

export interface Plane3 {
  id: string
  name: string
  points: Vec3[]
}

export interface Construction {
  shape: HeadShape
  strokes: Stroke3[]
  planes: Plane3[]
  /** Triangles that hide lines behind them, as flat corner lists: the sliced ball alone, and the whole head. */
  ball: Vec3[]
  solid: Vec3[]
}

/** A curve through all the given points (Catmull-Rom). */
export function smooth(points: readonly Vec3[], perSpan = 6): Vec3[] {
  if (points.length < 3) return [...points]
  const at = (i: number) => points[Math.min(points.length - 1, Math.max(0, i))] as Vec3
  const out: Vec3[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    for (let k = 0; k < perSpan; k++) {
      const t = k / perSpan
      const f = (j: 0 | 1 | 2) =>
        0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)
      out.push([f(0), f(1), f(2)])
    }
  }
  out.push(at(points.length - 1))
  return out
}

const range = (n: number, from: number, to: number) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n)
const flipX = (p: Vec3): Vec3 => [-p[0], p[1], p[2]]

/** Face planes on the viewer's right half, as landmark numbers, clockwise as the viewer sees them. `h1`…`h3` are points on the ball. */
const PLANES: { id: string; name: string; at: (number | string)[]; middle?: boolean }[] = [
  { id: 'forehead', name: 'Forehead, front', at: ['h1', 'h2', 334, 9] },
  { id: 'forehead-side', name: 'Forehead, side', at: ['h2', 'h3', 389, 300, 334] },
  { id: 'socket', name: 'Eye socket', at: [168, 9, 336, 334, 300, 263, 374, 362] },
  { id: 'nose-side', name: 'Nose, side', at: [168, 362, 358, 294, 4] },
  { id: 'cheek-front', name: 'Cheek, front', at: [362, 374, 263, 345, 411, 358] },
  { id: 'cheekbone', name: 'Cheekbone', at: [263, 300, 389, 454, 345] },
  { id: 'cheek-side', name: 'Cheek, side', at: [345, 454, 361, 288, 397, 379, 432, 411] },
  { id: 'muzzle-side', name: 'Muzzle, side', at: [358, 411, 432, 291] },
  { id: 'chin-side', name: 'Chin, side', at: [291, 432, 379, 377, 262] },
]
const MIDDLE: { id: string; name: string; at: number[] }[] = [
  { id: 'nose-under', name: 'Nose, underside', at: [4, 294, 2, 64] },
  { id: 'muzzle', name: 'Muzzle, front', at: [2, 294, 358, 291, 17, 61, 129, 64] },
  { id: 'chin', name: 'Chin, front', at: [17, 291, 262, 377, 152, 148, 32, 61] },
]

export function buildConstruction(shape: HeadShape = IDEAL_HEAD): Construction {
  const { side: s, hair, nose, chin, eye } = shape
  const r = Math.sqrt(1 - s * s)
  const at = (i: number): Vec3 => shape.points[i] ?? [0, 0, 1]
  const strokes: Stroke3[] = []
  const put = (step: number, id: string, points: Vec3[], more: Partial<Stroke3> = {}) => strokes.push({ step, id, points, kind: 'main', ...more })
  const both = (step: number, id: string, points: Vec3[], more: Partial<Stroke3> = {}) => {
    put(step, `${id}-r`, points, more)
    put(step, `${id}-l`, points.map(flipX), { ...more })
  }
  /** Same line on both sides, but each from that side's own landmarks. */
  const pair = (step: number, id: string, ids: number[], more: Partial<Stroke3> = {}, start: Vec3[] = []) => {
    put(step, `${id}-r`, smooth([...start, ...ids.map(at)]), more)
    put(step, `${id}-l`, smooth([...start.map(flipX), ...ids.map((i) => at(MIRROR[i] ?? i))]), { ...more })
  }

  // 1. The ball. Its outline depends on the view, so it is added when projecting.
  put(1, 'ball-equator', range(48, 0, 2 * Math.PI).map((t): Vec3 => [Math.sin(t), 0, Math.cos(t)]), { kind: 'guide' })

  // 2. The sides sliced off.
  both(2, 'side-oval', range(48, 0, 2 * Math.PI).map((t): Vec3 => [s, r * Math.cos(t), r * Math.sin(t)]), { label: 'Side plane', labelAt: 0.86 })

  // 3. The cross on each side plane.
  both(3, 'cross-down', range(8, 1, -1).map((t): Vec3 => [s, r * t, 0]))
  both(3, 'cross-along', range(8, 1, -1).map((t): Vec3 => [s, 0, r * t]), { label: 'Tilt', labelAt: 0.9 })

  // 4. The brow line, right round the ball and along the side planes.
  const wide = Math.asin(s)
  put(4, 'brow', range(28, -wide, wide).map((t): Vec3 => [Math.sin(t), 0, Math.cos(t)]), { label: 'Brow line', labelAt: 0.5 })
  put(4, 'brow-back', range(20, wide, -wide).map((t): Vec3 => [Math.sin(t), 0, -Math.cos(t)]), { kind: 'guide' })

  // 5. The center line, right round the ball.
  put(5, 'center', range(30, Math.PI / 2, -Math.PI / 2).map((t): Vec3 => [0, Math.sin(t), Math.cos(t)]), { label: 'Center line', labelAt: 0.24 })
  put(5, 'center-back', range(20, Math.PI / 2, (3 * Math.PI) / 2).map((t): Vec3 => [0, Math.sin(t), Math.cos(t)]), { kind: 'guide' })

  // 6. Three equal parts: hairline to brow, brow to nose base, nose base to chin.
  const hr = Math.sqrt(1 - hair * hair)
  const hw = Math.min(hr, s)
  const ha = Math.asin(hw / hr)
  const noseZ = at(2)[2] - 0.06
  put(6, 'hairline', range(24, -ha, ha).map((t): Vec3 => [hr * Math.sin(t), hair, hr * Math.cos(t)]), { label: 'Hairline', labelAt: 0.5 })
  put(6, 'nose-line', range(24, -Math.PI / 2, Math.PI / 2).map((t): Vec3 => [s * Math.sin(t), nose, noseZ * Math.cos(t)]), { label: 'Nose base', labelAt: 0.5 })
  put(6, 'chin-line', range(12, -1.2, 1.2).map((t): Vec3 => [0.2 * Math.sin(t), chin, at(152)[2] - 0.1 + 0.1 * Math.cos(t)]), { label: 'Chin', labelAt: 0.5 })
  put(6, 'center-face', smooth([[0, 0, 1], [0, nose * 0.5, 1.01], [0, nose, noseZ + 0.02], [0, (nose + chin) / 2, at(17)[2] - 0.02], at(152)]))

  // 7. The jaw, dropped from the side planes.
  pair(7, 'jaw', [454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152], { label: 'Jaw', labelAt: 0.42 }, [[s, -0.04, 0.12]])
  pair(7, 'cheek', [300, 345, 411, 432, 262, 377], { label: 'Cheek', labelAt: 0.3 })

  // 8. Features.
  const eyeEdge: Vec3 = [Math.min(s, Math.abs(at(389)[0])), eye, at(389)[2]]
  put(8, 'eye-line', smooth([flipX(eyeEdge), [at(33)[0], eye, at(33)[2]], [at(133)[0], eye, at(133)[2]], [0, eye, at(168)[2]], [at(362)[0], eye, at(362)[2]], [at(263)[0], eye, at(263)[2]], eyeEdge]), { label: 'Eye line', labelAt: 0.5 })
  pair(8, 'eye', [263, 386, 362, 374, 263])
  put(8, 'nose-ridge', [at(168), at(4)])
  pair(8, 'nose-wedge', [417, 279, 294, 2])
  pair(8, 'nose-tip', [4, 294])
  put(8, 'nose-under', [at(4), at(2)], { label: 'Nose wedge', labelAt: 0 })
  put(8, 'mouth', smooth([at(61), at(13), at(291)]), { label: 'Mouth', labelAt: 0.5 })
  put(8, 'under-lip', smooth([at(182), at(17), at(406)]), { kind: 'guide' })
  both(
    8,
    'ear',
    range(28, 0, 2 * Math.PI).map((t): Vec3 => {
      const up = Math.cos(t)
      const back = Math.sin(t)
      const z = back > 0 ? -0.24 * back * (1 + 0.25 * up) : -0.04 * back
      return [s + 0.02 + 0.07 * Math.max(0, back), (nose / 2) * (1 - up), 0.02 - 0.07 * up + z]
    }),
    { label: 'Ear', labelAt: 0.25 },
  )

  // 9. The main planes.
  const ball: Record<string, Vec3> = {
    h1: [0, hair, hr],
    h2: [0.42, hair, Math.sqrt(Math.max(0, 1 - hair * hair - 0.42 ** 2))],
    h3: [Math.min(s, hr * 0.995), hair * 0.9, 0.1],
  }
  const planes: Plane3[] = []
  for (const p of PLANES) {
    const right = p.at.map((i) => (typeof i === 'string' ? (ball[i] as Vec3) : at(i)))
    const left = p.at.map((i) => (typeof i === 'string' ? flipX(ball[i] as Vec3) : at(MIRROR[i] ?? i)))
    planes.push({ id: `${p.id}-r`, name: p.name, points: right.reverse() }, { id: `${p.id}-l`, name: p.name, points: left })
  }
  for (const p of MIDDLE) planes.push({ id: p.id, name: p.name, points: p.at.map(at).reverse() })
  for (const x of [1, -1]) {
    const ring = range(20, 0, 2 * Math.PI).slice(0, -1).map((t): Vec3 => [s * x, r * Math.cos(t), r * Math.sin(t) * x])
    planes.push({ id: `side-${x}`, name: 'Side of the head', points: ring })
  }

  return { shape, strokes, planes, ball: solidOf(shape, planes, false), solid: solidOf(shape, planes, true) }
}

/** The sliced ball plus the face planes, closed underneath by the jaw. */
function solidOf(shape: HeadShape, planes: readonly Plane3[], withFace: boolean): Vec3[] {
  const out: Vec3[] = []
  const s = shape.side
  const K = 0.985
  const U = 28
  const V = 18
  const p = (u: number, v: number): Vec3 => {
    const a = (u / U) * 2 * Math.PI
    const b = (v / V) * Math.PI
    const x = Math.sin(b) * Math.sin(a)
    const y = Math.cos(b)
    const z = Math.sin(b) * Math.cos(a)
    // Below the brow a real face sits inside the ball, so the ball must not cover the features.
    return scale([Math.max(-s, Math.min(s, x)), y, withFace && y < 0.05 && z > 0 ? z * 0.7 : z], K)
  }
  for (let v = 0; v < V; v++)
    for (let u = 0; u < U; u++) {
      const [a, b, c, d] = [p(u, v), p(u, v + 1), p(u + 1, v + 1), p(u + 1, v)]
      if (v > 0) out.push(a, b, d)
      if (v < V - 1) out.push(b, c, d)
    }
  if (!withFace) return out
  for (const plane of planes) if (!plane.id.startsWith('side-')) out.push(...fan(plane.points))
  const jaw = [454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152]
  const under: Vec3 = [0, shape.nose - 0.05, 0.1]
  for (const right of [true, false]) {
    const line = jaw.map((i) => shape.points[right ? i : (MIRROR[i] ?? i)] ?? under)
    for (let i = 0; i < line.length - 1; i++) out.push(under, line[i] as Vec3, line[i + 1] as Vec3)
  }
  return out
}

/** Triangles of a polygon, around its middle so slightly bent planes still look flat. */
export function fan(points: readonly Vec3[]): Vec3[] {
  const c = middle(points)
  return points.flatMap((p, i) => [c, p, points[(i + 1) % points.length] as Vec3])
}

export function middle(points: readonly Vec3[]): Vec3 {
  return scale(points.reduce((a, b) => add(a, b), [0, 0, 0] as Vec3), 1 / points.length)
}

/** Area-weighted normal, pointing toward a viewer who sees the points in counter-clockwise order. */
export function planeNormal(points: readonly Vec3[]): Vec3 {
  let n: Vec3 = [0, 0, 0]
  const c = middle(points)
  points.forEach((p, i) => {
    n = add(n, cross(sub(p, c), sub(points[(i + 1) % points.length] as Vec3, c)))
  })
  return norm(n)
}

/** Where the shoulders are, in the same units and seen from the viewer's side. */
export interface Body {
  /** Pit of the neck. */
  origin: Vec3
  /** Toward the viewer's right shoulder, up, and forward. Longer vectors make a larger body. */
  right: Vec3
  up: Vec3
  front: Vec3
}

/** Shoulders for a head whose body can't be seen: upright, turned a third as far as the head. */
export function restingBody(head: Mat3, yaw: number): Body {
  const a = (yaw / 3) * (Math.PI / 180)
  const right: Vec3 = [Math.cos(a), 0, -Math.sin(a)]
  const front: Vec3 = [Math.sin(a), 0, Math.cos(a)]
  const base = apply(head, [0, -0.72, -0.3])
  return { origin: add(base, add([0, -1.42, 0], scale(front, 0.42))), right, up: [0, 1, 0], front }
}

/** 10. Neck and shoulders, already turned the way the viewer sees them. */
export function neckAndShoulders(head: Mat3, body: Body): Stroke3[] {
  const h = (p: Vec3) => apply(head, p)
  const b = (x: number, y: number, z: number): Vec3 => add(body.origin, add(scale(body.right, x), add(scale(body.up, y), scale(body.front, z))))
  const out: Stroke3[] = []
  for (const x of [1, -1]) {
    const side = x > 0 ? 'r' : 'l'
    const line = (id: string, points: Vec3[], more: Partial<Stroke3> = {}) => out.push({ id: `${id}-${side}`, step: 10, kind: 'main', points: smooth(points, 8), ...more })
    line('neck', [h([0.62 * x, -0.62, -0.12]), add(scale(h([0.5 * x, -0.95, -0.12]), 0.55), scale(b(0.52 * x, 0.75, -0.2), 0.45)), b(0.6 * x, 0.4, -0.2), b(1.05 * x, 0.12, -0.25), b(1.75 * x, -0.1, -0.2), b(2.12 * x, -0.4, -0.15), b(2.28 * x, -1.05, -0.1)], { label: 'Shoulder', labelAt: 0.8 })
    line('neck-muscle', [h([0.6 * x, -0.66, -0.16]), add(scale(h([0.42 * x, -0.95, 0.1]), 0.5), scale(b(0.3 * x, 0.55, 0), 0.5)), b(0.08 * x, 0, 0)], { label: 'Neck muscle', labelAt: 0.5 })
    line('collarbone', [b(0.1 * x, 0, 0), b(0.7 * x, 0.02, 0.08), b(1.25 * x, 0.1, -0.02), b(1.85 * x, 0.02, -0.15)], { label: 'Collarbone', labelAt: 0.6 })
  }
  return out
}
