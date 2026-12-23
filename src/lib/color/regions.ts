/** Splitting a photo into labeled areas: the color map, "find a color", the value view and the pen's zones all use this. */
import { nameColor, FAMILIES, type Family, type NamedColor } from './naming'
import { fromLinear, labToRgb, linearToLab, rgbToLab, toLinear, valueOfL, type Lab, type Rgb } from './space'

export interface Pixels {
  data: Uint8ClampedArray
  width: number
  height: number
}

/** Sum over a square window, in time that doesn't depend on its size. */
function boxSum(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length)
  const out = new Float32Array(src.length)
  for (let y = 0; y < h; y++) {
    let s = 0
    const o = y * w
    for (let x = -r; x < w; x++) {
      if (x + r < w) s += src[o + x + r] as number
      if (x - r - 1 >= 0) s -= src[o + x - r - 1] as number
      if (x >= 0) tmp[o + x] = s
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0
    for (let y = -r; y < h; y++) {
      if (y + r < h) s += tmp[(y + r) * w + x] as number
      if (y - r - 1 >= 0) s -= tmp[(y - r - 1) * w + x] as number
      if (y >= 0) out[y * w + x] = s
    }
  }
  return out
}

/** Average over a square window, with edges handled honestly. */
export function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r < 1) return src
  const sum = boxSum(src, w, h, r)
  for (let y = 0; y < h; y++) {
    const ny = Math.min(h - 1, y + r) - Math.max(0, y - r) + 1
    for (let x = 0; x < w; x++) sum[y * w + x] = (sum[y * w + x] as number) / (ny * (Math.min(w - 1, x + r) - Math.max(0, x - r) + 1))
  }
  return sum
}

/** L*, a*, b* planes. */
export function labPlanes({ data, width, height }: Pixels): [Float32Array, Float32Array, Float32Array] {
  const n = width * height
  const [L, a, b] = [new Float32Array(n), new Float32Array(n), new Float32Array(n)]
  for (let i = 0; i < n; i++) {
    const v = linearToLab(toLinear(data[i * 4] as number), toLinear(data[i * 4 + 1] as number), toLinear(data[i * 4 + 2] as number))
    L[i] = v[0]
    a[i] = v[1]
    b[i] = v[2]
  }
  return [L, a, b]
}

/** Give each pixel the label most of its neighbors have, so edges run smooth and specks go. */
export function smoothLabels(labels: Uint8Array, w: number, h: number, k: number, r: number): Uint8Array {
  const out = new Uint8Array(labels)
  const best = new Float32Array(labels.length)
  for (let c = 0; c < k; c++) {
    const on = new Float32Array(labels.length)
    for (let i = 0; i < labels.length; i++) if (labels[i] === c) on[i] = 1
    const s = boxSum(boxSum(on, w, h, r), w, h, r)
    for (let i = 0; i < labels.length; i++)
      if ((s[i] as number) > (best[i] as number)) {
        best[i] = s[i] as number
        out[i] = c
      }
  }
  return out
}

export interface Patch {
  label: number
  area: number
  /** The most roomy point inside, for a number, and how far it is from the edge. */
  at: [number, number]
  room: number
}

/** Connected areas of one label. Areas smaller than `least` pixels are given to their largest neighbor, in place. */
export function patches(labels: Uint8Array, w: number, h: number, least: number): Patch[] {
  const id = new Int32Array(labels.length).fill(-1)
  const stack: number[] = []
  let list: { label: number; cells: number[] }[] = []
  const flood = (start: number, n: number) => {
    const label = labels[start] as number
    const cells: number[] = []
    stack.push(start)
    id[start] = n
    while (stack.length) {
      const i = stack.pop() as number
      cells.push(i)
      const x = i % w
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (j >= 0 && j < labels.length && id[j] === -1 && labels[j] === label) {
          id[j] = n
          stack.push(j)
        }
    }
    return { label, cells }
  }
  const all = () => {
    id.fill(-1)
    list = []
    for (let i = 0; i < labels.length; i++) if (id[i] === -1) list.push(flood(i, list.length))
  }
  all()
  if (least > 1) {
    const small = list.map((p, n) => ({ ...p, n })).filter((p) => p.cells.length < least).sort((a, b) => a.cells.length - b.cells.length)
    for (const p of small) {
      const votes = new Map<number, number>()
      for (const i of p.cells) {
        const x = i % w
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
          if (j >= 0 && j < labels.length && id[j] !== p.n) votes.set(labels[j] as number, (votes.get(labels[j] as number) ?? 0) + 1)
      }
      const to = [...votes].sort((a, b) => b[1] - a[1])[0]
      if (to) for (const i of p.cells) labels[i] = to[0]
    }
    if (small.length) all()
  }
  const dist = edgeDistance(id, w, h)
  return list.map((p) => {
    let top = p.cells[0] as number
    for (const i of p.cells) if ((dist[i] as number) > (dist[top] as number)) top = i
    return { label: p.label, area: p.cells.length, at: [top % w, Math.floor(top / w)] as [number, number], room: dist[top] as number }
  })
}

