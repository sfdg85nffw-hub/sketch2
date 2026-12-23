import type { Vec2 } from '../math/vec'
import { makeCanvas } from '../photos/image'
import { angleAt, type Field } from './field'
import type { Line, Linework } from './linework'
import type { Layer } from './plan'
import type { Treatment, Zones } from './zones'

export const INK = '#141414'
export const PAPER = '#f6f6f6'

/** One stroke as a filled shape, so its width can change along the way. */
export function ribbon(ctx: CanvasRenderingContext2D, { points: p, widths }: Line, k: number): void {
  const n = p.length
  if (n < 2) return
  const left: Vec2[] = []
  const right: Vec2[] = []
  for (let i = 0; i < n; i++) {
    const [a, b] = [p[Math.max(0, i - 1)] as Vec2, p[Math.min(n - 1, i + 1)] as Vec2]
    const m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const r = ((widths[i] as number) * k) / 2
    const [nx, ny] = [(-(b[1] - a[1]) / m) * r, ((b[0] - a[0]) / m) * r]
    const [x, y] = [(p[i] as Vec2)[0] * k, (p[i] as Vec2)[1] * k]
    left.push([x + nx, y + ny])
    right.push([x - nx, y - ny])
  }
  ctx.beginPath()
  left.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])))
  for (let i = n - 1; i >= 0; i--) ctx.lineTo((right[i] as Vec2)[0], (right[i] as Vec2)[1])
  ctx.closePath()
  ctx.fill()
  for (const i of [0, n - 1]) {
    ctx.beginPath()
    ctx.arc((p[i] as Vec2)[0] * k, (p[i] as Vec2)[1] * k, ((widths[i] as number) * k) / 2, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** A picture-sized layer of one gray, transparent where `on` is false, with soft edges. */
function area(z: Zones, on: (label: number) => boolean, gray: number, alpha: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(z.width, z.height)
  const d = ctx.createImageData(z.width, z.height)
  for (let i = 0; i < z.labels.length; i++)
    if (on(z.labels[i] as number)) {
      d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = gray
      d.data[i * 4 + 3] = alpha * 255
    }
  ctx.putImageData(d, 0, 0)
  return c
}

export const isShadow = (t: Treatment) => t === 'cross' || t === 'dense' || t === 'black'

/** Washes sit as gray, because what matters here is their value. Two washes over each other get darker, as on paper. */
export function paintWash(ctx: CanvasRenderingContext2D, layer: 'light' | 'deep', z: Zones, t: readonly Treatment[], k: number, bleed: Line[] | null): void {
  const from = Math.max(1, t.findIndex(isShadow))
  const on = layer === 'light' ? (l: number) => t[l] !== 'white' : (l: number) => l >= from
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(area(z, on, 30, layer === 'light' ? 0.17 : 0.42), 0, 0, z.width * k, z.height * k)
  if (bleed) {
    // Shrinking and enlarging spreads the ink the way a wet wash does.
    const s = 1 / 14
    const [c, small] = makeCanvas(Math.max(1, Math.round(z.width * s)), Math.max(1, Math.round(z.height * s)))
    small.fillStyle = INK
    for (const l of bleed) ribbon(small, { points: l.points, widths: l.widths.map((w) => w * 2 + 5) }, s)
    ctx.globalAlpha = 0.34
    ctx.drawImage(c, 0, 0, z.width * k, z.height * k)
    ctx.globalAlpha = 1
  }
}

export const linesOf = (lines: Linework, layers: readonly Layer[]): Line[] => layers.flatMap((l) => (l === 'light' || l === 'deep' ? [] : lines[l]))

/** One repeat of the pattern that stands for a treatment, black on clear. */
export function patternTile(t: Treatment, unit = 14): HTMLCanvasElement | null {
  if (t === 'white') return null
  const [c, ctx] = makeCanvas(unit, unit)
  ctx.strokeStyle = ctx.fillStyle = INK
  if (t === 'black') {
    ctx.fillRect(0, 0, unit, unit)
    return c
  }
  const line = (down: boolean, w: number, gap: number) => {
    ctx.lineWidth = w
    ctx.beginPath()
    for (let o = -unit; o <= unit * 2; o += gap) {
      ctx.moveTo(o - 2, down ? -2 : unit + 2)
      ctx.lineTo(o + unit + 2, down ? unit + 2 : -2)
    }
    ctx.stroke()
  }
  if (t === 'single') line(false, 1.6, unit)
  if (t === 'cross') {
    line(false, 1.6, unit)
    line(true, 1.6, unit)
  }
  if (t === 'dense') {
    line(false, 2.6, unit / 2)
    line(true, 2.6, unit / 2)
  }
  return c
}

/** The numbered plan: every zone filled with the pattern of its treatment, with a line round each. */
export function zoneSheet(z: Zones, t: readonly Treatment[], k: number): HTMLCanvasElement {
  const [sheet, out] = makeCanvas(z.width * k, z.height * k)
  t.forEach((kind, i) => {
    const tile = patternTile(kind, 16)
    if (!tile) return
    const [c, ctx] = makeCanvas(z.width * k, z.height * k)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(area(z, (l) => l === i, 0, 1), 0, 0, c.width, c.height)
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillStyle = ctx.createPattern(tile, 'repeat') ?? INK
    ctx.fillRect(0, 0, c.width, c.height)
    out.drawImage(c, 0, 0)
  })
  const [e, ectx] = makeCanvas(z.width, z.height)
  const d = ectx.createImageData(z.width, z.height)
  for (let i = 0; i < z.labels.length - z.width; i++) {
    const x = i % z.width
    if ((x < z.width - 1 && z.labels[i] !== z.labels[i + 1]) || z.labels[i] !== z.labels[i + z.width]) d.data[i * 4 + 3] = 255
  }
  ectx.putImageData(d, 0, 0)
  out.drawImage(e, 0, 0, sheet.width, sheet.height)
  return sheet
}

/** A short piece of a stroke through a point, curving with the field. Points run the way the hand pulls. */
export function arrowPath(f: Field, x: number, y: number, half: number): Vec2[] {
  const step = Math.max(1, half / 6)
  const go = (sign: number): Vec2[] => {
    const out: Vec2[] = []
    let p: Vec2 = [x, y]
    let t = angleAt(f, x, y)
    // Pull toward the right, or downward when the stroke is close to upright.
    const s0 = Math.cos(t) + Math.sin(t) * 0.35 >= 0 ? 1 : -1
    let [dx, dy] = [Math.cos(t) * s0 * sign, Math.sin(t) * s0 * sign]
    for (let d = 0; d < half; d += step) {
      t = angleAt(f, p[0], p[1])
      let [ex, ey] = [Math.cos(t), Math.sin(t)]
      if (ex * dx + ey * dy < 0) [ex, ey] = [-ex, -ey]
      if (ex * dx + ey * dy > 0.8) [dx, dy] = [dx * 0.6 + ex * 0.4, dy * 0.6 + ey * 0.4]
      p = [p[0] + dx * step, p[1] + dy * step]
      out.push(p)
    }
    return out
  }
  return [...go(-1).reverse(), [x, y], ...go(1)]
}
