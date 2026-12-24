import { blur, labPlanes, labelByValue, patches, smoothLabels, stepMeans, valueCuts, type Patch, type Pixels } from '../color/regions'
import { valueOfL } from '../color/space'

export const TREATMENTS = [
  { key: 'white', name: 'Leave white', how: 'Bare paper. Don’t outline it: let the darks beside it make its edge.' },
  { key: 'single', name: 'Single hatch', how: 'One set of thin parallel lines, nib steep, all in one direction.' },
  { key: 'cross', name: 'Cross-hatch', how: 'A second set over the first, at an angle to it, not square.' },
  { key: 'dense', name: 'Dense cross-hatch', how: 'Three sets, closer together, nib a little lower for thicker lines.' },
  { key: 'black', name: 'Solid black', how: 'Broad side of the nib laid low. Leave a few flecks of paper so it breathes.' },
] as const
export type Treatment = (typeof TREATMENTS)[number]['key']
export const treatmentOf = (k: Treatment) => TREATMENTS.find((t) => t.key === k) as (typeof TREATMENTS)[number]

export interface Zone {
  /** 1 is the lightest. */
  number: number
  value: number
  share: number
  /** Connected areas, largest first. */
  patches: Patch[]
}
export interface Zones {
  width: number
  height: number
  /** Zone number minus one, per pixel. */
  labels: Uint8Array
  /** Lightness limits, darkest first, 0 to 100. */
  cuts: number[]
  zones: Zone[]
}

export type ZoneCount = 3 | 4 | 5

export interface Tones {
  width: number
  height: number
  L: Float32Array
}
export const tonesOf = (px: Pixels): Tones => ({ width: px.width, height: px.height, L: labPlanes(px)[0] })

/** Group a photo into flat areas of value. `cuts` overrides the automatic limits. `sky` joins the lightest zone and has no say in the limits. */
export function splitZones({ width: w, height: h, L }: Tones, count: ZoneCount, cuts?: readonly number[] | null, sky?: Uint8Array | null): Zones {
  const r = Math.max(1, Math.round(Math.max(w, h) / 260))
  const soft = blur(blur(L, w, h, r), w, h, r)
  const limits = cuts?.length === count - 1 ? [...cuts].sort((a, b) => a - b) : valueCuts(sky ? soft.filter((_, i) => !sky[i]) : soft, count)
  const dark = smoothLabels(labelByValue(soft, limits), w, h, count, r + 1)
  const labels = dark.map((v) => count - 1 - v)
  const means = sky ? stepMeans(L.filter((_, i) => !sky[i]), labels.filter((_, i) => !sky[i]), count) : null
  sky?.forEach((v, i) => v && (labels[i] = 0))
  const list = patches(labels, w, h, w * h * 0.0018)
  const value = means ?? stepMeans(L, labels, count)
  const zones = Array.from({ length: count }, (_, i): Zone => {
    const own = list.filter((p) => p.label === i).sort((a, b) => b.area - a.area)
    return { number: i + 1, value: valueOfL(value[i] as number), share: own.reduce((s, p) => s + p.area, 0) / (w * h), patches: own }
  })
  return { width: w, height: h, labels, cuts: limits, zones }
}

/** A sensible treatment for each zone. Black is kept for zones that really are dark. */
export function suggestTreatments(z: Zones): Treatment[] {
  const plan: Record<number, Treatment[]> = {
    3: ['white', 'single', 'black'],
    4: ['white', 'single', 'cross', 'black'],
    5: ['white', 'single', 'cross', 'dense', 'black'],
  }
  const list = [...(plan[z.zones.length] as Treatment[])]
  const last = z.zones[z.zones.length - 1]
  if (last && last.value > 4) {
    // A pale photo: shift down one step instead of punching black holes in it.
    list[list.length - 1] = 'dense'
    if (list.length === 5) list[3] = 'cross'
    if (list.length === 5) list[2] = 'single'
  }
  // One huge black area would drown the drawing and the nib.
  if (last && last.value <= 4 && last.share > 0.45) list[list.length - 1] = 'dense'
  return list
}

/** Which connected area a point is in, by flooding from it. */
export function patchAt(z: Zones, x: number, y: number): Uint8Array {
  const { width: w, height: h, labels } = z
  const on = new Uint8Array(w * h)
  const start = Math.min(h - 1, Math.max(0, Math.floor(y))) * w + Math.min(w - 1, Math.max(0, Math.floor(x)))
  const label = labels[start]
  const stack = [start]
  on[start] = 1
  while (stack.length) {
    const i = stack.pop() as number
    const c = i % w
    for (const j of [c > 0 ? i - 1 : -1, c < w - 1 ? i + 1 : -1, i - w, i + w])
      if (j >= 0 && j < on.length && !on[j] && labels[j] === label) {
        on[j] = 1
        stack.push(j)
      }
  }
  return on
}