/** City-block-with-diagonals distance to the nearest pixel of another area, or the picture's edge. */
function edgeDistance(id: Int32Array, w: number, h: number): Float32Array {
  const d = new Float32Array(id.length)
  const D = Math.SQRT2
  const run = (from: number, to: number, step: number, near: readonly (readonly [number, number, number])[]) => {
    for (let i = from; i !== to; i += step) {
      const x = i % w
      const y = (i - x) / w
      let v = step > 0 ? Infinity : (d[i] as number)
      for (const [dx, dy, cost] of near) {
        const nx = x + dx
        const ny = y + dy
        const o = nx < 0 || ny < 0 || nx >= w || ny >= h ? 0 : id[ny * w + nx] === id[i] ? (d[ny * w + nx] as number) : 0
        v = Math.min(v, o + cost)
      }
      d[i] = v
    }
  }
  run(0, id.length, 1, [[-1, 0, 1], [0, -1, 1], [-1, -1, D], [1, -1, D]])
  run(id.length - 1, -1, -1, [[1, 0, 1], [0, 1, 1], [1, 1, D], [-1, 1, D]])
  return d
}

// ---------- Color map ----------

export interface Region {
  /** Shown on the map and in the list, from 1, lightest first. */
  number: number
  color: NamedColor
  /** Share of the photo, 0 to 1. */
  share: number
  spots: Patch[]
}
export interface ColorMap {
  width: number
  height: number
  /** Region index (number - 1) for each pixel. */
  labels: Uint8Array
  regions: Region[]
}

export function colorMap(px: Pixels, k: number): ColorMap {
  const { width: w, height: h } = px
  const n = w * h
  const r = Math.max(1, Math.round(Math.max(w, h) / 260))
  const [L, a, b] = labPlanes(px).map((p) => blur(blur(p, w, h, r), w, h, r)) as [Float32Array, Float32Array, Float32Array]
  // Cluster a scattering of pixels; every pixel is then assigned.
  const step = Math.max(1, Math.floor(Math.sqrt(n / 9000)))
  const pts: Lab[] = []
  for (let y = step >> 1; y < h; y += step) for (let x = step >> 1; x < w; x += step) pts.push([L[y * w + x] as number, a[y * w + x] as number, b[y * w + x] as number])
  const centers = cluster(pts, k)
  const labels = new Uint8Array(n)
  for (let i = 0; i < n; i++) labels[i] = nearest([L[i] as number, a[i] as number, b[i] as number], centers)
  const smooth = smoothLabels(labels, w, h, centers.length, Math.max(1, Math.round(r * 1.5)))
  const list = patches(smooth, w, h, n * 0.0012)

  // Name each region by the light that really comes off it, not by a point in Lab.
  const sums = centers.map(() => [0, 0, 0, 0] as [number, number, number, number])
  for (let i = 0; i < n; i++) {
    const s = sums[smooth[i] as number] as [number, number, number, number]
    s[0] += toLinear(px.data[i * 4] as number)
    s[1] += toLinear(px.data[i * 4 + 1] as number)
    s[2] += toLinear(px.data[i * 4 + 2] as number)
    s[3]++
  }
  const found = sums
    .map((s, c) => ({ c, share: s[3] / n, rgb: [s[0], s[1], s[2]].map((v) => fromLinear(v / (s[3] || 1))) as unknown as Rgb }))
    .filter((x) => x.share > 0)
    .sort((x, y) => rgbToLab(y.rgb)[0] - rgbToLab(x.rgb)[0])
  const to = new Uint8Array(centers.length)
  found.forEach((f, i) => (to[f.c] = i))
  for (let i = 0; i < n; i++) smooth[i] = to[smooth[i] as number] as number
  const regions = found.map((f, i): Region => ({
    number: i + 1,
    share: f.share,
    color: nameColor(f.rgb),
    spots: list.filter((p) => to[p.label] === i && p.label === f.c).sort((x, y) => y.area - x.area),
  }))
  // Two regions may earn the same name. Say which is which.
  for (const g of regions) {
    const twins = regions.filter((o) => o.color.name === g.color.name)
    if (twins.length > 1) {
      const at = twins.indexOf(g)
      g.color = { ...g.color, name: `${g.color.name}, ${at === 0 ? 'the lighter one' : at === twins.length - 1 ? 'the darker one' : 'the middle one'}` }
    }
  }
  return { width: w, height: h, labels: smooth, regions }
}

