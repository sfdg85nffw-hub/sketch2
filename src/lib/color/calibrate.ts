/** Reading painted swatches off a photo: find the squares, take out the light, keep the paint. */
import type { Vec2 } from '../math/vec'
import type { Pan } from '../settings'
import { placePans, type PlacedPan } from './box'
import { PAPER } from './paints'
import type { Pixels } from './regions'
import { averageRgb, deltaE, fromLinear, hexToRgb, rgbToHex, rgbToLab, toLinear, valueOf, type Rgb } from './space'

export interface Cell {
  pan: PlacedPan
  kind: 'full' | 'diluted'
  /** Position on the sheet, 0 to 1 both ways, of the middle of the square. */
  u: number
  v: number
}
export interface Sheet {
  columns: number
  rows: number
  cells: Cell[]
}

/** The swatch sheet mirrors the box: each row of pans becomes a row of full-strength squares with the diluted ones under it. */
export function sheetFor(box: readonly (readonly Pan[])[]): Sheet {
  const columns = Math.max(1, ...box.map((r) => r.length))
  const rows = box.length * 2
  const cells = placePans(box)
    .filter((p) => p.paint !== 'empty')
    .flatMap((pan) => (['full', 'diluted'] as const).map((kind, k): Cell => ({ pan, kind, u: (pan.column - 0.5) / columns, v: ((pan.row - 1) * 2 + k + 0.5) / rows })))
  return { columns, rows, cells }
}

/** Corners in order: top left, top right, bottom right, bottom left. */
export type Quad = readonly [Vec2, Vec2, Vec2, Vec2]

/** Map the unit square onto a photographed rectangle, perspective included. */
export function warp([a, b, c, d]: Quad): (u: number, v: number) => Vec2 {
  const [dx1, dy1] = [b[0] - c[0], b[1] - c[1]]
  const [dx2, dy2] = [d[0] - c[0], d[1] - c[1]]
  const [sx, sy] = [a[0] - b[0] + c[0] - d[0], a[1] - b[1] + c[1] - d[1]]
  const det = dx1 * dy2 - dx2 * dy1 || 1e-9
  const g = (sx * dy2 - dx2 * sy) / det
  const h = (dx1 * sy - sx * dy1) / det
  return (u, v) => {
    const w = g * u + h * v + 1
    return [((b[0] - a[0] + g * b[0]) * u + (d[0] - a[0] + h * d[0]) * v + a[0]) / w, ((b[1] - a[1] + g * b[1]) * u + (d[1] - a[1] + h * d[1]) * v + a[1]) / w]
  }
}

export interface Reading {
  cell: Cell
  hex: string
  value: number
  /** Why this square can't be trusted, or null. */
  problem: string | null
}
export interface SheetReading {
  readings: Reading[]
  /** About the photo as a whole. */
  warnings: string[]
}

export function readSheet(px: Pixels, sheet: Sheet, quad: Quad, paper: Vec2): SheetReading {
  const { data, width, height } = px
  const at = warp(quad)
  const size = sheet.cells.length ? minCell(at, sheet) : 1
  const patch = (p: Vec2, r: number) => averageRgb(data, width, height, p[0], p[1], Math.max(1, r))
  const target = hexToRgb(PAPER).map(toLinear)
  const bare = patch(paper, size * 0.2)
  const warnings: string[] = []
  if (!bare) return { readings: [], warnings: ['The paper marker is outside the photo.'] }
  if (Math.min(...bare) > 251) warnings.push('The paper is burnt out to pure white, so its tint can’t be measured. A slightly darker photo works better.')
  if (rgbToLab(bare)[0] < 45) warnings.push('The photo is dark. Colors will be more reliable in daylight.')
  const gain = target.map((t, i) => t / Math.max(1e-4, toLinear(bare[i] as number)))

  // Light falls off across a page. Where bare paper shows between squares, measure that too and level it with a plane.
  const spots: { p: Vec2; k: number }[] = [{ p: paper, k: 0 }]
  for (let i = 0; i <= sheet.columns; i++)
    for (let j = 0; j <= sheet.rows; j++) {
      const p = at(i / sheet.columns, j / sheet.rows)
      const c = patch(p, size * 0.05)
      if (!c) continue
      const lin = c.map((v, n) => toLinear(v) * (gain[n] as number))
      const k = Math.log((lin[1] as number) / (target[1] as number))
      const level = lin.map((v) => fromLinear(v / Math.exp(k))) as unknown as Rgb
      if (Math.abs(k) < 0.6 && deltaE(rgbToLab(level), rgbToLab(hexToRgb(PAPER))) < 5) spots.push({ p, k })
    }
  const plane = spots.length >= 6 ? fitPlane(spots) : () => 0

  const readings = sheet.cells.map((c): Reading => {
    const p = at(c.u, c.v)
    const raw = patch(p, size * 0.24)
    if (!raw) return { cell: c, hex: '#000000', value: 1, problem: 'Outside the photo' }
    const k = Math.exp(plane(p))
    const rgb = raw.map((v, n) => fromLinear((toLinear(v) * (gain[n] as number)) / k)) as unknown as Rgb
    const bareLike = deltaE(rgbToLab(rgb), rgbToLab(hexToRgb(PAPER))) < 3.5 && c.pan.paint !== 'chinese-white'
    return { cell: c, hex: rgbToHex(rgb), value: valueOf(rgb), problem: bareLike ? 'Looks like bare paper' : null }
  })
  for (const r of readings) {
    if (r.cell.kind !== 'diluted' || r.problem) continue
    const full = readings.find((q) => q.cell.pan.number === r.cell.pan.number && q.cell.kind === 'full')
    if (full && !full.problem && rgbToLab(hexToRgb(r.hex))[0] < rgbToLab(hexToRgb(full.hex))[0] - 4) r.problem = 'Darker than the full-strength square: are they swapped?'
  }
  return { readings, warnings }
}

function minCell(at: (u: number, v: number) => Vec2, s: Sheet): number {
  let least = Infinity
  for (const c of s.cells) {
    const [a, b] = [at(c.u - 0.5 / s.columns, c.v), at(c.u + 0.5 / s.columns, c.v)]
    const [d, e] = [at(c.u, c.v - 0.5 / s.rows), at(c.u, c.v + 0.5 / s.rows)]
    least = Math.min(least, Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(d[0] - e[0], d[1] - e[1]))
  }
  return least
}

/** Least-squares k = a + bx + cy. */
function fitPlane(spots: readonly { p: Vec2; k: number }[]): (p: Vec2) => number {
  const n = spots.length
  const mx = spots.reduce((s, q) => s + q.p[0], 0) / n
  const my = spots.reduce((s, q) => s + q.p[1], 0) / n
  const mk = spots.reduce((s, q) => s + q.k, 0) / n
  let [xx, xy, yy, xk, yk] = [0, 0, 0, 0, 0]
  for (const { p, k } of spots) {
    const [x, y, d] = [p[0] - mx, p[1] - my, k - mk]
    xx += x * x
    xy += x * y
    yy += y * y
    xk += x * d
    yk += y * d
  }
  const det = xx * yy - xy * xy
  if (Math.abs(det) < 1e-6) return () => mk
  const b = (xk * yy - yk * xy) / det
  const c = (yk * xx - xk * xy) / det
  return (p) => mk + b * (p[0] - mx) + c * (p[1] - my)
}
