import { add, clamp, cross, dist2, dot, len, mix3, norm, scale, sub, type Vec2, type Vec3 } from '../math/vec'
import { hull, sampleCurve, sweep, type CurveKind } from './curve'
import { SIDES, across, crossDown, flat, frameOf, mid, type Figure, type Side } from './figure'

export interface Stroke {
  id: string
  name: string
  /** Points on the line, in image pixels, in the order it should be drawn. */
  knots: Vec2[]
  kind: CurveKind
  /** Widest part of the line compared with the others: 1 is a leading line. */
  weight: number
  /** 0 to 1. Below 0.5 the detector couldn't see it, so the line is broken. */
  seen: number
}

export type Weight = Side | 'shared' | 'none'

export interface GestureStep {
  id: 'action' | 'head' | 'spine' | 'pelvis' | 'lines' | 'standing' | 'other' | 'arms' | 'ends'
  title: string
  strokes: Stroke[]
}

export const STEP_TITLES = ['Line of action', 'Head', 'Spine and ribcage', 'Pelvis tilt', 'Shoulders against hips', 'Weight-bearing leg', 'Other leg', 'Arms', 'Hands and feet'] as const

const angle = (a: Vec3, b: Vec3, c: Vec3) => (Math.acos(clamp(dot(norm(sub(a, b)), norm(sub(c, b))), -1, 1)) * 180) / Math.PI

/** Which leg carries the body: straight, on the ground, and under the middle of the mass. */
export function weightOf(f: Figure): Weight {
  const { joints: j } = f
  const fr = frameOf(f)
  const legs = SIDES.map((s) => {
    const hip = j[`hip${s}`]
    const knee = j[`knee${s}`]
    const ankle = j[`ankle${s}`]
    const long = len(sub(knee, hip)) + len(sub(ankle, knee))
    return { s, bend: 180 - angle(hip, knee, ankle), drop: (ankle[1] - hip[1]) / (long || 1), low: ankle[1], x: ankle[0], long }
  })
  const [a, b] = legs as [(typeof legs)[0], (typeof legs)[0]]
  const stands = (l: typeof a) => l.drop > 0.55 && l.bend < 70
  // With both legs folded the figure sits, kneels or jumps.
  if (!stands(a) && !stands(b)) return 'none'
  const size = Math.max(a.long, b.long)
  const mass = mix3(fr.shoulders, fr.hips, 0.55)[0]
  const off = (l: typeof a) => Math.abs(l.x - mass) / size
  const cost = (l: typeof a) => off(l) + (l.bend / 90) * 0.5 + (Math.max(a.low, b.low) - l.low) / size + (stands(l) ? 0 : 0.3)
  const gap = cost(a) - cost(b)
  const best = gap < 0 ? a : b
  const grounded = Math.abs(a.low - b.low) < size * 0.3
  // In a lunge no foot is under the body: the weight hangs between them.
  if (grounded && (Math.abs(gap) < 0.16 || off(best) > 0.3)) return 'shared'
  return best.s
}

/** The leg that carries the long line of the pose on from the torso, or null when both fold away from it. */
export function longLeg(f: Figure): Side | null {
  const j = f.joints
  const fr = frameOf(f)
  const down = norm([-fr.up[0], -fr.up[1], 0])
  const score = (s: Side) => {
    const hip = j[`hip${s}`]
    const long = len(sub(j[`knee${s}`], hip)) + len(sub(j[`ankle${s}`], j[`knee${s}`]))
    const to = sub(j[`ankle${s}`], fr.hips)
    return (dot([to[0], to[1], 0], down) + 0.25 * Math.hypot(to[0], to[1])) / (long || 1) + 0.08 * f.seen[`knee${s}`]
  }
  const w = weightOf(f)
  const l = score('L') + (w === 'L' ? 0.12 : 0)
  const r = score('R') + (w === 'R' ? 0.12 : 0)
  if (Math.max(l, r) < 0.45) return null
  return l >= r ? 'L' : 'R'
}

