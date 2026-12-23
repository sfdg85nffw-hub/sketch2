import { describe, expect, it } from 'vitest'
import { compareLines } from '../src/lib/gesture/compare'
import { bendOf, hull, lengthOf, sampleCurve, sweep } from '../src/lib/gesture/curve'
import { TAPS, figureFromTaps, moveJoint, type Figure } from '../src/lib/gesture/figure'
import { factsOf, gestureNotes } from '../src/lib/gesture/notes'
import { pressure } from '../src/lib/gesture/paint'
import { STEP_TITLES, buildGesture, longLeg, weightOf } from '../src/lib/gesture/strokes'
import { dist2, type Vec2 } from '../src/lib/math/vec'

/** A figure standing square to the viewer, 100 px from shoulders to hips. */
const standing: Vec2[] = [[200, 60], [164, 100], [236, 100], [180, 200], [220, 200], [150, 210], [250, 210], [178, 370], [222, 370]]
const at = (changes: Record<number, Vec2>) => figureFromTaps(standing.map((p, i) => changes[i] ?? p))

describe('curves', () => {
  it('pass through their knots', () => {
    const knots: Vec2[] = [[0, 0], [30, 40], [10, 90], [40, 140]]
    const c = sampleCurve(knots, 'open', 400)
    for (const k of knots) expect(Math.min(...c.map((p) => dist2(p, k)))).toBeLessThan(0.5)
  })
  it('close smoothly: four knots make a near-circle', () => {
    const c = sampleCurve([[0, -50], [50, 0], [0, 50], [-50, 0]], 'closed', 200)
    for (const p of c) expect(Math.hypot(...p)).toBeCloseTo(50, -0.5)
    expect(dist2(c[0] as Vec2, c[c.length - 1] as Vec2)).toBeLessThan(0.01)
  })
  it('tell C, S and straight apart', () => {
    expect(bendOf(sampleCurve([[0, 0], [20, 50], [0, 100]])).shape).toBe('C')
    expect(bendOf(sampleCurve([[0, 0], [15, 30], [-15, 70], [0, 100]])).shape).toBe('S')
    expect(bendOf([[0, 0], [1, 50], [0, 100]]).shape).toBe('straight')
  })
  it('sweep keeps the ends and stays near the path', () => {
    const path = sampleCurve([[0, 0], [20, 50], [30, 100], [90, 180]])
    const s = sweep(path)
    expect(dist2(s[0] as Vec2, [0, 0])).toBeLessThan(1e-6)
    expect(dist2(s[3] as Vec2, [90, 180])).toBeLessThan(1e-6)
    for (const p of sampleCurve(s)) expect(Math.min(...path.map((q) => dist2(p, q)))).toBeLessThan(8)
  })
  it('hull drops inner points', () => expect(hull([[0, 0], [10, 0], [10, 10], [0, 10], [5, 5]])).toHaveLength(4))
  it('lines go from thin to thick to thin', () => {
    expect(pressure(0.25)).toBeGreaterThan(0.95)
    expect(pressure(0)).toBeLessThan(0.3)
    expect(pressure(1)).toBeLessThan(0.3)
  })
})

describe('gesture steps', () => {
  const f = at({})
  const steps = buildGesture(f)
  it('come in the order the spec gives', () => expect(steps.map((s) => s.title)).toEqual([...STEP_TITLES]))
  it('are finite everywhere', () => {
    for (const s of steps.flatMap((x) => x.strokes)) for (const k of s.knots) expect(Number.isFinite(k[0]) && Number.isFinite(k[1])).toBe(true)
  })
  it('limbs flow instead of joining joints with straights', () => {
    const leg = steps.find((s) => s.id === 'standing')?.strokes[0]
    const c = sampleCurve(leg?.knots ?? [])
    expect(lengthOf(c) / dist2(c[0] as Vec2, c[c.length - 1] as Vec2)).toBeGreaterThan(1.002)
    expect(Math.abs(bendOf(c).bow)).toBeGreaterThan(0.01)
  })
  it('the line of action runs from the crown to the feet', () => {
    const k = steps[0]?.strokes[0]?.knots ?? []
    expect((k[0] as Vec2)[1]).toBeLessThan(60)
    expect((k[3] as Vec2)[1]).toBeGreaterThan(300)
  })
  it('strokes start at the body and run outward', () => {
    for (const s of steps.find((x) => x.id === 'arms')?.strokes ?? []) if (s.id.startsWith('arm')) expect(dist2(s.knots[0] as Vec2, [200, 100])).toBeLessThan(dist2(s.knots.at(-1) as Vec2, [200, 100]))
  })
})

