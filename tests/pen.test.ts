import { describe, expect, it } from 'vitest'
import { Engine, type Request } from '../src/lib/pen/engine'
import { angleAt, flowField, headField, redirect } from '../src/lib/pen/field'
import { hatch } from '../src/lib/pen/hatch'
import { inkWarning, stagesFor, timePlan } from '../src/lib/pen/plan'
import { findPerspective, findSegments, lineGap } from '../src/lib/pen/segments'
import { findSky } from '../src/lib/pen/sky'
import { splitZones, suggestTreatments, tonesOf, type Treatment } from '../src/lib/pen/zones'
import { IDEAL_HEAD } from '../src/lib/loomis/construction'
import { blur, type Pixels } from '../src/lib/color/regions'

const DEG = Math.PI / 180
function picture(width: number, height: number, gray: (x: number, y: number) => number): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([gray(x, y), gray(x, y), gray(x, y), 255], (y * width + x) * 4)
  return { data, width, height }
}
const bands = picture(240, 160, (x) => [250, 190, 130, 70, 15][Math.floor(x / 48)] as number)

/** A house corner: walls left and right run to vanishing points at (-300, 200) and (900, 200). */
const house = picture(600, 400, (x, y) => {
  const top = 200 - 130 * (x < 300 ? (x + 300) / 600 : (900 - x) / 600)
  const low = 200 + 110 * (x < 300 ? (x + 300) / 600 : (900 - x) / 600)
  if (x < 60 || x > 540 || y < top || y > low) return y > 300 ? 130 : 235
  const window = (t0: number, t1: number) => {
    const k = x < 300 ? (x + 300) / 600 : (900 - x) / 600
    return y > 200 + t0 * k && y < 200 + t1 * k && x % 60 > 20 && x % 60 < 48
  }
  if (window(-90, -40) || window(10, 60)) return 30
  return x < 300 ? 200 : 90
})

describe('zones', () => {
  it.each([3, 4, 5] as const)('splits into %i zones, lightest first', (n) => {
    const z = splitZones(tonesOf(bands), n)
    expect(z.zones.map((q) => q.number)).toEqual(Array.from({ length: n }, (_, i) => i + 1))
    for (let i = 1; i < n; i++) expect(z.zones[i]?.value).toBeLessThan(z.zones[i - 1]?.value ?? 0)
    expect(z.zones.reduce((s, q) => s + q.share, 0)).toBeCloseTo(1, 5)
  })
  it('uses the limits it is given', () => {
    const z = splitZones(tonesOf(bands), 3, [20, 90])
    expect(z.zones[0]?.share).toBeCloseTo(0.2, 1)
    expect(z.zones[2]?.share).toBeCloseTo(0.2, 1)
  })
  it('keeps the lightest zone white and never drowns the page in black', () => {
    expect(suggestTreatments(splitZones(tonesOf(bands), 5))).toEqual(['white', 'single', 'cross', 'dense', 'black'])
    const dark = splitZones(tonesOf(picture(200, 100, (x) => (x < 40 ? 240 : x < 80 ? 130 : 12))), 3)
    expect(suggestTreatments(dark).at(-1)).toBe('dense')
    const pale = splitZones(tonesOf(picture(200, 100, (x) => (x < 70 ? 250 : x < 140 ? 210 : 160))), 3)
    expect(suggestTreatments(pale)).not.toContain('black')
  })
})

