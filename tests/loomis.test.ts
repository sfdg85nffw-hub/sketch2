import { describe, expect, it } from 'vitest'
import { CANONICAL, IDEAL_HEAD, IDEAL_SIDE, MIRROR, buildConstruction, restingBody, type Construction } from '../src/lib/loomis/construction'
import { fitHead } from '../src/lib/loomis/fit'
import { describePose, headNotes, measure } from '../src/lib/loomis/notes'
import { projectHead, type FlatStroke } from '../src/lib/loomis/project'
import { apply, fitSimilarity, matrixPose, mul, poseMatrix, transpose, type Pose, type Vec2, type Vec3 } from '../src/lib/math/vec'

const c: Construction = buildConstruction()
const flat = (pose: Pose, step = 10) => {
  const r = poseMatrix(pose)
  return projectHead(c, r, step, restingBody(r, pose.yaw))
}
const all = (s: FlatStroke): Vec2[] => s.runs.flatMap((r) => r.points)
const shown = (s: FlatStroke): Vec2[] => s.runs.filter((r) => !r.hidden).flatMap((r) => r.points)
const get = (h: ReturnType<typeof flat>, id: string) => {
  const s = h.strokes.find((x) => x.id === id)
  if (!s) throw new Error(`no ${id}`)
  return s
}
const FRONT: Pose = { yaw: 0, pitch: 0, roll: 0 }
const POSES: Pose[] = [FRONT, { yaw: 40, pitch: 0, roll: 0 }, { yaw: -40, pitch: 0, roll: 0 }, { yaw: 90, pitch: 0, roll: 0 }, { yaw: -30, pitch: 30, roll: 0 }, { yaw: 25, pitch: -35, roll: 12 }, { yaw: 0, pitch: -25, roll: -20 }]

describe('rotation', () => {
  it.each(POSES)('round-trips yaw $yaw pitch $pitch roll $roll', (p) => {
    const back = matrixPose(poseMatrix(p))
    expect(back.yaw).toBeCloseTo(p.yaw, 6)
    expect(back.pitch).toBeCloseTo(p.pitch, 6)
    expect(back.roll).toBeCloseTo(p.roll, 6)
    const m = poseMatrix(p)
    mul(m, transpose(m)).forEach((v, i) => expect(v).toBeCloseTo(i % 4 === 0 ? 1 : 0, 9))
  })

  it('means what the words say, from the viewer’s side', () => {
    expect(apply(poseMatrix({ ...FRONT, yaw: 30 }), [0, 0, 1])[0]).toBeGreaterThan(0)
    expect(apply(poseMatrix({ ...FRONT, pitch: 30 }), [0, 0, 1])[1]).toBeGreaterThan(0)
    expect(apply(poseMatrix({ ...FRONT, roll: 30 }), [0, 1, 0])[0]).toBeGreaterThan(0)
  })
})

describe('Loomis proportions', () => {
  it('cuts side ovals two thirds of the ball’s height', () => {
    const ys = c.strokes.find((s) => s.id === 'side-oval-r')?.points.map((p) => p[1]) ?? []
    expect((Math.max(...ys) - Math.min(...ys)) / 2).toBeCloseTo(2 / 3, 5)
  })
  it('has three equal thirds, with the hairline and nose base at the ends of the oval', () => {
    expect(IDEAL_HEAD.hair).toBeCloseTo(2 / 3, 5)
    expect(IDEAL_HEAD.nose).toBeCloseTo(-2 / 3, 5)
    expect(IDEAL_HEAD.chin).toBeCloseTo(-4 / 3, 5)
  })
  it('puts the eyes halfway down the whole head, and the ears between brow and nose base', () => {
    expect(IDEAL_HEAD.eye).toBeCloseTo((1 + IDEAL_HEAD.chin) / 2, 1)
    const ear = c.strokes.find((s) => s.id === 'ear-r')?.points ?? []
    expect(Math.max(...ear.map((p) => p[1]))).toBeCloseTo(0, 5)
    expect(Math.min(...ear.map((p) => p[1]))).toBeCloseTo(IDEAL_HEAD.nose, 5)
    // The middle of the ear is behind the upright of the cross.
    expect(ear.reduce((a, p) => a + p[2], 0) / ear.length).toBeLessThan(0)
  })
})