describe('reading the pose', () => {
  it('evenly planted feet share the weight', () => expect(weightOf(at({}))).toBe('shared'))
  it('a foot under the head carries it', () => {
    // The foot on the viewer's right is the model's left.
    expect(weightOf(at({ 7: [120, 360], 8: [204, 372] }))).toBe('L')
    expect(weightOf(at({ 7: [196, 372], 8: [290, 355] }))).toBe('R')
  })
  it('a seated figure stands on neither', () => {
    let f: Figure = at({ 7: [175, 275], 8: [225, 275] })
    f = moveJoint(moveJoint(f, 'kneeL', [300, 205]), 'kneeR', [110, 205])
    expect(weightOf(f)).toBe('none')
  })
  it('a lunge shares the weight', () => expect(weightOf(at({ 7: [60, 340], 8: [350, 340] }))).toBe('shared'))
  it('the long leg follows the torso', () => expect(longLeg(at({ 7: [40, 260], 8: [240, 372] }))).toBe('L'))
  it('finds the pinched side', () => {
    // Shoulders fall to the viewer's right while the hips rise there.
    expect(factsOf(at({ 1: [166, 90], 2: [234, 112], 3: [180, 208], 4: [220, 194] })).pinch).toBe('right')
    expect(factsOf(at({ 1: [166, 112], 2: [234, 90], 3: [180, 194], 4: [220, 208] })).pinch).toBe('left')
    expect(factsOf(at({})).pinch).toBeNull()
  })
  it('gives one short sentence for each step', () => {
    for (const f of [at({}), at({ 7: [120, 360], 8: [204, 372] }), at({ 5: [120, 20], 6: [280, 30] }), at({ 7: [60, 340], 8: [350, 340] })]) {
      const n = gestureNotes(f, buildGesture(f))
      expect(n).toHaveLength(9)
      for (const t of n) {
        expect(t).toMatch(/^[A-Z].*\.$/)
        expect(t).not.toMatch(/undefined|NaN|null/)
        expect(t.length).toBeLessThan(170)
        expect(t.match(/[.!?](\s|$)/g)).toHaveLength(1)
      }
    }
  })
  it('has a tap for the head, shoulders, hips, hands and feet', () => expect(TAPS).toHaveLength(9))
  it('moving a wrist takes the hand along', () => {
    const f = at({})
    const g = moveJoint(f, 'wristL', [300, 150])
    expect(g.joints.handL[0] - f.joints.handL[0]).toBeCloseTo(300 - f.joints.wristL[0])
  })
})

describe('comparing my line with the answer', () => {
  const answer = [{ id: 'a', name: 'A', kind: 'open' as const, weight: 1, seen: 1, knots: [[0, 0], [30, 100], [0, 200]] as Vec2[] }]
  const right = sampleCurve(answer[0]!.knots)
  it('praises a match, in either direction', () => {
    expect(compareLines([right], answer, 50)?.text).toMatch(/^Very close/)
    expect(compareLines([[...right].reverse()], answer, 50)?.text).toBe('Very close: the lines nearly lie on each other.')
  })
  it('notices a stiff line, a reversed curve and a short one', () => {
    expect(compareLines([[[0, 0], [0, 100], [0, 200]]], answer, 50)?.text).toMatch(/stiffer/)
    expect(compareLines([sampleCurve([[0, 0], [-30, 100], [0, 200]])], answer, 50)?.text).toMatch(/other way/)
    expect(compareLines([right.slice(0, 30)], answer, 50)?.text).toMatch(/short/)
  })
  it('has nothing to say without a line', () => expect(compareLines([], answer, 50)).toBeNull())
})
