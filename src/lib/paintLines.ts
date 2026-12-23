import type { Vec2 } from './math/vec'

/** Every overlay line is white with a dark edge, so it reads on any photo and never relies on hue. */
export interface LineStyle {
  width: number
  dash?: number[]
  alpha?: number
}

export function tracePath(ctx: CanvasRenderingContext2D, points: readonly Vec2[]): void {
  ctx.beginPath()
  points.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
}

export function paintLine(ctx: CanvasRenderingContext2D, points: readonly Vec2[], style: LineStyle): void {
  if (points.length < 2) return
  ctx.save()
  ctx.globalAlpha *= style.alpha ?? 1
  ctx.lineCap = style.dash ? 'butt' : 'round'
  ctx.lineJoin = 'round'
  ctx.setLineDash(style.dash ?? [])
  tracePath(ctx, points)
  ctx.strokeStyle = '#101010'
  ctx.lineWidth = style.width + 2.6
  ctx.stroke()
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = style.width
  ctx.stroke()
  ctx.restore()
}

export interface LabelSpot {
  text: string
  x: number
  y: number
}

/**
 * Draws labels as white text on dark tags, moving each one just far enough to
 * clear the ones already placed. A tag that moved gets a leader line.
 */
export function paintLabels(ctx: CanvasRenderingContext2D, labels: readonly LabelSpot[], width: number, height: number, size = 14): void {
  const boxes: { x: number; y: number; w: number; h: number }[] = []
  ctx.save()
  ctx.font = `600 ${size}px 'Atkinson Hyperlegible Next Variable', system-ui, sans-serif`
  ctx.textBaseline = 'middle'
  ctx.setLineDash([])
  const placed = labels.map((l) => {
    const w = ctx.measureText(l.text).width + 14
    const h = size + 10
    const tries: Vec2[] = [[0, -h * 0.9], [w * 0.6 + 8, 0], [-w * 0.6 - 8, 0], [0, h * 0.9]]
    for (let ring = 1; ring <= 5; ring++)
      for (let a = 0; a < 12; a++) tries.push([Math.cos((a * Math.PI) / 6) * (w * 0.6 + ring * 18), Math.sin((a * Math.PI) / 6) * (h * 0.7 + ring * 18)])
    let best = { x: l.x, y: l.y }
    let bestCost = Infinity
    tries.forEach(([dx, dy], i) => {
      const x = Math.min(width - w / 2 - 3, Math.max(w / 2 + 3, l.x + dx))
      const y = Math.min(height - h / 2 - 3, Math.max(h / 2 + 3, l.y + dy))
      let overlap = 0
      for (const b of boxes) {
        const ox = Math.min(x + w / 2, b.x + b.w / 2) - Math.max(x - w / 2, b.x - b.w / 2) + 4
        const oy = Math.min(y + h / 2, b.y + b.h / 2) - Math.max(y - h / 2, b.y - b.h / 2) + 3
        if (ox > 0 && oy > 0) overlap += ox * oy
      }
      const cost = overlap * 10 + i + Math.hypot(x - l.x, y - l.y) * 0.05
      if (cost < bestCost) {
        bestCost = cost
        best = { x, y }
      }
    })
    boxes.push({ ...best, w, h })
    return { ...best, w, h, l }
  })
  for (const p of placed) {
    const d = Math.hypot(p.x - p.l.x, p.y - p.l.y)
    if (d > 10) {
      ctx.strokeStyle = '#101010'
      ctx.lineWidth = 3.4
      tracePath(ctx, [[p.l.x, p.l.y], [p.x, p.y]])
      ctx.stroke()
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 1.2
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(p.l.x, p.l.y, 3, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'
      ctx.strokeStyle = '#101010'
      ctx.lineWidth = 1.5
      ctx.fill()
      ctx.stroke()
    }
  }
  for (const p of placed) {
    ctx.fillStyle = 'rgba(16,16,16,0.9)'
    ctx.beginPath()
    ctx.roundRect(p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, 5)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.fillText(p.l.text, p.x, p.y + 1)
  }
  ctx.restore()
}