/** Skull base, base of the neck, middle of the back, sacrum. */
function spineOf(f: Figure): Vec2[] {
  const fr = frameOf(f)
  const j = f.joints
  const s = flat(fr.shoulders)
  const h = flat(fr.hips)
  const base = add(j.head, add(scale(f.headUp, -f.headSize * 0.3), scale(f.headFace, -f.headSize * 0.16)))
  const d: Vec2 = [h[0] - s[0], h[1] - s[1]]
  const L = Math.hypot(...d) || 1
  let bow = f.bow
  if (bow === null) {
    // The ribs sit square to the shoulder line and the pelvis square to the hip line; the back joins the two.
    const square = (a: Vec3, b: Vec3, width: number, other: Vec2): Vec2 => {
      const [x, y] = [b[0] - a[0], b[1] - a[1]]
      const l = Math.hypot(x, y) || 1
      let n: Vec2 = [-y / l, x / l]
      if (n[0] * d[0] + n[1] * d[1] < 0) n = [-n[0], -n[1]]
      const k = clamp(l / (fr.torso * width), 0, 1)
      const o = Math.hypot(...other) || 1
      return [n[0] * k + (other[0] / o) * (1 - k), n[1] * k + (other[1] / o) * (1 - k)]
    }
    const knees = mid(j.kneeL, j.kneeR)
    const top = square(j.shoulderL, j.shoulderR, 0.7, [d[0] * 0.75 + (s[0] - base[0]) * 0.8, d[1] * 0.75 + (s[1] - base[1]) * 0.8])
    const low = square(j.hipL, j.hipR, 0.42, [d[0] * 0.8 + (knees[0] - h[0]) * 0.25, d[1] * 0.8 + (knees[1] - h[1]) * 0.25])
    bow = clamp((((top[0] - low[0]) * -d[1] + (top[1] - low[1]) * d[0]) / L) * 0.125, -0.13, 0.13)
  }
  const n: Vec2 = [-d[1], d[0]]
  const at = (t: number, k: number): Vec2 => [s[0] + d[0] * t + n[0] * bow * k, s[1] + d[1] * t + n[1] * bow * k]
  return [flat(base), at(0.02, 0), at(0.52, 1), at(1.06, 0)]
}

function headStrokes(f: Figure): Stroke[] {
  const c = f.joints.head
  const [w, d, h] = [f.headSize * 0.37, f.headSize * 0.43, f.headSize * 0.52]
  const side = norm(cross(f.headUp, f.headFace))
  // Half-extent of the egg along any direction in the picture.
  const reach = (u: Vec2) => Math.hypot((side[0] * u[0] + side[1] * u[1]) * w, (f.headFace[0] * u[0] + f.headFace[1] * u[1]) * d, (f.headUp[0] * u[0] + f.headUp[1] * u[1]) * h)
  const l = Math.hypot(f.headUp[0], f.headUp[1])
  const up: Vec2 = l > 0.25 ? [f.headUp[0] / l, f.headUp[1] / l] : [0, -1]
  const right: Vec2 = [-up[1], up[0]]
  const [ru, rr] = [reach(up), reach(right)]
  const at = (a: number, b: number): Vec2 => [c[0] + up[0] * ru * a + right[0] * rr * b, c[1] + up[1] * ru * a + right[1] * rr * b]
  const out: Stroke[] = [{ id: 'head', name: 'Head', kind: 'closed', weight: 0.75, seen: f.seen.head, knots: [at(1, 0), at(0.12, 1), at(-1, 0), at(0.12, -1)] }]
  if (f.headFace[2] > -0.15) {
    // The line down the middle of the face wraps round the egg, so it shows turn and tilt at once.
    const on = (t: number): Vec2 => {
      const a = (t * Math.PI) / 180
      const p = add(c, add(scale(f.headFace, Math.cos(a) * d), scale(f.headUp, Math.sin(a) * h)))
      return flat(p)
    }
    out.push({ id: 'face', name: 'Middle of the face', kind: 'open', weight: 0.5, seen: f.seen.head, knots: [on(72), on(18), on(-30), on(-74)] })
  }
  return out
}

