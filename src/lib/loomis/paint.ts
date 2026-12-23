import type { Vec2 } from '../math/vec'
import { paintCallouts, paintLabels, paintLine, tracePath, type LabelSpot } from '../paintLines'
import type { FlatHead } from './project'

export interface HeadPaint {
  /** Pixels per ball radius, and where the ball's center goes. */
  scale: number
  x: number
  y: number
  width: number
  height: number
  /** Current step, 1 to 10. Lines from earlier steps are faint. */
  step: number
  labels: boolean
  /** How solid the plane shading is, 0 to 1. */
  shade: number
  hidden: boolean
  /** Line width multiplier for the viewing size. */
  line?: number
  labelSize?: number
  /** Break every line up, to show the fit is a guess. */
  unsure?: boolean
}

export function paintHead(ctx: CanvasRenderingContext2D, head: FlatHead, o: HeadPaint): void {
  const map = (p: Vec2): Vec2 => [o.x + p[0] * o.scale, o.y - p[1] * o.scale]
  const line = o.line ?? 1
  if (o.shade > 0 && head.planes.length) {
    ctx.save()
    ctx.globalAlpha = o.shade * (o.step === 9 ? 1 : 0.55)
    for (const p of head.planes) {
      const v = Math.round(52 + 178 * p.light)
      tracePath(ctx, p.points.map(map))
      ctx.closePath()
      ctx.fillStyle = ctx.strokeStyle = `rgb(${v},${v},${v})`
      ctx.lineWidth = 1
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
  }
  if (head.planes.length) {
    for (const p of head.planes) {
      const pts = p.points.map(map)
      paintLine(ctx, [...pts, pts[0] as Vec2], { width: (o.step === 9 ? 1.6 : 0.9) * line, alpha: o.step === 9 ? 1 : 0.35 })
    }
  }
  const labels: LabelSpot[] = []
  const passes = [true, false]
  for (const hidden of passes) {
    if (hidden && !o.hidden) continue
    for (const s of head.strokes) {
      const now = s.step === o.step
      for (const run of s.runs) {
        if (run.hidden !== hidden) continue
        const base = s.kind === 'guide' ? 1.3 : now ? 3 : 1.7
        paintLine(ctx, run.points.map(map), {
          width: base * line * (hidden ? 0.75 : 1),
          alpha: (now ? 1 : 0.5) * (hidden ? 0.5 : 1),
          ...(hidden ? { dash: [5 * line, 5 * line] } : o.unsure ? { dash: [16 * line, 6 * line] } : {}),
        })
      }
    }
  }
  if (!o.labels) return
  const seen = new Set<string>()
  const add = (text: string, at: Vec2) => {
    if (seen.has(text)) return
    seen.add(text)
    const [x, y] = map(at)
    labels.push({ text, x, y })
  }
  for (const s of head.strokes) if (s.step === o.step && s.label && s.labelPoint) add(s.label, s.labelPoint)
  if (o.step === 9) {
    for (const p of [...head.planes].reverse()) {
      add(p.name, [p.points.reduce((a, q) => a + q[0], 0) / p.points.length, p.points.reduce((a, q) => a + q[1], 0) / p.points.length])
    }
    const xs = head.strokes.flatMap((s) => (s.step < 10 ? s.runs.flatMap((r) => r.points.map((p) => map(p)[0])) : []))
    paintCallouts(ctx, labels, { left: Math.min(...xs), right: Math.max(...xs) }, o.width, o.height, o.labelSize)
    return
  }
  paintLabels(ctx, labels, o.width, o.height, o.labelSize)
}
