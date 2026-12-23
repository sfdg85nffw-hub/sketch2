import type { Vec2 } from '../math/vec'
import { lengthOf, sampleCurve } from './curve'
import type { Stroke } from './strokes'

/** Pressure along a line: it lands, swells early, then trails off to a thin end. */
export const pressure = (t: number) => {
  const rise = Math.min(1, t / 0.22)
  const fall = Math.min(1, (1 - t) / 0.72)
  return 0.2 + 0.8 * Math.sin((rise * Math.PI) / 2) * Math.sin((fall * Math.PI) / 2) ** 1.1
}

export interface StrokeLook {
  /** Width of a weight-1 line at its thickest, in screen pixels. */
  size: number
  /** 0 to 1: how much of the line is drawn so far. */
  progress?: number
  /** Lines of earlier steps step back so the new one leads. */
  past?: boolean
}

/** A line with thick-to-thin weight: white with a dark edge, broken where the detector was guessing. */
export function paintStroke(ctx: CanvasRenderingContext2D, s: Stroke, toScreen: (p: Vec2) => Vec2, look: StrokeLook): void {
  const pts = sampleCurve(s.knots, s.kind, 90).map(toScreen)
  if (pts.length < 2) return
  const upto = (look.progress ?? 1) * (pts.length - 1)
  if (upto <= 0) return
  const total = lengthOf(pts)
  const step = total / (pts.length - 1)
  const full = look.size * s.weight * (look.past ? 0.62 : 1)
  const even = s.kind === 'corners'
  const width = (i: number) => Math.max(1.1, full * (even ? 0.6 + 0.25 * pressure(i / (pts.length - 1)) : pressure(i / (pts.length - 1))))
  // Dash by distance, so broken lines look the same at any zoom.
  const on = (i: number) => s.seen >= 0.5 || (i * step) % 18 < 11
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.setLineDash([])
  ctx.lineCap = s.seen >= 0.5 ? 'round' : 'butt'
  for (const [color, extra] of [['#101010', look.past ? 2.2 : 3], [look.past ? '#d2d2d2' : '#ffffff', 0]] as const) {
    ctx.strokeStyle = color
    for (let i = 1; i <= Math.ceil(upto); i++) {
      if (!on(i)) continue
      const a = pts[i - 1] as Vec2
      let b = pts[i] as Vec2
      if (i > upto) {
        const k = upto - (i - 1)
        b = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
      }
      ctx.lineWidth = width(Math.min(i, upto)) + extra
      ctx.beginPath()
      ctx.moveTo(a[0], a[1])
      ctx.lineTo(b[0], b[1])
      ctx.stroke()
    }
  }
  ctx.restore()
}

/** Where a line starts and which way it goes: a numbered dot with an arrowhead beside the line. */
export function paintStart(ctx: CanvasRenderingContext2D, s: Stroke, toScreen: (p: Vec2) => Vec2, n: number): void {
  const pts = sampleCurve(s.knots, s.kind, 60).map(toScreen)
  const a = pts[0]
  const b = pts[Math.min(5, pts.length - 1)]
  if (!a || !b) return
  const t = Math.atan2(b[1] - a[1], b[0] - a[0])
  const r = 11
  const c: Vec2 = [a[0] - Math.cos(t) * (r + 3), a[1] - Math.sin(t) * (r + 3)]
  ctx.save()
  ctx.setLineDash([])
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#101010'
  ctx.lineWidth = 2
  // The arrow rides just off the line, so it never hides the taper.
  const off: Vec2 = [-Math.sin(t) * 13, Math.cos(t) * 13]
  const from: Vec2 = [a[0] + off[0] + Math.cos(t) * 8, a[1] + off[1] + Math.sin(t) * 8]
  const to: Vec2 = [from[0] + Math.cos(t) * 22, from[1] + Math.sin(t) * 22]
  // Blocks have no direction worth following, so they only get a number.
  for (const [color, w] of s.kind === 'corners' ? [] : ([['#101010', 5], ['#ffffff', 2]] as const)) {
    ctx.strokeStyle = color
    ctx.lineWidth = w
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(...from)
    ctx.lineTo(...to)
    ctx.moveTo(to[0] - Math.cos(t - 0.6) * 8, to[1] - Math.sin(t - 0.6) * 8)
    ctx.lineTo(...to)
    ctx.lineTo(to[0] - Math.cos(t + 0.6) * 8, to[1] - Math.sin(t + 0.6) * 8)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.arc(c[0], c[1], r, 0, Math.PI * 2)
  ctx.strokeStyle = '#101010'
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.fill()
  ctx.fillStyle = '#101010'
  ctx.font = "700 13px 'Atkinson Hyperlegible Next Variable', system-ui, sans-serif"
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(n), c[0], c[1] + 1)
  ctx.restore()
}
