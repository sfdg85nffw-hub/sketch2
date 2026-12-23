import { describe, expect, it } from 'vitest'
import { FORM_NAMES, evenAlong, formLines, makeForm, type FormName } from '../src/lib/forms'
import { len, sub, type Vec3 } from '../src/lib/math/vec'

const names = Object.keys(FORM_NAMES) as FormName[]

describe('forms', () => {
  it.each(names)('%s has finite lines of every kind', (name) => {
    const lines = formLines(makeForm(name), 0.24)
    expect(lines.wrapping.length).toBeGreaterThan(3)
    expect(lines.running.length).toBeGreaterThan(3)
    for (const l of [...lines.wrapping, ...lines.running, ...lines.edges, ...lines.axis]) for (const p of l) expect(p.every(Number.isFinite)).toBe(true)
  })

  it.each(names)('%s: its own surface lies on its field’s zero', (name) => {
    for (const part of makeForm(name).parts)
      for (let i = 0; i < 40; i++) expect(Math.abs(part.field(part.point(i / 40, 0.15 + (i % 8) * 0.09)))).toBeLessThan(0.03)
  })

  it('spaces rings evenly on the surface, and closer when asked', () => {
    const part = makeForm('sphere').parts[0]
    if (!part) throw new Error('no part')
    const at = evenAlong(part, 0.3)
    const pts = [0, ...at, 1].map((t): Vec3 => part.point(0.13, t))
    const gaps = pts.slice(1).map((p, i) => len(sub(p, pts[i] as Vec3)))
    expect(Math.max(...gaps) / Math.min(...gaps)).toBeLessThan(1.05)
    expect(evenAlong(part, 0.15).length).toBeGreaterThan(at.length * 1.8)
  })

  it('leaves out lines that run inside a crossing form', () => {
    const form = makeForm('crossing')
    const [ball, bar] = form.parts
    const lines = formLines(form, 0.24)
    for (const l of lines.wrapping) for (const p of l) expect(Math.min(ball?.field(p) ?? 0, bar?.field(p) ?? 0)).toBeGreaterThan(-0.03)
    expect(lines.edges.length).toBeGreaterThan(50)
  })
})
