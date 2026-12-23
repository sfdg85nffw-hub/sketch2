/**
 * Notes about one particular head. Every statement here is measured from the projected
 * construction, never looked up from a rule of thumb, so it can't disagree with the drawing.
 */
import { apply, poseMatrix, RAD, type Mat3, type Pose, type Vec3 } from '../math/vec'
import { IDEAL_HEAD, planeNormal, type Construction, type HeadShape } from './construction'

export interface HeadNotes {
  summary: string
  /** One note per step, 0 to 9. */
  steps: string[]
}

const near = (v: number) => Math.round(Math.abs(v) / 5) * 5
const degrees = (v: number) => `about ${Math.max(5, near(v))}°`
const STILL = 5

/** Measurements of the head as it lies on the page. All positions are in ball radii, y up. */
export interface Measured {
  /** Middle of the brow line below its ends (negative: it bows down). */
  browBow: number
  /** Where the center line crosses the brow, from the ball's middle. Negative is to the left. */
  centerX: number
  /** Width of the far half of the face over the near half, 0 to 1. */
  farOverNear: number
  /** Which side oval can be seen, and its width over its height. */
  sideSeen: 'left' | 'right' | 'none'
  sideWidth: number
  /** Slope on the page of the side plane's front-to-back line, in degrees. Negative tips the face down. */
  crossSlope: number
  /** Share of hairline-to-chin taken by forehead, nose and chin sections. */
  thirds: [number, number, number]
  /** Visible ear's middle minus the middle of the nose section. Positive: the ear is higher on the page. */
  earAbove: number
  /** Center of the ball to the chin, along the head's own up direction on the page. */
  ballBottomAt: 'chin' | 'mouth' | 'nose base' | 'above the nose base'
  underJaw: boolean
  topOfHead: boolean
}

export function measure(pose: Pose, shape: HeadShape = IDEAL_HEAD): Measured {
  // Take the lean out first: it turns the whole drawing without changing any of its shapes.
  const m = poseMatrix({ ...pose, roll: 0 })
  const at = (p: Vec3) => apply(m, p)
  const front = Math.sqrt(1 - shape.side ** 2)
  const brow = at([0, 0, 1])
  const ends = (at([shape.side, 0, front])[1] + at([-shape.side, 0, front])[1]) / 2
  const [l, r] = [at([-shape.side, 0, front])[0], at([shape.side, 0, front])[0]]
  const [a, b] = [Math.max(0, brow[0] - l), Math.max(0, r - brow[0])]
  const facing = at([1, 0, 0])[2]
  const forward = at([0, 0, 1])
  const hz = Math.sqrt(1 - shape.hair ** 2)
  const ys = [at([0, shape.hair, hz])[1], brow[1], at([0, shape.nose, 1])[1], at([0, shape.chin, shape.points[152]?.[2] ?? 0.9])[1]] as const
  const total = ys[0] - ys[3]
  const side = facing > 0 ? 1 : -1
  const ear = at([shape.side * side, shape.nose / 2, -0.12])[1]
  const nose = at([0, shape.nose / 2, 1])[1]
  const mouth = at([0, shape.mouth, 0.98])[1]
  const bottom = -1
  return {
    browBow: brow[1] - ends,
    centerX: brow[0],
    farOverNear: Math.max(a, b) > 0 ? Math.min(a, b) / Math.max(a, b) : 1,
    sideSeen: Math.abs(facing) < 0.1 ? 'none' : facing > 0 ? 'right' : 'left',
    sideWidth: Math.abs(facing),
    crossSlope: Math.atan2(forward[1], Math.abs(forward[0])) / RAD,
    thirds: [(ys[0] - ys[1]) / total, (ys[1] - ys[2]) / total, (ys[2] - ys[3]) / total],
    earAbove: ear - nose,
    ballBottomAt: bottom < (mouth + ys[3]) / 2 ? 'chin' : bottom < (mouth + ys[2]) / 2 ? 'mouth' : bottom < ys[2] + 0.12 ? 'nose base' : 'above the nose base',
    // The underside of the jaw faces straight down on the head.
    underJaw: at([0, -1, 0])[2] > 0.12,
    topOfHead: at([0, 1, 0])[2] > 0.12,
  }
}

