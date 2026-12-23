import { clamp, dist2, type Vec2 } from '../math/vec'
import { bendOf, sampleCurve } from './curve'
import { SIDES, frameOf, type Figure, type Side } from './figure'
import { longLeg, weightOf, type GestureStep } from './strokes'

export interface Facts {
  weight: ReturnType<typeof weightOf>
  /** Degrees the line tips down toward the viewer's right. Null when it is seen too much end-on to tell. */
  shoulders: number | null
  hips: number | null
  /** The viewer's side on which the torso is squeezed shorter. */
  pinch: 'left' | 'right' | null
  facing: 'front' | 'back' | 'side'
}

const tilt = (a: readonly number[], b: readonly number[], least: number): number | null => {
  const [p, q] = (a[0] as number) <= (b[0] as number) ? [a, b] : [b, a]
  const dx = (q[0] as number) - (p[0] as number)
  const dy = (q[1] as number) - (p[1] as number)
  return Math.hypot(dx, dy) < least || dx < least * 0.5 ? null : (Math.atan2(dy, dx) * 180) / Math.PI
}

export function factsOf(f: Figure): Facts {
  const j = f.joints
  const fr = frameOf(f)
  const shoulders = tilt(j.shoulderL, j.shoulderR, fr.torso * 0.32)
  const hips = tilt(j.hipL, j.hipR, fr.torso * 0.16)
  const upright = fr.up[1] < -0.55
  const open = shoulders !== null && hips !== null ? shoulders - hips : 0
  return {
    weight: weightOf(f),
    shoulders,
    hips,
    pinch: !upright || Math.abs(open) < 6 ? null : open > 0 ? 'right' : 'left',
    facing: fr.chestFront[2] > 0.45 ? 'front' : fr.chestFront[2] < -0.45 ? 'back' : 'side',
  }
}

/** Which side of the picture one of the model's limbs is on, when that is clear enough to say. */
function sideName(f: Figure, s: Side, part: 'ankle' | 'wrist' | 'knee', noun: string): string {
  const o: Side = s === 'L' ? 'R' : 'L'
  const gap = f.joints[`${part}${s}`][0] - f.joints[`${part}${o}`][0]
  if (Math.abs(gap) < f.headSize * 0.25) return `the ${noun} ${f.joints[`${part}${s}`][2] >= f.joints[`${part}${o}`][2] ? 'nearer to' : 'further from'} you`
  return `the ${noun} on your ${gap < 0 ? 'left' : 'right'}`
}

const tips = (deg: number) => (Math.abs(deg) < 3 ? 'run level' : `drop to your ${deg > 0 ? 'right' : 'left'}`)

/** Where a bulge points, in words for the picture. */
function toward(points: readonly Vec2[]): string {
  const a = points[0] as Vec2
  const b = points[points.length - 1] as Vec2
  const L = dist2(a, b) || 1
  const { bow } = bendOf(points)
  const n: Vec2 = [(-(b[1] - a[1]) / L) * Math.sign(bow), ((b[0] - a[0]) / L) * Math.sign(bow)]
  if (Math.abs(n[0]) > Math.abs(n[1])) return n[0] > 0 ? 'to your right' : 'to your left'
  return n[1] > 0 ? 'downward' : 'upward'
}