const gap = (p: Lab, q: Lab) => (p[0] - q[0]) ** 2 * 0.8 + (p[1] - q[1]) ** 2 * 1.3 + (p[2] - q[2]) ** 2 * 1.1
function nearest(p: Lab, centers: readonly Lab[]): number {
  let at = 0
  let least = Infinity
  for (let c = 0; c < centers.length; c++) {
    const d = gap(p, centers[c] as Lab)
    if (d < least) {
      least = d
      at = c
    }
  }
  return at
}

/** K-means that always gives the same answer for the same photo. */
function cluster(pts: readonly Lab[], k: number): Lab[] {
  const mean = pts.reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]] as Lab, [0, 0, 0] as Lab).map((v) => v / pts.length) as unknown as Lab
  let centers: Lab[] = [pts[nearestIndex(pts, mean)] as Lab]
  const d = pts.map((p) => gap(p, centers[0] as Lab))
  while (centers.length < k) {
    // The next center is a point far from the others that also has company, so an outlier can't claim one.
    const order = [...d].map((v, i) => [v, i] as const).sort((x, y) => y[0] - x[0])
    const pick = order[Math.floor(pts.length * 0.012)] ?? order[0]
    if (!pick || pick[0] < 4) break
    const c = pts[pick[1]] as Lab
    centers.push(c)
    pts.forEach((p, i) => (d[i] = Math.min(d[i] as number, gap(p, c))))
  }
  for (let t = 0; t < 14; t++) {
    const s = centers.map(() => [0, 0, 0, 0] as [number, number, number, number])
    for (const p of pts) {
      const q = s[nearest(p, centers)] as [number, number, number, number]
      q[0] += p[0]
      q[1] += p[1]
      q[2] += p[2]
      q[3]++
    }
    centers = centers.map((c, i) => {
      const q = s[i] as [number, number, number, number]
      return q[3] ? ([q[0] / q[3], q[1] / q[3], q[2] / q[3]] as Lab) : c
    })
  }
  return centers
}
const nearestIndex = (pts: readonly Lab[], c: Lab) => pts.reduce((best, p, i) => (gap(p, c) < gap(pts[best] as Lab, c) ? i : best), 0)

// ---------- Find a color ----------

const BITS = 5
let families: Uint8Array | null = null
/** Family of every color, on a 32-step grid, so a whole photo can be looked up at once. */
function familyTable(): Uint8Array {
  if (families) return families
  const n = 1 << BITS
  families = new Uint8Array(n ** 3)
  const at = (i: number) => (i * 255) / (n - 1)
  for (let r = 0; r < n; r++) for (let g = 0; g < n; g++) for (let b = 0; b < n; b++) families[(r << (2 * BITS)) | (g << BITS) | b] = FAMILIES.indexOf(nameColor([at(r), at(g), at(b)]).family)
  return families
}

export interface Found {
  width: number
  height: number
  /** 1 where the color is. */
  mask: Uint8Array
  share: number
  /** The largest places, biggest first. */
  spots: Patch[]
}

export function findColor(px: Pixels, family: Family): Found {
  const { width: w, height: h, data } = px
  const table = familyTable()
  const want = FAMILIES.indexOf(family)
  const mask = new Uint8Array(w * h)
  const top = (1 << BITS) - 1
  const q = (v: number) => Math.round((v * top) / 255)
  for (let i = 0; i < mask.length; i++) if (table[(q(data[i * 4] as number) << (2 * BITS)) | (q(data[i * 4 + 1] as number) << BITS) | q(data[i * 4 + 2] as number)] === want) mask[i] = 1
  const clean = smoothLabels(mask, w, h, 2, Math.max(1, Math.round(Math.max(w, h) / 500)))
  const spots = patches(clean, w, h, w * h * 0.0002).filter((p) => p.label === 1).sort((a, b) => b.area - a.area)
  return { width: w, height: h, mask: clean, share: spots.reduce((s, p) => s + p.area, 0) / (w * h), spots }
}

