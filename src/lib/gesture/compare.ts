import { dist2, type Vec2 } from '../math/vec'
import { bendOf, resample, sampleCurve } from './curve'
import type { Stroke } from './strokes'

export interface Comparison {
  /** How far apart the lines run on average, in head heights. */
  apart: number
  text: string
}

const nearest = (p: Vec2, list: readonly Vec2[]) => Math.min(...list.map((q) => dist2(p, q)))
const mean = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / (v.length || 1)

/** Put the user's own lines beside the answer, in words. All points are image pixels. */
export function compareLines(mine: readonly (readonly Vec2[])[], answer: readonly Stroke[], headSize: number): Comparison | null {
  const lines = mine.filter((m) => m.length > 0).map((m) => resample(m, 40))
  if (!lines.length || !answer.length) return null
  const all = lines.flat()
  const guide = answer.map((s) => sampleCurve(s.knots, s.kind, 40))
  // Both ways, so a short dash on the right spot doesn't count as a match.
  const missed = mean(guide.flat().map((p) => nearest(p, all)))
  const strayed = mean(all.map((p) => nearest(p, guide.flat())))
  const apart = Math.max(missed, strayed) / headSize
  const close = apart < 0.12 ? 'Very close: the lines nearly lie on each other' : apart < 0.28 ? 'Close: about a quarter of a head apart' : apart < 0.6 ? 'Some way off: about half a head apart' : `Well off: about ${apart < 1.25 ? 'a head' : `${Math.round(apart)} heads`} apart`
  const parts: string[] = []
  // Shape and lean only mean something when one line faces one line.
  const main = guide[0]
  const longest = lines.reduce((a, b) => (dist2(a[0] as Vec2, a[a.length - 1] as Vec2) >= dist2(b[0] as Vec2, b[b.length - 1] as Vec2) ? a : b))
  if (answer.length === 1 && answer[0]?.kind === 'open' && main && longest.length > 2) {
    const ends = (l: readonly Vec2[]) => [l[0] as Vec2, l[l.length - 1] as Vec2] as const
    let [a, b] = ends(longest)
    const [c, d] = ends(main)
    let drawn: Vec2[] = longest
    if (dist2(a, d) + dist2(b, c) < dist2(a, c) + dist2(b, d)) {
      drawn = [...longest].reverse()
      ;[a, b] = [b, a]
    }
    const turn = (((Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(d[1] - c[1], d[0] - c[0])) * 180) / Math.PI + 540) % 360 - 180
    const [mb, ab] = [bendOf(drawn).bow, bendOf(main).bow]
    if (Math.abs(ab) > 0.04 && Math.sign(mb) !== Math.sign(ab) && Math.abs(mb) > 0.03) parts.push('yours bends the other way')
    else if (Math.abs(ab) > 0.04 && Math.abs(mb) < Math.abs(ab) * 0.6) parts.push('yours is stiffer, so push the curve more')
    else if (Math.abs(mb) > Math.abs(ab) * 1.7 && Math.abs(mb) > 0.06) parts.push('yours bends more, which is fine in a gesture if you meant it')
    if (Math.abs(turn) > 8) parts.push(`it leans about ${Math.round(Math.abs(turn))}° differently`)
    const size = dist2(a, b) / (dist2(c, d) || 1)
    if (size < 0.72) parts.push('it stops short')
    else if (size > 1.35) parts.push('it runs long')
  } else if (missed > strayed * 1.8 && missed / headSize > 0.25) parts.push('part of the shape is still missing from yours')
  return { apart, text: `${close}${parts.length ? `; ${parts.join(', and ')}` : ''}.` }
}
