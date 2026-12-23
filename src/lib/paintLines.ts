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
  /** Sits on an upright line, so put the name beside it instead of above. */
  beside?: boolean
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
    if (l.beside) tries.unshift([w * 0.5 + 16, 0], [-w * 0.5 - 16, 0])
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

/** Drag handles, each with its name on whichever side is free of the other handles and names. */
export function paintHandles(ctx: CanvasRenderingContext2D, handles: readonly { at: Vec2; name: string }[], width: number, radius = 11): void {
  type Box = readonly [number, number, number, number]
  const hits = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
  const dots: Box[] = handles.map(({ at: [x, y] }) => [x - radius - 2, y - radius - 2, x + radius + 2, y + radius + 2])
  const names: Box[] = []
  ctx.save()
  ctx.setLineDash([])
  ctx.font = "600 13px 'Atkinson Hyperlegible Next Variable', system-ui, sans-serif"
  ctx.textBaseline = 'middle'
  handles.forEach(({ at: [x, y], name }, i) => {
    if (!name) return
    const w = ctx.measureText(name).width + 12
    const gap = radius + 5
    const sides: Box[] = [
      [x + gap, y - 11, x + gap + w, y + 11],
      [x - gap - w, y - 11, x - gap, y + 11],
      [x - w / 2, y - gap - 22, x + w / 2, y - gap],
      [x - w / 2, y + gap, x + w / 2, y + gap + 22],
    ]
    const inside = sides.filter((s) => s[0] >= 2 && s[2] <= width - 2)
    const free = inside.find((s) => !names.some((n) => hits(s, n)) && !dots.some((d, j) => j !== i && hits(s, d)))
    names.push(free ?? inside[0] ?? sides[0]!)
  })
  for (const { at } of handles) {
    ctx.beginPath()
    ctx.arc(at[0], at[1], radius, 0, Math.PI * 2)
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#101010'
    ctx.lineWidth = 4
    ctx.stroke()
    ctx.fill()
    ctx.beginPath()
    ctx.arc(at[0], at[1], radius * 0.4, 0, Math.PI * 2)
    ctx.fillStyle = '#101010'
    ctx.fill()
  }
  handles
    .filter((h) => h.name)
    .forEach(({ name }, i) => {
      const [x0, y0, x1, y1] = names[i]!
      ctx.fillStyle = 'rgba(16,16,16,0.9)'
      ctx.beginPath()
      ctx.roundRect(x0, y0, x1 - x0, y1 - y0, 5)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.fillText(name, x0 + 6, (y0 + y1) / 2 + 1)
    })
  ctx.restore()
}

/** Labels in two columns beside a subject, joined to it by leader lines, so they never cover it. */
export function paintCallouts(ctx: CanvasRenderingContext2D, labels: readonly LabelSpot[], box: { left: number; right: number }, width: number, height: number, size = 14): void {
  ctx.save()
  ctx.font = `600 ${size}px 'Atkinson Hyperlegible Next Variable', system-ui, sans-serif`
  ctx.textBaseline = 'middle'
  ctx.setLineDash([])
  const row = size + 14
  const middle = (box.left + box.right) / 2
  const half = Math.ceil(labels.length / 2)
  const byX = [...labels].sort((a, b) => a.x - b.x)
  const split = [byX.slice(0, half), byX.slice(half)]
  split.forEach((column, i) => {
    const onLeft = i === 0
    column.sort((a, b) => a.y - b.y)
    // Start at the level of what is named, then push down, then pull the overflow back up.
    const ys = column.map((l) => l.y)
    for (let k = 1; k < ys.length; k++) ys[k] = Math.max(ys[k] as number, (ys[k - 1] as number) + row)
    let limit = height - row
    for (let k = ys.length - 1; k >= 0; k--) {
      ys[k] = Math.min(ys[k] as number, limit)
      limit = (ys[k] as number) - row
    }
    column.forEach((l, k) => {
      const w = ctx.measureText(l.text).width + 14
      const y = ys[k] as number
      const x = onLeft ? Math.max(4, Math.min(box.left, middle) - 14 - w) : Math.min(width - w - 4, box.right + 14)
      const from: Vec2 = [onLeft ? x + w : x, y]
      for (const [color, lineWidth] of [['#101010', 3.6], ['#ffffff', 1.3]] as const) {
        ctx.strokeStyle = color
        ctx.lineWidth = lineWidth
        tracePath(ctx, [[l.x, l.y], from])
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.arc(l.x, l.y, 3.2, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'
      ctx.strokeStyle = '#101010'
      ctx.lineWidth = 1.5
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = 'rgba(16,16,16,0.9)'
      ctx.beginPath()
      ctx.roundRect(x, y - size / 2 - 5, w, size + 10, 5)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.fillText(l.text, x + 7, y + 1)
    })
  })
  ctx.restore()
}

/**
 * Where a number can be seen. The corners of the stage hold buttons and the photo credit, so a number that falls there
 * moves to the nearest open spot of its own area. `labels` is the area map drawn at `x, y` with `k` pixels per cell.
 */
export function clearSpot(
  [px, py]: Vec2,
  stage: { width: number; height: number; x: number; y: number },
  map: { width: number; height: number; labels: Uint8Array },
  k: number,
): Vec2 {
  const covered = (x: number, y: number) => (y < 78 && (x < 146 || x > stage.width - 84)) || (y > stage.height - 46 && x < 200)
  if (px < 0 || py < 0 || px > stage.width || py > stage.height || !covered(px, py)) return [px, py]
  const label = (x: number, y: number) => {
    const [cx, cy] = [Math.floor((x - stage.x) / k), Math.floor((y - stage.y) / k)]
    return cx < 0 || cy < 0 || cx >= map.width || cy >= map.height ? -1 : map.labels[cy * map.width + cx]
  }
  const own = label(px, py)
  for (let r = 12; r <= 200; r += 12)
    for (let i = 0; i < 16; i++) {
      const [x, y] = [px + r * Math.cos((i * Math.PI) / 8), py + r * Math.sin((i * Math.PI) / 8)]
      if (x < 14 || y < 14 || x > stage.width - 14 || y > stage.height - 14 || covered(x, y)) continue
      // The area has to reach under the whole disc, or the number would seem to belong to its neighbor.
      if ([[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]].every(([a, b]) => label(x + (a as number), y + (b as number)) === own)) return [x, y]
    }
  return [px, py]
}

/** A zone or color number in a disc. The chosen one is larger and reversed. */
export function numberTag(ctx: CanvasRenderingContext2D, [x, y]: Vec2, text: string, on = false) {
  ctx.save()
  ctx.beginPath()
  ctx.arc(x, y, on ? 16 : 12.5, 0, Math.PI * 2)
  ctx.fillStyle = on ? '#101010' : '#ffffff'
  ctx.strokeStyle = on ? '#ffffff' : '#101010'
  ctx.lineWidth = on ? 3 : 2
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = on ? '#ffffff' : '#101010'
  ctx.font = `700 ${on ? 17 : 14}px 'Atkinson Hyperlegible Next Variable', system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, y + 1)
  ctx.restore()
}