function ribs(f: Figure, spine: readonly Vec2[]): Stroke {
  const fr = frameOf(f)
  const wide = len(sub(f.joints.shoulderL, f.joints.shoulderR))
  const line = sampleCurve(spine.slice(1), 'open', 40)
  const top = line[2] as Vec2
  const low = line[24] as Vec2
  const L = dist2(top, low) || 1
  const ax: Vec2 = [(low[0] - top[0]) / L, (low[1] - top[1]) / L]
  const nx: Vec2 = [-ax[1], ax[0]]
  const half = Math.max(Math.hypot((fr.shoulderLeft[0] * nx[0] + fr.shoulderLeft[1] * nx[1]) * 0.4, (fr.chestFront[0] * nx[0] + fr.chestFront[1] * nx[1]) * 0.3) * Math.max(wide, fr.torso * 0.62), fr.torso * 0.17)
  // In a side view the ribs hang in front of the spine.
  const push = (fr.chestFront[0] * nx[0] + fr.chestFront[1] * nx[1]) * fr.torso * 0.05
  const at = (t: number, k: number): Vec2 => [top[0] + ax[0] * L * t + nx[0] * (half * k + push), top[1] + ax[1] * L * t + nx[1] * (half * k + push)]
  const dir = nx[0] > 0 ? 1 : -1
  return { id: 'ribs', name: 'Ribcage', kind: 'closed', weight: 0.6, seen: Math.min(f.seen.shoulderL, f.seen.shoulderR), knots: [at(-0.04, 0), at(0.58, dir), at(1.08, 0), at(0.58, -dir)] }
}

function pelvis(f: Figure, spine: readonly Vec2[]): Stroke[] {
  const fr = frameOf(f)
  const j = f.joints
  // Its axis follows the lower back, not the whole torso, so a twist or sway shows.
  const low = sub([...(spine[2] as Vec2), mid(fr.shoulders, fr.hips)[2]] as unknown as Vec3, fr.hips)
  const X = norm(sub(j.hipL, j.hipR))
  const Y = norm(across(low, X))
  const Z = crossDown(X, Y)
  const w = Math.max(len(sub(j.hipL, j.hipR)) * 0.72, fr.torso * 0.24)
  const depth = w * 0.62
  const rim = add(fr.hips, scale(Y, fr.torso * 0.2))
  const floor = sub(fr.hips, scale(Y, fr.torso * 0.13))
  const yl = Math.hypot(Y[0], Y[1]) || 1
  const across2: Vec2 = Y[1] < 0 ? [-Y[1] / yl, Y[0] / yl] : [Y[1] / yl, -Y[0] / yl]
  const ring = (c: Vec3, k: number, a: number): Vec2 => flat(add(c, add(scale(X, Math.cos(a) * w * k), scale(Z, Math.sin(a) * depth * k))))
  // Angle at which the ring reaches furthest to one side of the picture.
  const far = Math.atan2((Z[0] * across2[0] + Z[1] * across2[1]) * depth, (X[0] * across2[0] + X[1] * across2[1]) * w)
  const left = far + Math.PI
  const seen = Math.min(f.seen.hipL, f.seen.hipR)
  const down = add(floor, scale(Y, -fr.torso * 0.02))
  return [
    { id: 'rim', name: 'Pelvis, top', kind: 'closed', weight: 0.7, seen, knots: [ring(rim, 1, left), ring(rim, 1, left + Math.PI / 2), ring(rim, 1, far), ring(rim, 1, far + Math.PI / 2)] },
    { id: 'bowl', name: 'Pelvis, bowl', kind: 'open', weight: 0.7, seen, knots: [ring(rim, 1, left), ring(floor, 0.62, left), flat(down), ring(floor, 0.62, far), ring(rim, 1, far)] },
  ]
}

const straight = (id: string, name: string, a: Vec3, b: Vec3, past: number, seen: number): Stroke => {
  const [p, q] = a[0] <= b[0] ? [a, b] : [b, a]
  const e = (from: Vec3, to: Vec3): Vec2 => [to[0] + (to[0] - from[0]) * past, to[1] + (to[1] - from[1]) * past]
  return { id, name, kind: 'open', weight: 0.8, seen, knots: [e(q, p), e(p, q)] }
}

