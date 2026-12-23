/** Fits the Loomis construction to the landmarks of a real face. */
import { apply, clamp, fitSimilarity, matrixPose, orthonormalize, scale, sub, transpose, type Mat3, type Pose, type Vec2, type Vec3 } from '../math/vec'
import type { FoundFace, FoundPose } from '../detect/vision'
import { CANONICAL, IDEAL_HEAD, IDEAL_SIDE, MIRROR, shapeFrom, type Body, type HeadShape } from './construction'

export interface HeadFit {
  pose: Pose
  /** Center of the ball in image pixels, y down. */
  center: Vec2
  /** Radius of the ball in image pixels. */
  radius: number
  shape: HeadShape
  body: Body | null
}

export interface FoundHead extends HeadFit {
  /** Reasons to distrust the fit, in words. Empty when it looks sound. */
  doubts: string[]
}

/** Points that hardly move with expression: they carry the pose. The jaw and lips follow the mouth. */
const STEADY = new Map<number, number>()
for (const i of [168, 6, 197, 195, 8, 9, 151, 10, 4, 2]) STEADY.set(i, 2)
for (const i of [33, 133, 263, 362, 70, 105, 107, 300, 334, 336, 127, 356, 234, 454, 162, 389, 21, 251, 54, 284, 67, 297, 116, 345, 123, 352, 98, 327]) STEADY.set(i, 1.5)
for (const i of [152, 172, 397, 58, 288, 61, 291]) STEADY.set(i, 0.25)
const IDS = [...STEADY.keys()]

export function fitHead(face: Pick<FoundFace, 'points' | 'matrix' | 'zoomed'>, pose: FoundPose | null): FoundHead {
  const up = face.points.slice(0, 468).map((p): Vec3 => [p[0], -p[1], p[2]])
  const fit = fitSimilarity(IDS.map((i) => CANONICAL[i] as Vec3), IDS.map((i) => up[i] as Vec3), IDS.map((i) => STEADY.get(i) as number))
  const back = transpose(fit.rotation)
  // This person's face, turned to look straight ahead, in canonical units.
  const own = up.map((p) => scale(apply(back, sub(p, fit.offset)), 1 / fit.scale))
  const at = (i: number) => own[i] as Vec3
  const brow = (at(8)[1] + at(9)[1]) / 2
  const glabella = at(9)[2]
  const mid = (at(168)[0] + at(2)[0] + at(8)[0]) / 3
  const half = (Math.abs(at(454)[0] - mid) + Math.abs(at(234)[0] - mid)) / 2
  const thirds = (brow - at(152)[1]) * 0.75
  // An open mouth lengthens the face, so the width has the larger say in the size of the ball.
  const r = thirds * 0.4 + (half / IDEAL_SIDE) * 0.6
  const side = clamp(half / r + 0.004, 0.66, 0.82)
  const cz = glabella - r
  const points = own.map((p): Vec3 => [(p[0] - mid) / r, (p[1] - brow) / r, (p[2] - cz) / r])
  const c = apply(fit.rotation, [mid, brow, cz])
  const center: Vec2 = [fit.offset[0] + c[0] * fit.scale, -(fit.offset[1] + c[1] * fit.scale)]
  const radius = fit.scale * r
  const angles = matrixPose(fit.rotation)

  const doubts: string[] = []
  if (Math.abs(angles.yaw) > 52) doubts.push('the head is turned so far that half the face is hidden')
  if (Math.abs(angles.pitch) > 38) doubts.push('the head is tilted steeply')
  if (radius * 2 < 70) doubts.push('the face is very small in the photo')
  if (face.matrix && angleBetween(fit.rotation, orthonormalize(face.matrix as unknown as Mat3)) > 24) doubts.push('two ways of measuring the pose disagree')
  if (lopsided(points) > 0.16) doubts.push('the face looks lopsided to the detector')
  return { pose: angles, center, radius, shape: shapeFrom(points, side), body: pose ? bodyFrom(pose, center, radius) : null, doubts }
}

function lopsided(points: readonly Vec3[]): number {
  let worst = 0
  for (const i of [33, 133, 105, 454, 61, 172]) {
    const a = points[i] as Vec3
    const b = points[MIRROR[i] ?? i] as Vec3
    worst = Math.max(worst, Math.abs(a[1] - b[1]))
  }
  return worst
}

function angleBetween(a: Mat3, b: Mat3): number {
  let t = 0
  for (let i = 0; i < 9; i++) t += (a[i] as number) * (b[i] as number)
  return (Math.acos(clamp((t - 1) / 2, -1, 1)) * 180) / Math.PI
}

/** Shoulders from the pose detector, when both are really in the picture. */
function bodyFrom(p: FoundPose, center: Vec2, radius: number): Body | null {
  const [l, r] = [p.points[12], p.points[11]] as [Vec3, Vec3]
  if ((p.seen[11] ?? 0) < 0.5 || (p.seen[12] ?? 0) < 0.5) return null
  const view = (q: Vec3): Vec3 => [(q[0] - center[0]) / radius, -(q[1] - center[1]) / radius, 0]
  // Landmark 11 is the subject's left shoulder. Seen from behind, the two swap sides.
  const [a, b] = l[0] < r[0] ? [view(l), view(r)] : [view(r), view(l)]
  const width = b[0] - a[0]
  if (width < 1.2 || width > 7) return null
  const depth = clamp((l[0] < r[0] ? r[2] - l[2] : l[2] - r[2]) / radius, -3, 3)
  const right: Vec3 = [width / 3.8, (b[1] - a[1]) / 3.8, depth / 3.8]
  const k = Math.max(0.85, Math.hypot(right[0], right[2]))
  const slope = Math.atan2(right[1], right[0])
  const up: Vec3 = [-Math.sin(slope) * k, Math.cos(slope) * k, 0]
  // The joints sit a little below the pit of the neck.
  const origin: Vec3 = [(a[0] + b[0]) / 2 + up[0] * 0.4, (a[1] + b[1]) / 2 + up[1] * 0.4, 0.1]
  return { origin, right, up, front: [-right[2], 0, right[0]] }
}

/** Where a manual fit starts: an ideal head in the upper middle of the picture. */
export function startingFit(width: number, height: number, hint?: { center: Vec2; radius: number } | null): HeadFit {
  const radius = hint?.radius ?? Math.min(width, height) * 0.22
  return {
    pose: { yaw: 0, pitch: 0, roll: 0 },
    center: hint?.center ?? [width / 2, Math.max(radius * 1.25, height * 0.34)],
    radius,
    shape: IDEAL_HEAD,
    body: null,
  }
}