describe('direction', () => {
  it('follows edges, and slants the easy way where there are none', () => {
    const upright = tonesOf(picture(200, 200, (x) => (Math.floor(x / 20) % 2 ? 60 : 200)))
    expect(lineGap(angleAt(flowField(upright.L, 200, 200), 100, 100), Math.PI / 2)).toBeLessThan(20 * DEG)
    const flat = tonesOf(picture(200, 200, () => 120))
    const a = angleAt(flowField(flat.L, 200, 200), 100, 100)
    expect(Number.isFinite(a)).toBe(true)
  })
  it('finds both walls of a house and runs strokes to their vanishing points', () => {
    const t = tonesOf(house)
    const s = findSegments(blur(t.L, 600, 400, 1), 600, 400)
    const p = findPerspective(s, 600, 400)
    expect(p.points).toHaveLength(2)
    expect(p.built).toBeGreaterThan(0.35)
    const xs = p.points.map((v) => v[0] / v[2]).sort((a, b) => a - b)
    expect(xs[0]).toBeGreaterThan(-420)
    expect(xs[0]).toBeLessThan(-200)
    expect(xs[1]).toBeGreaterThan(800)
    expect(xs[1]).toBeLessThan(1020)
    const r = new Engine(house, null, false).plan(ask())
    expect(r.kind).toBe('building')
    expect(lineGap(angleAt(r.field, 150, 90), Math.atan2(200 - 90, -300 - 150))).toBeLessThan(6 * DEG)
    expect(lineGap(angleAt(r.field, 450, 90), Math.atan2(200 - 90, 900 - 450))).toBeLessThan(6 * DEG)
  })
  it('lays strokes on the head: they lean with it, and curve from cheek to cheek', () => {
    const base = flowField(tonesOf(picture(400, 400, () => 128)).L, 400, 400)
    const at = (yaw: number, roll: number) => headField({ pose: { yaw, pitch: 0, roll }, center: [200, 170], radius: 110, shape: IDEAL_HEAD, body: null }, base)
    const brow = (f: ReturnType<typeof at>) => angleAt(f, 200, 130)
    expect(lineGap(brow(at(0, 0)), brow(at(0, 30))) / DEG).toBeCloseTo(30, -1)
    const f = at(0, 0)
    expect(lineGap(angleAt(f, 110, 215), angleAt(f, 290, 215))).toBeGreaterThan(5 * DEG)
    // Far from the head nothing changes.
    expect(lineGap(angleAt(f, 20, 20), angleAt(base, 20, 20))).toBeLessThan(1 * DEG)
  })
  it('turns only the area it is told to', () => {
    const base = flowField(tonesOf(bands).L, 240, 160)
    const f = redirect(base, (x) => x < 48, 0.3)
    expect(lineGap(angleAt(f, 20, 80), 0.3)).toBeLessThan(1e-5)
    expect(angleAt(f, 150, 80)).toBe(angleAt(base, 150, 80))
  })
})

describe('hatching', () => {
  const field = flowField(tonesOf(picture(300, 300, () => 128)).L, 300, 300)
  const on = (x: number, y: number) => Math.hypot(x - 150, y - 150) < 100
  const lines = hatch({ width: 300, height: 300, on, field, turn: 0, spacing: 8, reach: 90, seed: 3 })
  it('stays inside its area', () => {
    expect(lines.length).toBeGreaterThan(20)
    for (const l of lines) for (const p of l) expect(on(p[0], p[1])).toBe(true)
  })
  it('keeps strokes apart', () => {
    const a = lines[0] as (typeof lines)[number]
    for (const b of lines.slice(1)) for (const p of a) for (const q of b) expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeGreaterThan(8 * 0.6)
  })
  it('is the same every time', () => {
    expect(hatch({ width: 300, height: 300, on, field, turn: 0, spacing: 8, reach: 90, seed: 3 })).toEqual(lines)
  })
})

const ask = (q: Partial<Request> = {}): Request => ({ count: 4, cuts: null, treatments: null, kind: null, turns: [], nib: { thin: 0.4, thick: 2.2 }, time: 0, sky: true, ...q })

describe('the drawing', () => {
  const engine = new Engine(house, null, false)
  const full = engine.plan(ask())
  it('varies line width within the nib’s range', () => {
    const mm = 600 / 200
    const w = full.lines.shapes.flatMap((l) => l.widths)
    expect(Math.max(...w)).toBeLessThanOrEqual(2.2 * mm + 0.01)
    expect(Math.min(...w)).toBeGreaterThanOrEqual(0.4 * mm - 0.01)
    expect(Math.max(...w) / Math.min(...w)).toBeGreaterThan(1.5)
  })
  it('draws less in less time', () => {
    const ink = (t: Request['time']) => Object.values(engine.plan(ask({ time: t })).lines).flat().length
    expect(ink(1)).toBeLessThan(ink(3))
    expect(ink(3)).toBeLessThan(ink(0))
  })
  it('hatches only what the treatments ask for', () => {
    const r = engine.plan(ask({ treatments: ['white', 'white', 'white', 'white'] }))
    expect([r.lines.first, r.lines.second, r.lines.blacks].map((l) => l.length)).toEqual([0, 0, 0])
  })
  it('obeys a dragged direction', () => {
    const r = engine.plan(ask({ turns: [{ x: 0.2, y: 0.02, angle: 1.2, whole: false }] }))
    expect(lineGap(angleAt(r.field, 120, 8), 1.2)).toBeLessThan(1e-5)
  })
})