function leg(f: Figure, s: Side): Stroke[] {
  const j = f.joints
  const fr = frameOf(f)
  const [hip, knee, ankle] = [j[`hip${s}`], j[`knee${s}`], j[`ankle${s}`]]
  const out = scale(fr.hipLeft, s === 'L' ? 1 : -1)
  const thigh = sub(knee, hip)
  const shin = sub(ankle, knee)
  const [t, c] = [len(thigh), len(shin)]
  const foot = sub(j[`toe${s}`], j[`heel${s}`])
  const shinFront = across(len(foot) > 1 ? norm(foot) : fr.front, norm(shin))
  // The thigh is full in front and outside; the calf is full behind and pulls back in. Together they make the S of a leg.
  const a = add(mid(hip, knee), scale(add(scale(across(fr.front, norm(thigh)), 0.085), scale(across(out, norm(thigh)), 0.06)), t))
  const b = add(mix3(knee, ankle, 0.42), scale(add(scale(shinFront, -0.085), scale(across(out, norm(shin)), -0.015)), c))
  const bend = 180 - angle(hip, knee, ankle)
  const name = 'Leg'
  const seenT = Math.min(f.seen[`knee${s}`], f.seen[`hip${s}`])
  const seenC = Math.min(f.seen[`knee${s}`], f.seen[`ankle${s}`])
  if (bend > 62) {
    // Sharply folded: two sweeps that overlap at the knee, the second starting just before it.
    const start = add(knee, scale(norm(thigh), -t * 0.06))
    return [
      { id: `thigh${s}`, name: 'Thigh', kind: 'open', weight: 1, seen: seenT, knots: [flat(hip), flat(a), flat(knee)] },
      { id: `shin${s}`, name: 'Lower leg', kind: 'open', weight: 0.85, seen: seenC, knots: [flat(mix3(start, knee, 0.5)), flat(b), flat(ankle)] },
    ]
  }
  return [{ id: `leg${s}`, name, kind: 'open', weight: 1, seen: Math.min(seenT, f.seen[`ankle${s}`]), knots: [flat(hip), flat(a), flat(knee), flat(b), flat(ankle)] }]
}

function arm(f: Figure, s: Side): Stroke[] {
  const j = f.joints
  const [sh, el, wr] = [j[`shoulder${s}`], j[`elbow${s}`], j[`wrist${s}`]]
  const fr = frameOf(f)
  const upper = sub(el, sh)
  const fore = sub(wr, el)
  const bend = 180 - angle(sh, el, wr)
  const outer = scale(fr.shoulderLeft, s === 'L' ? 1 : -1)
  // The inside of the elbow points this way; with a straight arm, forward.
  const fold = bend > 22 ? norm(sub(mid(sh, wr), el)) : norm(add(fr.chestFront, scale(outer, -0.4)))
  const back = (dir: Vec3, k: number) => scale(across(fold, norm(dir)), -k * len(dir))
  const a = add(mix3(sh, el, 0.45), back(upper, bend > 22 ? 0.07 : 0.05))
  const b = add(mix3(el, wr, 0.4), back(fore, bend > 22 ? 0.06 : -0.05))
  const seen = (...n: number[]) => Math.min(...n)
  const [ss, se, sw] = [f.seen[`shoulder${s}`], f.seen[`elbow${s}`], f.seen[`wrist${s}`]]
  if (bend > 75)
    return [
      { id: `upper${s}`, name: 'Upper arm', kind: 'open', weight: 0.85, seen: seen(ss, se), knots: [flat(sh), flat(a), flat(el)] },
      { id: `fore${s}`, name: 'Forearm', kind: 'open', weight: 0.7, seen: seen(se, sw), knots: [flat(add(el, scale(upper, -0.04))), flat(b), flat(wr)] },
    ]
  return [{ id: `arm${s}`, name: 'Arm', kind: 'open', weight: 0.85, seen: seen(ss, se, sw), knots: [flat(sh), flat(a), flat(el), flat(b), flat(wr)] }]
}

/** A flat-sided block seen from here: the outline of its corners. */
const block = (corners: readonly Vec3[], merge: number): Vec2[] => hull(corners.map(flat), merge)

function hand(f: Figure, s: Side): Stroke {
  const w = f.joints[`wrist${s}`]
  const tip = f.joints[`hand${s}`]
  const h = f.headSize
  let d = sub(tip, w)
  const L = clamp(len(d), h * 0.35, h * 0.8)
  d = norm(d)
  // The palm's width runs square to the forearm's plane; without better knowledge, square to the view.
  const side = norm(Math.abs(d[2]) > 0.95 ? [1, 0, 0] : cross(d, [0, 0, 1]))
  const at = (t: number, k: number): Vec3 => add(w, add(scale(d, L * t), scale(side, k * h)))
  return { id: `hand${s}`, name: 'Hand', kind: 'corners', weight: 0.55, seen: f.seen[`hand${s}`], knots: block([at(0, 0.09), at(0, -0.09), at(0.5, 0.19), at(0.5, -0.19), at(1, 0.1), at(1, -0.1)], h * 0.06) }
}