/** One short sentence per step: what to look for in this pose, and why. */
export function gestureNotes(f: Figure, steps: readonly GestureStep[]): string[] {
  const facts = factsOf(f)
  const line = (id: string) => {
    const s = steps.flatMap((x) => x.strokes).find((x) => x.id === id)
    return s ? sampleCurve(s.knots, s.kind) : []
  }
  const long = longLeg(f)
  const action = line('action')
  const bend = bendOf(action)
  const wide = Math.abs(f.joints.ankleL[0] - f.joints.ankleR[0]) > frameOf(f).torso * 0.9
  const end = long && facts.weight === 'shared' && !wide ? 'the ground between the feet' : long ? sideName(f, long, 'ankle', 'foot') : 'the knees'
  const curve = bend.shape === 'straight' ? 'almost a straight, so its lean is the pose' : bend.shape === 'S' ? 'an S curve, and the whole pose hangs on it' : `a C curve bulging ${toward(action)}, and the whole pose hangs on it`

  const lean = Math.hypot(f.headUp[0], f.headUp[1]) < 0.4 ? null : (Math.atan2(f.headUp[0], -f.headUp[1]) * 180) / Math.PI
  const spineLean = (Math.atan2(frameOf(f).up[0], -frameOf(f).up[1]) * 180) / Math.PI
  const against = lean !== null && Math.abs(((lean - spineLean + 540) % 360) - 180) > 12
  const head =
    lean === null
      ? 'The head tips toward or away from you, so the egg looks short: place it before any feature.'
      : Math.abs(lean) < 6
        ? 'The head sits upright: place the egg first, because every other size is judged against it.'
        : Math.abs(lean) > 60
          ? `The head is far off upright, so turn the whole egg${against ? ' and let it break from the line of the back' : ' and keep it in line with the back'}.`
          : `The head leans to your ${lean > 0 ? 'right' : 'left'}${against ? ', against the spine, and that break keeps the pose alive' : ', carrying on the line of the spine'}.`

  const back = line('spine')
  const sp = bendOf(back)
  const spine =
    sp.shape === 'straight'
      ? 'The back is nearly straight here: feel it push up through the ribcage rather than bend.'
      : sp.shape === 'S'
        ? 'The spine makes an S: the ribcage and pelvis lean different ways, and the curve joins them.'
        : `The spine bows ${toward(back)}: that side of the torso stretches while the other compresses.`

  const pelvis =
    facts.hips === null
      ? 'You see the pelvis from its side: look at whether the bowl tips forward or back, because that sets the lower back.'
      : Math.abs(facts.hips) < 4
        ? 'The top of the pelvis is level: the weight is spread, or it is not standing on one leg.'
        : `The bowl of the pelvis tips down to your ${facts.hips > 0 ? 'right' : 'left'}${carries(f, facts, facts.hips) ? ': the high side is pushed up by the standing leg' : ', so the waist above it has to bend back'}.`

  const { shoulders: a, hips: b } = facts
  const lines =
    a === null || b === null
      ? 'From this angle one line is seen nearly end-on, so judge the twist: which way the chest faces against the pelvis.'
      : facts.pinch
        ? `The two lines close up on your ${facts.pinch}: that side pinches, and the other side stretches.`
        : Math.abs(a - b) < 6
          ? `Shoulders and hips both ${tips((a + b) / 2)}, so neither side of the waist pinches.`
          : `The shoulders ${tips(a)} and the hips ${tips(b)}: that difference is the rhythm of the torso.`

  const w = facts.weight
  const standing =
    w === 'none'
      ? `No leg stands straight under the body, so begin with ${long ? `${sideName(f, long, 'ankle', 'leg')}, which carries on the long line` : 'the thigh that shows most of its length'}.`
      : w === 'shared'
        ? wide
          ? 'The feet stand wide and share the weight: start with the longer leg, and keep the body’s middle hanging between them.'
          : 'Both legs share the weight: the point between the feet sits under the pit of the neck.'
        : `The weight sits on ${sideName(f, w, 'ankle', 'leg')}: its foot is almost under the head, so draw it firm.`
  const first: Side = w === 'L' || w === 'R' ? w : (long ?? 'L')
  const second: Side = first === 'L' ? 'R' : 'L'
  const kneeBend = (s: Side) => {
    const k = f.joints[`knee${s}`], h = f.joints[`hip${s}`], n = f.joints[`ankle${s}`]
    const u = [h[0] - k[0], h[1] - k[1], h[2] - k[2]] as const
    const v = [n[0] - k[0], n[1] - k[1], n[2] - k[2]] as const
    return 180 - (Math.acos(clamp((u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v) || 1), -1, 1)) * 180) / Math.PI
  }
  const other =
    kneeBend(second) > 62
      ? 'The other leg folds: one sweep to the knee and a second from it, with the change of direction kept sharp.'
      : w === 'L' || w === 'R'
        ? 'The other leg only balances, so its line can be lighter and looser than the standing one.'
        : 'The second leg answers the first: full at the front of the thigh, then full behind at the calf.'

  const high = SIDES.filter((s) => f.joints[`wrist${s}`][1] < f.joints[`shoulder${s}`][1])
  const arms =
    high.length === 2
      ? 'Both arms reach above the shoulders: let each sweep start in the ribs, because the shoulder lifts with the arm.'
      : high.length === 1
        ? 'One arm is raised and one is low: draw both as a single flow across the shoulders, so they balance.'
        : 'Draw each arm as one sweep from shoulder to wrist, bowed on the outside, so it hangs instead of sticking out.'
  const ends = w === 'none' ? 'Block hands and feet as simple wedges: their direction finishes each limb’s line.' : 'Block hands and feet as simple wedges: the feet show the ground plane, the hands finish each arm’s line.'
  return [`Look for the longest sweep, from the head to ${end}: ${curve}.`, head, spine, pelvis, lines, standing, other, arms, ends]
}

/** Is the raised side of the pelvis over the leg that carries the weight? */
function carries(f: Figure, facts: Facts, hipTilt: number): boolean {
  if (facts.weight !== 'L' && facts.weight !== 'R') return false
  const x = f.joints[`hip${facts.weight}`][0]
  const o = f.joints[`hip${facts.weight === 'L' ? 'R' : 'L'}`][0]
  return hipTilt > 0 ? x < o : x > o
}
