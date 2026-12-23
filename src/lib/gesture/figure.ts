/**
 * The figure behind a gesture drawing: where the joints are and how the masses face.
 * Coordinates are image pixels, x right and y down, with z toward the viewer in the same unit.
 */
import type { FoundPose } from '../detect/vision'
import { add, clamp, cross, dot, len, mix3, norm, scale, sub, type Vec2, type Vec3 } from '../math/vec'

export const JOINTS = [
  'head', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR', 'handL', 'handR',
  'hipL', 'hipR', 'kneeL', 'kneeR', 'ankleL', 'ankleR', 'heelL', 'heelR', 'toeL', 'toeR',
] as const
export type Joint = (typeof JOINTS)[number]
/** The model's own left and right. */
export type Side = 'L' | 'R'
export const SIDES: readonly Side[] = ['L', 'R']

export interface Figure {
  joints: Record<Joint, Vec3>
  /** 0 to 1, how sure the detector is. Points set by hand are 1. */
  seen: Record<Joint, number>
  /** Unit vector from chin to crown. */
  headUp: Vec3
  /** Unit vector the face points along. */
  headFace: Vec3
  /** Chin to crown. */
  headSize: number
  /** How far the middle of the back strays from the straight between neck and pelvis, as a share of it. Null when only the joints say. */
  bow: number | null
}

export const mid = (a: Vec3, b: Vec3) => mix3(a, b, 0.5)
export const flat = (v: Vec3): Vec2 => [v[0], v[1]]
/** Cross product for a space with y down. */
export const crossDown = (a: Vec3, b: Vec3) => cross(b, a)
/** The part of v at right angles to the unit vector n. */
export const across = (v: Vec3, n: Vec3) => sub(v, scale(n, dot(v, n)))

export interface Frame {
  shoulders: Vec3
  hips: Vec3
  /** Neck base to pelvis in three dimensions. */
  torso: number
  /** Unit vectors. `left` points to the model's left, `front` out of the belly. */
  up: Vec3
  hipLeft: Vec3
  shoulderLeft: Vec3
  front: Vec3
  chestFront: Vec3
}

export function frameOf(f: Figure): Frame {
  const j = f.joints
  const shoulders = mid(j.shoulderL, j.shoulderR)
  const hips = mid(j.hipL, j.hipR)
  const spine = sub(shoulders, hips)
  const up = norm(spine)
  const hipLeft = norm(across(sub(j.hipL, j.hipR), up))
  const shoulderLeft = norm(across(sub(j.shoulderL, j.shoulderR), up))
  return { shoulders, hips, torso: len(spine), up, hipLeft, shoulderLeft, front: crossDown(hipLeft, up), chestFront: crossDown(shoulderLeft, up) }
}

const MP: Record<Exclude<Joint, 'head' | 'handL' | 'handR'>, number> = {
  shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, wristL: 15, wristR: 16,
  hipL: 23, hipR: 24, kneeL: 25, kneeR: 26, ankleL: 27, ankleR: 28, heelL: 29, heelR: 30, toeL: 31, toeR: 32,
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] as number

