/** Everything the pen plan computes for one photo. Runs inside a worker. */
import { blur, type Pixels } from '../color/regions'
import type { HeadFit } from '../loomis/fit'
import { flowField, headField, redirect, wallField, type Field } from './field'
import { apply, poseMatrix } from '../math/vec'
import { drawLines, type Focus, type Linework, type Nib } from './linework'
import { effortFor, type Kind, type TimeBox } from './plan'
import { findPerspective, findSegments, type Perspective, type Segment } from './segments'
import { patchAt, splitZones, suggestTreatments, tonesOf, type Tones, type Treatment, type ZoneCount, type Zones } from './zones'

/** A direction the user dragged, in fractions of the picture so it survives any change of size. */
export interface Turn {
  x: number
  y: number
  angle: number
  /** The whole numbered zone, or only the connected area under the finger. */
  whole: boolean
}

export interface Request {
  count: ZoneCount
  cuts: number[] | null
  treatments: Treatment[] | null
  kind: Kind | null
  turns: Turn[]
  nib: Nib
  time: TimeBox
}

export interface Result {
  zones: Zones
  treatments: Treatment[]
  kind: Kind
  /** How sure the guess at the kind is, and what it rests on. */
  sure: boolean
  walls: number
  field: Field
  lines: Linework
}

export class Engine {
  private readonly tones: Tones
  private readonly segments: Segment[]
  private readonly perspective: Perspective
  private readonly flow: Field
  private readonly fit: HeadFit | null

  /** `fit` is in the pixels of `px`. */
  constructor(px: Pixels, fit: HeadFit | null, private readonly person: boolean) {
    this.tones = tonesOf(px)
    const { width: w, height: h, L } = this.tones
    this.segments = findSegments(blur(L, w, h, 1), w, h)
    this.perspective = findPerspective(this.segments, w, h)
    this.flow = flowField(L, w, h)
    this.fit = fit
  }

  private guess(): { kind: Kind; sure: boolean } {
    if (this.fit && this.fit.radius > Math.max(this.tones.width, this.tones.height) * 0.05) return { kind: 'face', sure: true }
    if (this.person) return { kind: 'other', sure: true }
    const b = this.perspective.built
    return b > 0.35 ? { kind: 'building', sure: b > 0.55 } : { kind: 'other', sure: b < 0.2 }
  }

  plan(q: Request): Result {
    const { width: w, height: h } = this.tones
    const zones = splitZones(this.tones, q.count, q.cuts)
    const treatments = q.treatments?.length === q.count ? q.treatments : suggestTreatments(zones)
    const guess = this.guess()
    const kind = q.kind === 'face' && !this.fit ? 'other' : (q.kind ?? guess.kind)
    let field = kind === 'face' && this.fit ? headField(this.fit, this.flow) : kind === 'building' ? wallField(this.segments, this.perspective, w, h) : this.flow
    for (const t of q.turns) {
      const [x, y] = [Math.min(w - 1, Math.floor(t.x * w)), Math.min(h - 1, Math.floor(t.y * h))]
      const label = zones.labels[y * w + x]
      const area = t.whole ? null : patchAt(zones, x, y)
      field = redirect(field, (a, b) => {
        const i = Math.min(h - 1, Math.floor(b)) * w + Math.min(w - 1, Math.floor(a))
        return area ? area[i] === 1 : zones.labels[i] === label
      }, t.angle)
    }
    const f = kind === 'face' ? this.fit : null
    const lines = drawLines({ tones: this.tones, zones, treatments, field, nib: q.nib, effort: effortFor(q.time), focus: f && headFocus(f), straight: kind === 'building' ? this.segments : null })
    return { zones, treatments, kind, sure: q.kind !== null || guess.sure, walls: this.perspective.points.length, field, lines }
  }
}

function headFocus(f: HeadFit): Focus {
  const up = apply(poseMatrix(f.pose), [0, 1, 0])
  const m = Math.hypot(up[0], up[1]) || 1
  const down: [number, number] = [-up[0] / m, up[1] / m]
  return { x: f.center[0] + down[0] * f.radius * 0.2, y: f.center[1] + down[1] * f.radius * 0.2, r: f.radius, down }
}