function foot(f: Figure, s: Side): Stroke {
  const [ankle, heel, toe] = [f.joints[`ankle${s}`], f.joints[`heel${s}`], f.joints[`toe${s}`]]
  const h = f.headSize
  const d = norm(sub(toe, heel))
  const up = norm(across(sub(ankle, mid(heel, toe)), d))
  const side = cross(d, up)
  const at = (p: Vec3, fwd: number, rise: number, k: number): Vec3 => add(p, add(add(scale(d, fwd * h), scale(up, rise * h)), scale(side, k * h)))
  const pts = [1, -1].flatMap((k) => [at(ankle, 0.1, 0.06, k * 0.09), at(ankle, -0.1, 0.06, k * 0.09), at(heel, -0.05, -0.06, k * 0.11), at(toe, 0.1, -0.06, k * 0.17), at(toe, 0.02, 0.06, k * 0.17)])
  return { id: `foot${s}`, name: 'Foot', kind: 'corners', weight: 0.55, seen: Math.min(f.seen[`toe${s}`], f.seen[`ankle${s}`]), knots: block(pts, h * 0.07) }
}

/** The whole gesture, in the order it is drawn. */
export function buildGesture(f: Figure): GestureStep[] {
  const j = f.joints
  const fr = frameOf(f)
  const spine = spineOf(f)
  const long = longLeg(f)
  const carry = weightOf(f)
  const first: Side = carry === 'L' || carry === 'R' ? carry : (long ?? 'L')
  const second: Side = first === 'L' ? 'R' : 'L'

  // One path from crown to foot, then the single sweep closest to it.
  const crown = add(j.head, scale(f.headUp, f.headSize * 0.5))
  const back = sampleCurve(spine, 'open', 24)
  const path: Vec2[] = [flat(crown), flat(j.head), ...back]
  const stance = Math.abs(j.ankleL[0] - j.ankleR[0])
  if (long && carry === 'shared' && stance < fr.torso * 0.9) {
    // Standing evenly on both feet, the sweep comes down between them.
    path.push(flat(mid(j.kneeL, j.kneeR)), flat(mid(j.ankleL, j.ankleR)))
  } else if (long) {
    const l = leg(f, long)
    for (const s of l) path.push(...sampleCurve(s.knots, 'open', 30).slice(4))
  } else {
    // Both legs fold away: follow the thighs a little, so the line still says where the hips go.
    const knees = mid(j.kneeL, j.kneeR)
    path.push(flat(mix3(fr.hips, knees, 0.35)), flat(mix3(fr.hips, knees, 0.7)))
  }
  const legSeen = long ? Math.min(f.seen[`knee${long}`], f.seen[`ankle${long}`]) : 1
  const action: Stroke = { id: 'action', name: 'Line of action', kind: 'open', weight: 1.25, seen: Math.min(f.seen.head, legSeen), knots: sweep(path) }

  const back4: Stroke = { id: 'spine', name: 'Spine', kind: 'open', weight: 1, seen: Math.min(f.seen.shoulderL, f.seen.shoulderR, f.seen.hipL, f.seen.hipR), knots: spine }
  // The arm nearer the viewer first.
  const arms: Side[] = j.elbowL[2] + j.wristL[2] >= j.elbowR[2] + j.wristR[2] ? ['L', 'R'] : ['R', 'L']
  const T = STEP_TITLES
  return [
    { id: 'action', title: T[0], strokes: [action] },
    { id: 'head', title: T[1], strokes: headStrokes(f) },
    { id: 'spine', title: T[2], strokes: [back4, ribs(f, spine)] },
    { id: 'pelvis', title: T[3], strokes: pelvis(f, spine) },
    {
      id: 'lines',
      title: T[4],
      strokes: [
        straight('shoulders', 'Shoulder line', j.shoulderL, j.shoulderR, 0.16, Math.min(f.seen.shoulderL, f.seen.shoulderR)),
        straight('hips', 'Hip line', j.hipL, j.hipR, 0.4, Math.min(f.seen.hipL, f.seen.hipR)),
      ],
    },
    { id: 'standing', title: T[5], strokes: leg(f, first) },
    { id: 'other', title: T[6], strokes: leg(f, second) },
    { id: 'arms', title: T[7], strokes: arms.flatMap((s) => arm(f, s)) },
    { id: 'ends', title: T[8], strokes: [...arms.map((s) => hand(f, s)), foot(f, first), foot(f, second)] },
  ]
}