/** Share of the photo in each family, largest first: tells the user what there is to find. */
export function familyShares(px: Pixels): { family: Family; share: number }[] {
  const table = familyTable()
  const count = new Array<number>(FAMILIES.length).fill(0)
  const top = (1 << BITS) - 1
  const q = (v: number) => Math.round((v * top) / 255)
  const n = px.width * px.height
  for (let i = 0; i < n; i++) {
    const f = table[(q(px.data[i * 4] as number) << (2 * BITS)) | (q(px.data[i * 4 + 1] as number) << BITS) | q(px.data[i * 4 + 2] as number)] as number
    count[f] = (count[f] as number) + 1
  }
  return FAMILIES.map((family, i) => ({ family, share: (count[i] as number) / n }))
}

// ---------- Values ----------

export interface ValueView {
  width: number
  height: number
  /** Gray level 0 to 255 for each pixel. */
  gray: Uint8ClampedArray
  /** In steps mode: the value 1 to 10 of each step and where to write it. */
  spots: { value: number; at: [number, number]; room: number }[]
}

/** The photo by lightness alone. With steps, it is grouped into that many flat values. */
export function valueView(px: Pixels, steps: number | null): ValueView {
  const { width: w, height: h } = px
  const [L] = labPlanes(px)
  const gray = new Uint8ClampedArray(w * h)
  if (!steps) {
    for (let i = 0; i < gray.length; i++) gray[i] = grayOf(L[i] as number)
    return { width: w, height: h, gray, spots: [] }
  }
  const cuts = valueCuts(L, steps)
  const labels = labelByValue(blur(L, w, h, Math.max(1, Math.round(Math.max(w, h) / 420))), cuts)
  const smooth = smoothLabels(labels, w, h, steps, Math.max(1, Math.round(Math.max(w, h) / 420)))
  const list = patches(smooth, w, h, w * h * 0.0008)
  const mean = stepMeans(L, smooth, steps)
  for (let i = 0; i < gray.length; i++) gray[i] = grayOf(mean[smooth[i] as number] as number)
  return { width: w, height: h, gray, spots: list.filter((p) => p.area > w * h * 0.006).map((p) => ({ value: valueOfL(mean[p.label] as number), at: p.at, room: p.room })) }
}

const grayOf = (L: number) => labToRgb([L, 0, 0])[1]

export function stepMeans(L: Float32Array, labels: Uint8Array, k: number): number[] {
  const s = Array.from({ length: k }, () => [0, 0] as [number, number])
  for (let i = 0; i < L.length; i++) {
    const q = s[labels[i] as number] as [number, number]
    q[0] += L[i] as number
    q[1]++
  }
  return s.map(([a, n], i) => (n ? a / n : ((i + 0.5) / k) * 100))
}

export const labelByValue = (L: Float32Array, cuts: readonly number[]) => Uint8Array.from(L, (v) => cuts.filter((c) => v >= c).length)

/** Lightness limits that split a photo into k groups with as little spread inside each as possible (Otsu for many levels). */
export function valueCuts(L: Float32Array, k: number): number[] {
  const bins = 64
  const hist = new Float64Array(bins)
  for (let i = 0; i < L.length; i += 3) hist[Math.min(bins - 1, Math.max(0, Math.floor(((L[i] as number) / 100) * bins)))]!++
  const P = new Float64Array(bins + 1)
  const S = new Float64Array(bins + 1)
  const Q = new Float64Array(bins + 1)
  for (let i = 0; i < bins; i++) {
    // A pinch of every value, so a photo with few tones still splits sensibly.
    const n = (hist[i] as number) + L.length * 0.0004
    P[i + 1] = (P[i] as number) + n
    S[i + 1] = (S[i] as number) + n * i
    Q[i + 1] = (Q[i] as number) + n * i * i
  }
  const cost = (a: number, b: number) => {
    const n = (P[b] as number) - (P[a] as number)
    const s = (S[b] as number) - (S[a] as number)
    return (Q[b] as number) - (Q[a] as number) - (s * s) / n
  }
  // Exact answer by dynamic programming over the 64 bins.
  let row = Array.from({ length: bins + 1 }, (_, b) => (b ? cost(0, b) : 0))
  const from: number[][] = []
  for (let g = 2; g <= k; g++) {
    const next = new Array<number>(bins + 1).fill(Infinity)
    const back = new Array<number>(bins + 1).fill(0)
    for (let b = g; b <= bins; b++)
      for (let a = g - 1; a < b; a++) {
        const c = (row[a] as number) + cost(a, b)
        if (c < (next[b] as number)) {
          next[b] = c
          back[b] = a
        }
      }
    from.push(back)
    row = next
  }
  const cuts: number[] = []
  let b = bins
  for (let g = from.length - 1; g >= 0; g--) {
    b = (from[g] as number[])[b] as number
    cuts.unshift((b / bins) * 100)
  }
  return cuts
}