const list = (parts: string[]) => (parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`)
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function describePose(pose: Pose): string {
  const parts: string[] = []
  const { yaw, pitch, roll } = pose
  if (Math.abs(yaw) >= STILL) parts.push(Math.abs(yaw) > 80 ? `in profile, facing your ${yaw < 0 ? 'left' : 'right'}` : `turned ${degrees(yaw)} to your ${yaw < 0 ? 'left' : 'right'}`)
  if (Math.abs(pitch) >= STILL) parts.push(`tilted ${pitch < 0 ? 'down' : 'up'} ${degrees(pitch)}`)
  if (Math.abs(roll) >= STILL) parts.push(`leaning ${degrees(roll)} to your ${roll < 0 ? 'left' : 'right'}`)
  if (!parts.length) return 'Facing you squarely, level and upright.'
  return `${upper(list(parts))}.`
}

const share = (v: number) => `${Math.round(v * 100)}%`

export function headNotes(pose: Pose, c: Construction, photo: boolean): HeadNotes {
  const { yaw, pitch, roll } = pose
  const m = measure(pose, c.shape)
  const turned = Math.abs(yaw) >= STILL
  const tilted = Math.abs(pitch) >= STILL
  const faces = yaw < 0 ? 'left' : 'right'
  const other = yaw < 0 ? 'right' : 'left'
  const rot = poseMatrix(pose)
  const s: string[] = []

  s.push(
    `Here the bottom of the ball falls ${m.ballBottomAt === 'above the nose base' ? 'above the base of the nose' : `level with the ${m.ballBottomAt}`}.` +
      (m.topOfHead ? ' You look onto the top of the head, so more of the ball shows above the face.' : m.underJaw ? ' You look up at the head, so less of the ball shows above the face.' : ''),
  )
  s.push(
    m.sideSeen === 'none'
      ? 'You face this head almost square on, so both cuts are seen edge-on: two upright lines instead of ovals.'
      : `You see the side plane on your ${m.sideSeen}. Its oval is about ${m.sideWidth > 0.93 ? 'as wide as it is tall' : `${share(m.sideWidth)} as wide as it is tall`}. The cut on the other side is out of sight.`,
  )
  s.push(
    m.sideWidth < 0.3
      ? `The side plane is too narrow to read a tilt from. ${tilted ? `Use the brow line instead: the head is tilted ${pitch < 0 ? 'down' : 'up'}.` : 'The head is level.'}`
      : Math.abs(m.crossSlope) < 4
        ? `The front-to-back line is level${Math.abs(roll) >= STILL ? ' on the head, before you lean the whole drawing' : ''}.`
        : `The front-to-back line ${m.crossSlope < 0 ? 'drops' : 'climbs'} toward the face at about ${Math.max(5, near(m.crossSlope))}° on the page.`,
  )
  s.push(
    Math.abs(m.browBow) < 0.035
      ? 'The brow is close to your eye level, so this line is almost straight.'
      : `The brow line bows ${m.browBow < 0 ? 'downward, because you see the head from above' : 'upward, because you see the head from below'}. ${Math.abs(m.browBow) > 0.12 ? 'The curve is strong.' : 'The curve is slight.'}`,
  )
  s.push(
    turned
      ? `The center line sits ${share(Math.abs(m.centerX))} of the way from the middle of the ball to its ${faces} edge, and bulges to the ${faces}. The far half of the face is ${m.farOverNear < 0.08 ? 'almost gone' : `only ${share(m.farOverNear)} as wide as the near half`}.`
      : 'The center line runs down the middle and stays almost straight. Both halves of the face are the same width.',
  )
  const [f, n, k] = m.thirds
  const spread = Math.max(f, n, k) - Math.min(f, n, k)
  const names = ['forehead', 'nose section', 'chin section']
  const biggest = names[[f, n, k].indexOf(Math.max(f, n, k))]
  const smallest = names[[f, n, k].indexOf(Math.min(f, n, k))]
  let thirds =
    spread < 0.045 ? 'On the page the three parts come out nearly equal.' : `On the page the ${biggest} is tallest (${share(Math.max(f, n, k))} of the face) and the ${smallest} is shortest (${share(Math.min(f, n, k))}).`
  const own = Math.abs(c.shape.nose) / ((Math.abs(c.shape.chin) - Math.abs(c.shape.nose)) || 1)
  if (photo && own > 1.12) thirds += ' This person’s nose section is long for the space between nose and chin.'
  if (photo && own < 0.88) thirds += ' This person’s chin section is longer than the ideal third.'
  s.push(thirds)
  s.push(
    [
      turned ? `The corner of the jaw shows on your ${other}. On your ${faces} you only see the outline of the cheek.` : 'Both corners of the jaw show, one on each side.',
      m.underJaw ? 'The chin lifts and you see the underside of the jaw: draw it as its own plane.' : m.topOfHead ? 'The chin tucks in, so the jaw is short and closer to the neck.' : '',
    ].filter(Boolean).join(' '),
  )
  const ears = Math.abs(yaw) >= 12 ? `Only the ear on your ${other} shows${Math.abs(yaw) < 35 ? ' fully' : ''}` : 'Both ears show as thin slivers'
  s.push(
    `${ears}${Math.abs(m.earAbove) < 0.1 ? ', level with the nose.' : m.earAbove > 0 ? ', and on the page the ears sit higher than the nose, because the head tips down.' : ', and on the page the ears sit lower than the nose, because the head tips back.'} ` +
      (pitch < -12 ? 'The tip of the nose drops toward the mouth.' : pitch > 12 ? 'The tip of the nose rises toward the eyes and its underside shows.' : 'Keep the nose, mouth and eye line on curves that match the brow.'),
  )
  s.push(planesNote(c, rot))
  s.push(neckNote(pose, m))
  return { summary: describePose(pose), steps: s }
}

/** The planes that take up most of the picture. */
function planesNote(c: Construction, rot: Mat3): string {
  const sizes = c.planes
    .filter((p) => !p.id.startsWith('side-'))
    .map((p) => {
      const pts = p.points.map((q) => apply(rot, q))
      let area = 0
      pts.forEach((q, i) => {
        const w = pts[(i + 1) % pts.length] as Vec3
        area += (q[0] * w[1] - w[0] * q[1]) / 2
      })
      const x = pts.reduce((a, q) => a + q[0], 0) / pts.length
      return { name: p.name.toLowerCase().replace(', ', ' '), area, x, facing: planeNormal(pts)[2] }
    })
  const big = sizes.filter((p) => p.facing > 0.2).sort((a, b) => b.area - a.area)
  const seen: string[] = []
  for (const p of big) {
    const label = p.name.endsWith('front') ? `front of the ${p.name.replace(' front', '')}` : p.name.endsWith('side') ? `side of the ${p.name.replace(' side', '')}` : p.name
    if (!seen.includes(label)) seen.push(label)
    if (seen.length === 3) break
  }
  const edge = [...new Set(sizes.filter((p) => p.facing < 0.05 && p.name.includes('cheek')).map((p) => (p.x < 0 ? 'left' : 'right')))]
  return `From here the largest planes are the ${list(seen)}. Get those three values right and the head already turns.${edge.length === 1 ? ` The side of the cheek on your ${edge[0]} is hidden.` : ''}`
}

function neckNote(pose: Pose, m: Measured): string {
  const parts: string[] = []
  if (pose.pitch <= -8) parts.push('The chin comes down over the neck, so little of its front shows.')
  else if (pose.pitch >= 8) parts.push('The front of the neck is stretched and long, and the back is squeezed short.')
  else parts.push('About a third of a head of neck shows under the chin.')
  if (Math.abs(pose.yaw) >= 15) parts.push(`The neck muscle from behind the ear on your ${m.sideSeen === 'none' ? (pose.yaw < 0 ? 'right' : 'left') : m.sideSeen} to the pit of the neck stands out when the head turns.`)
  if (Math.abs(pose.roll) >= 8) parts.push(`The head leans to your ${pose.roll < 0 ? 'left' : 'right'}: that side of the neck is short, the other side is stretched.`)
  return parts.join(' ')
}