export function figureFromPose(p: FoundPose): Figure {
  // Pixels per meter, so depth from the model's own 3D guess can join the pixel positions.
  const hipPx = mid(p.points[23] as Vec3, p.points[24] as Vec3)
  let a = 0
  let b = 0
  for (const i of [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    const w = p.world[i] as Vec3
    const q = p.points[i] as Vec3
    a += w[0] * (q[0] - hipPx[0]) - w[1] * (q[1] - hipPx[1])
    b += w[0] ** 2 + w[1] ** 2
  }
  const k = Math.abs(a / (b || 1)) || 1
  const at = (i: number): Vec3 => [(p.points[i] as Vec3)[0], (p.points[i] as Vec3)[1], (p.world[i] as Vec3)[2] * k]
  const see = (...i: number[]) => i.reduce((s, n) => s + (p.seen[n] ?? 0), 0) / i.length

  const joints = {} as Record<Joint, Vec3>
  const seen = {} as Record<Joint, number>
  for (const [name, i] of Object.entries(MP) as [keyof typeof MP, number][]) {
    joints[name] = at(i)
    seen[name] = see(i)
  }
  // Knuckles sit halfway along the hand.
  const hand = (wrist: number, pinky: number, index: number) => add(at(wrist), scale(sub(mid(at(pinky), at(index)), at(wrist)), 1.95))
  joints.handL = hand(15, 17, 19)
  joints.handR = hand(16, 18, 20)
  seen.handL = see(15, 17, 19)
  seen.handR = see(16, 18, 20)

  const ears = mid(at(7), at(8))
  const eyes = mid(at(2), at(5))
  const mouth = mid(at(9), at(10))
  const earLine = norm(sub(at(7), at(8)))
  const torso = len(sub(mid(joints.shoulderL, joints.shoulderR), hipPx))
  const headSize = median([len(sub(at(7), at(8))) * 1.5, len(sub(eyes, mouth)) * 3.1, torso * 0.46])
  const headUp = norm(across(sub(eyes, mouth), earLine))
  const headFace = norm(crossDown(earLine, headUp))
  // The ears sit a little below and behind the middle of the head.
  joints.head = add(ears, add(scale(headUp, headSize * 0.1), scale(headFace, headSize * 0.04)))
  seen.head = see(0, 7, 8)
  const f: Figure = { joints, seen, headUp, headFace, headSize, bow: null }
  f.bow = p.mask ? bowFromMask(f, p) : null
  return f
}

/** Where the middle of the waist really is, read off the figure's outline when no arm is in the way. */
function bowFromMask(f: Figure, p: FoundPose): number | null {
  const m = p.mask
  if (!m) return null
  const fr = frameOf(f)
  const s = flat(fr.shoulders)
  const h = flat(fr.hips)
  const L = Math.hypot(h[0] - s[0], h[1] - s[1])
  if (L < fr.torso * 0.5) return null
  const n: Vec2 = [-(h[1] - s[1]) / L, (h[0] - s[0]) / L]
  const kx = m.width / p.size[0]
  const ky = m.height / p.size[1]
  const inside = (x: number, y: number) => {
    const c = Math.round(x * kx)
    const r = Math.round(y * ky)
    return c >= 0 && r >= 0 && c < m.width && r < m.height && (m.data[r * m.width + c] as number) > 0.5
  }
  const found: number[] = []
  for (const t of [0.45, 0.55, 0.65]) {
    const c: Vec2 = [s[0] + (h[0] - s[0]) * t, s[1] + (h[1] - s[1]) * t]
    if (!inside(c[0], c[1])) continue
    const reach = (dir: number) => {
      let d = 0
      while (d < L && inside(c[0] + n[0] * d * dir, c[1] + n[1] * d * dir)) d += L / 80
      return d
    }
    const a = reach(1)
    const b = reach(-1)
    const wide = a + b
    if (wide < L * 0.25 || wide > L * 0.85) continue
    // An arm crossing the waist would pull the middle its way.
    const blocked = SIDES.some((side) =>
      [[`elbow${side}`, `shoulder${side}`], [`elbow${side}`, `wrist${side}`], [`wrist${side}`, `hand${side}`]].some(([p0, p1]) => {
        for (let i = 0; i <= 10; i++) {
          const q = mix3(f.joints[p0 as Joint], f.joints[p1 as Joint], i / 10)
          const along = ((q[0] - s[0]) * (h[0] - s[0]) + (q[1] - s[1]) * (h[1] - s[1])) / (L * L)
          const off = (q[0] - c[0]) * n[0] + (q[1] - c[1]) * n[1]
          if (Math.abs(along - t) < 0.12 && off < a + L * 0.04 && off > -b - L * 0.04) return true
        }
        return false
      }),
    )
    if (!blocked) found.push((a - b) / 2 / L)
  }
  return found.length ? clamp(median(found), -0.16, 0.16) : null
}

/** What the user taps when no figure is found, in this order. */
export const TAPS: readonly { joint: 'head' | 'shoulder' | 'hip' | 'hand' | 'foot'; side: 'left' | 'right' | null; ask: string }[] = [
  { joint: 'head', side: null, ask: 'Tap the middle of the head' },
  { joint: 'shoulder', side: 'left', ask: 'Tap the shoulder on your left' },
  { joint: 'shoulder', side: 'right', ask: 'Tap the shoulder on your right' },
  { joint: 'hip', side: 'left', ask: 'Tap the hip on your left' },
  { joint: 'hip', side: 'right', ask: 'Tap the hip on your right' },
  { joint: 'hand', side: 'left', ask: 'Tap the hand that belongs to the shoulder on your left' },
  { joint: 'hand', side: 'right', ask: 'Tap the hand that belongs to the shoulder on your right' },
  { joint: 'foot', side: 'left', ask: 'Tap the foot that belongs to the hip on your left' },
  { joint: 'foot', side: 'right', ask: 'Tap the foot that belongs to the hip on your right' },
]

/**
 * A figure from nine taps. Elbows and knees are guessed from how long the limbs should be,
 * and the figure is taken to face the viewer, so its left is on the viewer's right.
 */
export function figureFromTaps(t: readonly Vec2[]): Figure {
  const p = (i: number): Vec3 => [t[i]![0], t[i]![1], 0]
  const j = {} as Record<Joint, Vec3>
  j.head = p(0)
  j.shoulderR = p(1)
  j.shoulderL = p(2)
  j.hipR = p(3)
  j.hipL = p(4)
  j.handR = p(5)
  j.handL = p(6)
  const shoulders = mid(j.shoulderL, j.shoulderR)
  const hips = mid(j.hipL, j.hipR)
  const neck = Math.max(len(sub(shoulders, j.head)), 1)
  // A torso seen from the side of a crouch is short in the picture, so the head's distance keeps it honest.
  const torso = Math.max(len(sub(shoulders, hips)), neck * 1.2)
  const headSize = torso * 0.46
  const facing = clamp(len(sub(j.shoulderL, j.shoulderR)) / (torso * 0.72), 0, 1)
  const feet = [p(7), p(8)] as const
  // Turned sideways, the knees and toes point the way the feet lead the hips.
  const lead = Math.sign((feet[0][0] + feet[1][0]) / 2 - hips[0]) || 1
  const front = norm([lead * Math.sqrt(1 - facing ** 2), 0, facing + 0.05])
  const depth = Math.sqrt(1 - facing ** 2) * torso * 0.3 * -lead
  j.shoulderL = add(j.shoulderL, [0, 0, depth])
  j.shoulderR = add(j.shoulderR, [0, 0, -depth])
  j.hipL = add(j.hipL, [0, 0, depth * 0.7])
  j.hipR = add(j.hipR, [0, 0, -depth * 0.7])
  const bend = (a: Vec3, b: Vec3, whole: number, toward: Vec3): Vec3 => {
    const d = len(sub(b, a))
    const out = Math.sqrt(Math.max(0, (whole / 2) ** 2 - (d / 2) ** 2))
    const n = across(toward, norm(sub(b, a)))
    // Depth hides most of a missing length, so don't swing the joint all the way out.
    return add(mid(a, b), scale(norm([n[0], n[1], 0]), Math.min(out, whole * 0.32) * clamp(Math.hypot(n[0], n[1]), 0, 1)))
  }
  for (const side of SIDES) {
    const out = side === 'L' ? 1 : -1
    const reach = norm(sub(j[`hand${side}`], j[`shoulder${side}`]))
    j[`wrist${side}`] = sub(j[`hand${side}`], scale(reach, headSize * 0.7))
    j[`elbow${side}`] = bend(j[`shoulder${side}`], j[`wrist${side}`], torso * 1.12, [out * facing - front[0] * 0.8, 0.7, 0])
    const foot = side === 'L' ? feet[1] : feet[0]
    const aim: Vec3 = norm([front[0] + out * 0.35 * facing, 0.35 * facing, front[2]])
    j[`ankle${side}`] = sub(foot, scale([aim[0], aim[1] + 0.35, aim[2]], headSize * 0.3))
    j[`toe${side}`] = add(foot, scale(aim, headSize * 0.42))
    j[`heel${side}`] = add(sub(foot, scale(aim, headSize * 0.42)), [0, headSize * 0.05, 0])
    j[`knee${side}`] = bend(j[`hip${side}`], j[`ankle${side}`], torso * 1.62, [front[0] + out * 0.3 * facing, -0.2, 0])
  }
  const headUp = norm(sub(j.head, shoulders))
  const seen = Object.fromEntries(JOINTS.map((n) => [n, 1])) as Record<Joint, number>
  return { joints: j, seen, headUp, headFace: norm(across(front, headUp)), headSize, bow: null }
}

/** Move one joint in the picture, keeping its depth. Hands and feet follow the wrist and ankle. */
export function moveJoint(f: Figure, name: Joint, to: Vec2): Figure {
  const was = f.joints[name]
  const d: Vec3 = [to[0] - was[0], to[1] - was[1], 0]
  const joints = { ...f.joints, [name]: add(was, d) }
  const seen = { ...f.seen, [name]: 1 }
  for (const s of SIDES) {
    if (name === `wrist${s}`) joints[`hand${s}`] = add(joints[`hand${s}`], d)
    if (name === `ankle${s}`) {
      joints[`heel${s}`] = add(joints[`heel${s}`], d)
      joints[`toe${s}`] = add(joints[`toe${s}`], d)
    }
  }
  return { ...f, joints, seen, bow: /shoulder|hip/.test(name) ? null : f.bow }
}
