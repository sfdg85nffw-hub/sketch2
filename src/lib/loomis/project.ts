/** Turns the 3D construction into flat strokes, split into what the viewer sees and what lies behind. */
import { apply, dot, type Mat3, type Vec2, type Vec3 } from '../math/vec'
import { neckAndShoulders, planeNormal, type Body, type Construction, type Stroke3 } from './construction'

export interface Run {
  points: Vec2[]
  hidden: boolean
}

export interface FlatStroke {
  id: string
  step: number
  kind: 'main' | 'guide'
  runs: Run[]
  label?: string
  /** Where the label hangs, or null when that spot is hidden. */
  labelPoint: Vec2 | null
}

export interface FlatPlane {
  id: string
  name: string
  points: Vec2[]
  /** 0 (facing away from the light) to 1. */
  light: number
  depth: number
}

/** Orthographic: view x and y are kept, z only decides what is in front. */
export class Occluder {
  private readonly t: Float64Array
  constructor(triangles: readonly Vec3[]) {
    const out: number[] = []
    for (let i = 0; i + 2 < triangles.length; i += 3) {
      const [a, b, c] = [triangles[i] as Vec3, triangles[i + 1] as Vec3, triangles[i + 2] as Vec3]
      const det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
      if (Math.abs(det) < 1e-9) continue
      out.push(...a, ...b, ...c, det)
    }
    this.t = Float64Array.from(out)
  }

  /** Depth of the nearest surface at this spot, or -Infinity. */
  depthAt(x: number, y: number): number {
    const t = this.t
    let best = -Infinity
    for (let i = 0; i < t.length; i += 10) {
      const ax = t[i] as number, ay = t[i + 1] as number, bx = t[i + 3] as number, by = t[i + 4] as number, cx = t[i + 6] as number, cy = t[i + 7] as number
      if ((x < ax && x < bx && x < cx) || (x > ax && x > bx && x > cx) || (y < ay && y < by && y < cy) || (y > ay && y > by && y > cy)) continue
      const det = t[i + 9] as number
      const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / det
      const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / det
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue
      const z = u * (t[i + 2] as number) + v * (t[i + 5] as number) + (1 - u - v) * (t[i + 8] as number)
      if (z > best) best = z
    }
    return best
  }

  hides(p: Vec3, slack = 0.045): boolean {
    return this.depthAt(p[0], p[1]) > p[2] + slack
  }
}

/** Break long spans up so that visibility is tested often enough. */
function resample(points: readonly Vec3[], most = 0.05): Vec3[] {
  const out: Vec3[] = []
  points.forEach((p, i) => {
    const q = points[i + 1]
    out.push(p)
    if (!q) return
    const d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])
    const n = Math.ceil(d / most)
    for (let k = 1; k < n; k++) out.push([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n, p[2] + ((q[2] - p[2]) * k) / n])
  })
  return out
}

export function flatten(stroke: Pick<Stroke3, 'id' | 'step' | 'kind' | 'label' | 'labelAt'>, view: readonly Vec3[], solid: Occluder): FlatStroke {
  const pts = resample(view)
  const hidden = pts.map((p) => solid.hides(p))
  // Ignore flickers of a sample or two.
  for (let i = 1; i < hidden.length - 1; i++) if (hidden[i - 1] === hidden[i + 1]) hidden[i] = hidden[i - 1] as boolean
  const runs: Run[] = []
  pts.forEach((p, i) => {
    const h = hidden[i] as boolean
    const last = runs[runs.length - 1]
    if (last && last.hidden === h) last.points.push([p[0], p[1]])
    else {
      const start: Vec2[] = last ? [last.points[last.points.length - 1] as Vec2, [p[0], p[1]]] : [[p[0], p[1]]]
      runs.push({ points: start, hidden: h })
    }
  })
  const at = Math.round((stroke.labelAt ?? 0.5) * (pts.length - 1))
  const spot = pts[at]
  return {
    id: stroke.id,
    step: stroke.step,
    kind: stroke.kind,
    runs,
    ...(stroke.label ? { label: stroke.label } : {}),
    labelPoint: spot && !hidden[at] ? [spot[0], spot[1]] : null,
  }
}

export interface FlatHead {
  strokes: FlatStroke[]
  planes: FlatPlane[]
}

const LIGHT: Vec3 = [-0.48, 0.68, 0.55]

export function projectHead(c: Construction, rotation: Mat3, upTo: number, body: Body | null): FlatHead {
  const solid = new Occluder(c.solid.map((p) => apply(rotation, p)))
  // Before the jaw exists there is only the ball to hide things behind.
  const early = upTo < 7 ? new Occluder(c.ball.map((p) => apply(rotation, p))) : solid
  const strokes: FlatStroke[] = []

  // The ball's outline: a circle, less whatever the side planes cut away.
  const sliced = upTo >= 2
  const rim: Vec3[][] = [[]]
  for (let i = 0; i <= 120; i++) {
    const t = (i / 120) * 2 * Math.PI + Math.PI / 2
    const p: Vec3 = [Math.cos(t), Math.sin(t), 0]
    // Row 0 of the inverse rotation gives the head's own x for this point.
    const x = rotation[0] * p[0] + rotation[3] * p[1] + rotation[6] * p[2]
    if (sliced && Math.abs(x) > c.shape.side) {
      if (rim[rim.length - 1]?.length) rim.push([])
    } else rim[rim.length - 1]?.push(p)
  }
  rim.filter((r) => r.length > 1).forEach((r, i) =>
    strokes.push(flatten({ id: `ball-${i}`, step: 1, kind: 'main', ...(i === 0 ? { label: 'Ball', labelAt: 0.06 } : {}) }, r, early)),
  )
  for (const s of c.strokes) {
    if (s.step > upTo) continue
    if (s.id === 'ball-equator' && upTo >= 4) continue
    strokes.push(flatten(s, s.points.map((p) => apply(rotation, p)), early))
  }
  if (upTo >= 10 && body) for (const s of neckAndShoulders(rotation, body)) strokes.push(flatten(s, s.points, solid))

  const planes: FlatPlane[] = []
  if (upTo >= 9) {
    for (const plane of c.planes) {
      const pts = plane.points.map((p) => apply(rotation, p))
      const n = planeNormal(pts)
      if (n[2] <= 0.02) continue
      const depth = pts.reduce((a, p) => a + p[2], 0) / pts.length
      const mid = [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length, depth] as const
      if (solid.hides(mid, 0.3)) continue
      const l = Math.hypot(...LIGHT)
      planes.push({ id: plane.id, name: plane.name, points: pts.map((p): Vec2 => [p[0], p[1]]), light: Math.max(0, (dot(n, LIGHT) / l + 0.3) / 1.3), depth })
    }
    planes.sort((a, b) => a.depth - b.depth)
  }
  return { strokes, planes }
}