describe('the plan', () => {
  const t: Treatment[] = ['white', 'single', 'cross', 'black']
  const zones = splitZones(tonesOf(bands), 4)
  it('shows five stages for hatching, in order', () => {
    expect(stagesFor('hatch', 'paint-first', t, 'face', 0).map((s) => s.title)).toEqual(['Big shapes', 'Shadow shapes', 'First hatch', 'Second hatch', 'Blacks and accents'])
  })
  it('paints before drawing when the ink would run', () => {
    expect(stagesFor('wash', 'paint-first', t, 'face', 0)[0]?.title).toBe('Light wash')
    expect(stagesFor('wash', 'bleed', t, 'face', 0)[0]?.title).toBe('Big shapes')
    expect(inkWarning('wash', false)).toMatch(/Paint first/)
    expect(inkWarning('wash', true)).toBeNull()
    expect(inkWarning('hatch', false)).toBeNull()
  })
  it.each([1, 2, 3, 5] as const)('fills exactly %i minutes and says what to skip', (m) => {
    for (const a of ['line', 'hatch', 'wash'] as const)
      for (const k of ['face', 'building', 'other'] as const) {
        const p = timePlan(m, a, k, zones, t)
        expect(p.steps[0]?.from).toBe(0)
        expect(p.steps.at(-1)?.to).toBe(m * 60)
        for (const s of p.steps) expect(s.text.length).toBeGreaterThan(10)
        expect(p.skip).toMatch(/^Leave out/)
        expect(stagesFor(a, 'paint-first', t, k, m).length).toBeGreaterThan(1)
      }
  })
})

describe('sky', () => {
  /** A dark blue sky crossed by a wire, over a white wall whose top edge slopes, with dark windows. */
  const [w, h] = [480, 360]
  const roof = (x: number) => 130 + x * 0.15
  const view = (sky: [number, number, number]): Pixels => {
    const data = new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = y < roof(x) ? (Math.abs(y - 50 - x * 0.1) < 2 ? [20, 20, 20] : sky) : y > roof(x) + 40 && x % 80 > 30 && y % 90 > 40 ? [30, 30, 30] : [236, 232, 224]
        data.set([...c, 255], (y * w + x) * 4)
      }
    return { data, width: w, height: h }
  }
  const at = (m: Uint8Array | null, x: number, y: number) => m?.[y * w + x]

  it('is found up to the roof, wires and all, and does not leak onto a white wall', () => {
    const m = findSky(view([50, 90, 170]))
    expect([at(m, 20, 20), at(m, 240, 74), at(m, 400, 170), at(m, 240, 185), at(m, 10, 300)]).toEqual([1, 1, 1, 0, 0])
  })
  it('is not made up where the top of the picture is a brown wall', () => {
    expect(findSky(view([120, 90, 60]))).toBeNull()
  })
  it('stays bare paper unless asked otherwise', () => {
    const engine = new Engine(view([50, 90, 170]), null, false, 'architecture')
    const inSky = (r: ReturnType<Engine['plan']>) => [...r.lines.first, ...r.lines.second, ...r.lines.blacks].flatMap((l) => l.points).filter((p) => p[1] < roof(p[0]) - 12).length
    const plan = engine.plan(ask({ kind: 'building' }))
    expect(plan.sky).toBe(true)
    expect(inSky(plan)).toBe(0)
    expect(inSky(engine.plan(ask({ kind: 'building', sky: false })))).toBeGreaterThan(50)
  })
})

describe('what the photo shows', () => {
  it('trusts the subject over a figure the detector imagines in a wall', () => {
    expect(new Engine(house, null, true).plan(ask()).kind).toBe('other')
    expect(new Engine(house, null, true, 'architecture').plan(ask()).kind).toBe('building')
  })
})