describe('the construction at several angles', () => {
  it('is symmetrical from the front', () => {
    const h = flat(FRONT)
    for (const id of ['jaw', 'cheek', 'side-oval', 'ear', 'neck']) {
      const mean = (s: FlatStroke) => all(s).reduce((a, p) => [a[0] + p[0], a[1] + p[1]], [0, 0])
      const [l, r] = [mean(get(h, `${id}-l`)), mean(get(h, `${id}-r`))]
      expect(l[0]).toBeCloseTo(-(r[0] as number), 3)
      expect(l[1]).toBeCloseTo(r[1] as number, 3)
    }
    expect(Math.max(...all(get(h, 'center')).map((p) => Math.abs(p[0])))).toBeCloseTo(0, 6)
  })

  it.each([20, 45, 70])('turned %i° right: center line right, side plane seen on the left only', (yaw) => {
    const h = flat({ ...FRONT, yaw })
    const mid = all(get(h, 'center'))
    expect(Math.max(...mid.map((p) => p[0]))).toBeCloseTo(Math.sin((yaw * Math.PI) / 180), 2)
    expect(shown(get(h, 'side-oval-l')).length).toBeGreaterThan(30)
    // At 20° the far rim still sits on the outline; past that it is gone.
    if (yaw > 40) expect(shown(get(h, 'side-oval-r')).length).toBeLessThan(shown(get(h, 'side-oval-l')).length / 2)
    const xs = all(get(h, 'side-oval-l')).map((p) => p[0])
    expect((Math.max(...xs) - Math.min(...xs)) / (4 / 3)).toBeCloseTo(Math.sin((yaw * Math.PI) / 180), 1)
  })

  it.each([[-30, 'down'], [30, 'up']] as const)('pitch %i° bows the brow line %s', (pitch, _way) => {
    const pts = all(get(flat({ ...FRONT, pitch }), 'brow'))
    const middle = pts.reduce((a, p) => (Math.abs(p[0]) < Math.abs(a[0]) ? p : a))
    const bow = middle[1] - (pts[0] as Vec2)[1]
    expect(Math.sign(bow)).toBe(Math.sign(pitch))
    expect(measure({ ...FRONT, pitch }).browBow).toBeCloseTo(bow, 2)
  })

  it('shows the profile: one side plane round, features on the facing side', () => {
    const h = flat({ ...FRONT, yaw: -90 })
    const xs = all(get(h, 'side-oval-r')).map((p) => p[0])
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(4 / 3, 1)
    expect(all(get(h, 'nose-ridge')).every((p) => p[0] < -0.9)).toBe(true)
    expect(shown(get(h, 'eye-l')).length).toBe(0)
  })

  it.each(POSES)('keeps every line finite and on the head at yaw $yaw pitch $pitch', (p) => {
    for (const s of flat(p, 9).strokes) for (const q of all(s)) expect(Math.hypot(...q)).toBeLessThan(1.75)
  })
})

describe('notes agree with the geometry', () => {
  it('matches the example in the spec', () => {
    const n = headNotes({ yaw: -35, pitch: -15, roll: 0 }, c, true)
    expect(n.summary).toBe('Turned about 35° to your left and tilted down about 15°.')
    expect(n.steps[3]).toContain('bows downward')
    expect(n.steps[0]).toContain('more of the ball shows above the face')
    expect(n.steps[6]).toContain('chin tucks in')
    expect(n.steps[1]).toContain('on your right')
  })
  it('flips every statement when looking up to the right', () => {
    const n = headNotes({ yaw: 35, pitch: 20, roll: 0 }, c, true)
    expect(n.steps[3]).toContain('bows upward')
    expect(n.steps[1]).toContain('on your left')
    expect(n.steps[6]).toContain('underside of the jaw')
    expect(n.steps[7]).toContain('ears sit lower')
  })
  it('foreshortens the thirds the right way', () => {
    const down = measure({ ...FRONT, pitch: -30 }).thirds
    expect(down[0]).toBeGreaterThan(down[2])
    const up = measure({ ...FRONT, pitch: 30 }).thirds
    expect(up[0]).toBeLessThan(up[2])
  })
  it('keeps quiet about a head that faces you', () => {
    expect(describePose({ yaw: 2, pitch: -3, roll: 1 })).toBe('Facing you squarely, level and upright.')
    expect(describePose({ yaw: 88, pitch: 0, roll: 0 })).toBe('In profile, facing your right.')
  })
})

describe('fitting to landmarks', () => {
  it.each(POSES.filter((p) => Math.abs(p.yaw) < 60))('recovers yaw $yaw pitch $pitch roll $roll from a synthetic face', (p) => {
    const m = poseMatrix(p)
    const points = CANONICAL.map((q): Vec3 => {
      const v = apply(m, q)
      return [500 + v[0] * 120, 400 - v[1] * 120, v[2] * 120]
    })
    const fit = fitHead({ points, matrix: [...m], zoomed: false }, null)
    expect(fit.pose.yaw).toBeCloseTo(p.yaw, 1)
    expect(fit.pose.pitch).toBeCloseTo(p.pitch, 1)
    expect(fit.pose.roll).toBeCloseTo(p.roll, 1)
    expect(fit.radius / 120).toBeCloseTo(1, 1)
    expect(fit.center[0]).toBeGreaterThan(490)
    expect(fit.center[0]).toBeLessThan(510)
    // The landmarks land exactly where they came from.
    for (const i of [33, 263, 1, 152, 454]) {
      const v = apply(poseMatrix(fit.pose), fit.shape.points[i] as Vec3)
      expect(fit.center[0] + v[0] * fit.radius).toBeCloseTo((points[i] as Vec3)[0], 0)
      expect(fit.center[1] - v[1] * fit.radius).toBeCloseTo((points[i] as Vec3)[1], 0)
    }
  })
  it('finds an exact similarity', () => {
    const m = poseMatrix({ yaw: 33, pitch: -12, roll: 7 })
    const from = CANONICAL.slice(0, 50)
    const to = from.map((p): Vec3 => {
      const v = apply(m, p)
      return [v[0] * 3 + 5, v[1] * 3 - 2, v[2] * 3 + 1]
    })
    const f = fitSimilarity(from, to)
    expect(f.scale).toBeCloseTo(3, 6)
    f.offset.forEach((v, i) => expect(v).toBeCloseTo([5, -2, 1][i] as number, 5))
  })
  it('uses a true mirror for the left side', () => {
    expect(MIRROR[33]).toBe(263)
    expect(MIRROR[454]).toBe(234)
    expect(IDEAL_SIDE).toBeCloseTo(0.745, 3)
  })
})
