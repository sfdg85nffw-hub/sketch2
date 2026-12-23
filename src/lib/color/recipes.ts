/**
 * Watercolor recipes: every mix of one, two or three pans at several strengths over white paper,
 * mixed with the Kubelka-Munk model of spectral.js and ranked by CIEDE2000.
 */
import { Color, mix } from 'spectral.js'
import type { CalibrationRecord } from '../db'
import type { Pan, VisionType } from '../settings'
import { panTitle, placePans, whereIs, type PlacedPan } from './box'
import { pairRisk, typeList } from './confusion'
import { nameColor, type NamedColor } from './naming'
import { PAPER, STRENGTHS, paintOf } from './paints'
import { deltaE, hexToRgb, labToRgb, rgbToLab, rgbToOklab, rgbToOklch, valueOf, xyzToLab, type Lab, type Rgb } from './space'

const BANDS = 38

/** One pan, ready to mix. */
export interface Colorant {
  pan: PlacedPan
  color: Color
  /** On paper at full strength. */
  rgb: Rgb
  measured: boolean
}

export interface Part {
  pan: PlacedPan
  parts: number
}
export type Match = 'close' | 'approximate' | 'out of reach'

export interface Recipe {
  parts: Part[]
  /** Index into STRENGTHS. */
  strength: number
  result: NamedColor
  difference: number
  match: Match
  /** What is still off, when it isn't close. */
  gap: string | null
}

export interface Palette {
  pans: Colorant[]
  paper: Color
  mixes: { of: number[]; parts: number[]; strength: number }[]
  labs: Float32Array
}

/** Whole parts only, since nobody measures a brush in decimals. */
const RATIOS: readonly (readonly (readonly number[])[])[] = [
  [[1]],
  [[1, 1], [2, 1], [1, 2], [3, 1], [1, 3], [5, 1], [1, 5]],
  [[1, 1, 1], [2, 1, 1], [1, 2, 1], [1, 1, 2], [2, 2, 1], [2, 1, 2], [1, 2, 2], [3, 1, 1], [1, 3, 1], [1, 1, 3], [3, 2, 1], [3, 1, 2], [2, 3, 1], [1, 3, 2], [2, 1, 3], [1, 2, 3]],
]

/** How much each band adds to X, Y and Z. spectral.js keeps its tables private, but the conversion is linear, so unit spectra reveal them. */
let bands: number[][] | null = null
const bandWeights = () => (bands ??= Array.from({ length: BANDS }, (_, i) => new Color(Array.from({ length: BANDS }, (_, j) => (i === j ? 1 : 0))).XYZ))

/** Weight of a color in a mix, as spectral.js defines it, with parts counted as amounts of paint. */
const weight = (c: Color, parts: number) => parts * c.tintingStrength ** 2 * c.luminance

export function colorantsOf(box: readonly (readonly Pan[])[], calibration?: CalibrationRecord | null): Colorant[] {
  return placePans(box).flatMap((pan) => {
    const paint = paintOf(pan.paint)
    const own = calibration?.paints[pan.paint]
    const hex = own?.full ?? paint?.full
    // An empty pan, or a paint the app doesn't know and hasn't seen.
    if (!hex) return []
    const color = new Color(hex)
    color.tintingStrength = own?.diluted ? strengthFrom(hex, own.diluted) : (paint?.strength ?? 1)
    return [{ pan, color, rgb: hexToRgb(hex), measured: own !== undefined }]
  })
}

/** The swatch the user paints diluted is asked for at this strength. */
export const DILUTED_STEP = 3

/** The tinting strength at which the model's diluted swatch looks like the photographed one. */
export function strengthFrom(full: string, diluted: string): number {
  const target = rgbToLab(hexToRgb(diluted))
  const paper = new Color(PAPER)
  let best = 1
  let least = Infinity
  for (let s = 0.4; s <= 2.6; s *= 1.04) {
    const c = new Color(full)
    c.tintingStrength = s
    const d = deltaE(labOfMix([[c, 1]], paper, DILUTED_STEP), target)
    if (d < least) {
      least = d
      best = s
    }
  }
  return best
}

/** The same mix through spectral.js itself: used for single results and to test the fast path. */
export function labOfMix(paints: readonly (readonly [Color, number])[], paper: Color, strength: number): Lab {
  const water = STRENGTHS[strength]?.water ?? 0
  const all: [Color, number][] = paints.map(([c, n]) => [c, Math.sqrt(n)])
  const total = paints.reduce((s, [, n]) => s + n, 0)
  if (water > 0) all.push([paper, water * Math.sqrt(total)])
  const [x, y, z] = mix(...all).XYZ as [number, number, number]
  return xyzToLab(x, y, z)
}

export function buildPalette(pans: Colorant[]): Palette {
  const paper = new Color(PAPER)
  const w = bandWeights()
  const mixes: Palette['mixes'] = []
  const labs: number[] = []
  const ks = new Float64Array(BANDS)
  const add = (of: number[]) => {
    for (const parts of RATIOS[of.length - 1] ?? []) {
      const total = parts.reduce((a, b) => a + b, 0)
      let own = 0
      ks.fill(0)
      of.forEach((n, i) => {
        const c = (pans[n] as Colorant).color
        const k = weight(c, parts[i] as number)
        own += k
        for (let b = 0; b < BANDS; b++) ks[b] = (ks[b] as number) + k * (c.KS[b] as number)
      })
      STRENGTHS.forEach(({ water }, strength) => {
        const p = water * water * total * paper.luminance
        let [x, y, z] = [0, 0, 0]
        for (let b = 0; b < BANDS; b++) {
          const s = ((ks[b] as number) + p * (paper.KS[b] as number)) / (own + p)
          const r = 1 + s - Math.sqrt(s * s + 2 * s)
          const q = w[b] as number[]
          x += r * (q[0] as number)
          y += r * (q[1] as number)
          z += r * (q[2] as number)
        }
        mixes.push({ of, parts: [...parts], strength })
        labs.push(...xyzToLab(x, y, z))
      })
    }
  }
  const n = pans.length
  for (let i = 0; i < n; i++) {
    add([i])
    for (let j = i + 1; j < n; j++) {
      add([i, j])
      for (let k = j + 1; k < n; k++) add([i, j, k])
    }
  }
  return { pans, paper, mixes, labs: Float32Array.from(labs) }
}

/**
 * CIEDE2000 forgives a lot of missing vividness in very vivid colors, so neon would pass as "approximate".
 * A large shortfall in chroma is judged on its own.
 */
export function matchOf(d: number, want: Rgb, got: Rgb): Match {
  const short = rgbToOklch(want).c - rgbToOklch(got).c
  if (d >= 11 || short > 0.08) return 'out of reach'
  return d < 4.5 && short < 0.035 ? 'close' : 'approximate'
}

/** Is this simply the paper, left alone? */
export const isPaper = (target: Rgb) => deltaE(rgbToLab(target), rgbToLab(hexToRgb(PAPER))) < 5

/** Up to three recipes that use different pans, best first. */
export function findRecipes(target: Rgb, palette: Palette): Recipe[] {
  const want = rgbToLab(target)
  const { mixes, labs, pans } = palette
  const scored: { i: number; d: number; score: number }[] = []
  for (let i = 0; i < mixes.length; i++) {
    const m = mixes[i] as Palette['mixes'][number]
    const lab: Lab = [labs[i * 3] as number, labs[i * 3 + 1] as number, labs[i * 3 + 2] as number]
    // A cheap bound first: lightness alone already rules most mixes out.
    if (Math.abs(lab[0] - want[0]) > 45) continue
    const d = deltaE(want, lab)
    const white = m.of.some((n) => pans[n]?.pan.paint === 'chinese-white')
    const fuss = m.parts.reduce((a, b) => a + b, 0) - m.parts.length
    // Fewer pans win unless another one really helps, and water lightens before white does.
    scored.push({ i, d, score: d + (m.of.length - 1) * 1.6 + (white ? 3.5 : 0) + fuss * 0.12 + (m.strength === 0 ? 0.6 : 0) })
  }
  scored.sort((a, b) => a.score - b.score)
  const out: { i: number; d: number; score: number }[] = []
  for (const s of scored) {
    const of = (mixes[s.i] as Palette['mixes'][number]).of
    const best = out[0]
    if (best && s.score > best.score + 9) break
    // Another recipe earns its place by using other paint, not by adding a drop to one already listed.
    const same = out.some((o) => {
      const other = (mixes[o.i] as Palette['mixes'][number]).of
      const shared = of.filter((n) => other.includes(n)).length
      return shared === Math.min(of.length, other.length) || (of.length === 3 && other.length === 3 && shared === 2 && out.length < 2 && s.score > (best?.score ?? 0) + 3)
    })
    if (!same) out.push(s)
    if (out.length === 3) break
  }
  return out.map(({ i, d }) => {
    const m = mixes[i] as Palette['mixes'][number]
    const lab: Lab = [labs[i * 3] as number, labs[i * 3 + 1] as number, labs[i * 3 + 2] as number]
    const result = nameColor(labToRgb(lab))
    const match = matchOf(d, target, result.rgb)
    const parts = m.of.map((n, k) => ({ pan: (pans[n] as Colorant).pan, parts: m.parts[k] as number })).sort((a, b) => b.parts - a.parts)
    return { parts, strength: m.strength, result, difference: d, match, gap: match === 'close' ? null : gapText(target, result.rgb) }
  })
}

/** What the mix still misses, in the words used everywhere else. */
function gapText(want: Rgb, got: Rgb): string {
  const [L, a, b] = rgbToOklab(want)
  const [l, p, q] = rgbToOklab(got)
  const axis = (55 * Math.PI) / 180
  const warm = (p - a) * Math.cos(axis) + (q - b) * Math.sin(axis)
  const vivid = Math.hypot(p, q) - Math.hypot(a, b)
  const list: [number, string][] = [
    [Math.abs(l - L) / 0.05, l > L ? 'lighter' : 'darker'],
    [Math.abs(warm) / 0.03, warm > 0 ? 'warmer' : 'cooler'],
    [Math.abs(vivid) / 0.03, vivid > 0 ? 'more vivid' : 'more muted'],
  ]
  const said = list.filter(([k]) => k > 1).sort((x, y) => y[0] - x[0]).slice(0, 2).map(([, t]) => t)
  return said.length ? `The mix comes out ${said.join(' and ')} than the photo.` : 'The hue is a little off.'
}

/** "Pan 9 Yellow Ochre (row 2, 3rd from left): 2 parts. … Milk-strength." */
export function recipeText(r: Pick<Recipe, 'parts' | 'strength'>): string {
  const one = r.parts.length === 1
  return `${r.parts.map(({ pan, parts }) => `${panTitle(pan)} (${whereIs(pan)})${one ? '' : `: ${parts} ${parts === 1 ? 'part' : 'parts'}`}.`).join(' ')} ${STRENGTHS[r.strength]?.name}.`
}

export interface Fix {
  when: string
  add: string
}

/** What to add when the mix goes wrong, found by trying each pan in the model. */
export function fixesFor(r: Recipe, palette: Palette): Fix[] {
  const base = r.parts.map(({ pan, parts }) => [palette.pans.find((c) => c.pan.number === pan.number) as Colorant, parts] as const)
  const total = r.parts.reduce((s, p) => s + p.parts, 0)
  const look = (extra: Colorant | null, amount: number) => {
    const list = base.map(([c, n]) => [c.color, n] as const)
    return rgbToOklab(labToRgb(labOfMix(extra ? [...list, [extra.color, amount]] : list, palette.paper, r.strength)))
  }
  const [l0, a0, b0] = look(null, 0)
  const c0 = Math.hypot(a0, b0)
  const axis = (55 * Math.PI) / 180
  const tries = palette.pans
    .filter((c) => c.pan.paint !== 'chinese-white')
    .map((c) => {
      const [l, a, b] = look(c, total * 0.25)
      const warm = (a - a0) * Math.cos(axis) + (b - b0) * Math.sin(axis)
      return { c, light: l - l0, warm, vivid: Math.hypot(a, b) - c0, move: Math.hypot(a - a0, b - b0) }
    })
  const pick = (score: (t: (typeof tries)[number]) => number, least: number) => {
    const best = [...tries].sort((x, y) => score(y) - score(x))[0]
    return best && score(best) > least ? best.c.pan : null
  }
  const touch = (p: PlacedPan) => `a touch of pan ${p.number} ${p.name} (${whereIs(p)})`
  // Steer by hue and leave the value alone as far as possible.
  const cool = pick((t) => -t.warm - Math.max(0, -t.light) * 0.35, 0.004)
  const warm = pick((t) => t.warm - Math.max(0, -t.light) * 0.35, 0.004)
  const dull = pick((t) => -t.vivid - Math.abs(t.light) * 0.35, 0.003)
  const darker = pick((t) => -t.light - t.move * 0.9, 0.01)
  const out: Fix[] = []
  if (cool) out.push({ when: 'Too warm', add: `add ${touch(cool)}` })
  if (warm) out.push({ when: 'Too cool', add: `add ${touch(warm)}` })
  out.push({ when: 'Too dark', add: r.strength >= STRENGTHS.length - 1 ? 'lift some off with a clean damp brush' : 'add water, not white' })
  out.push({ when: 'Too light', add: r.strength > 0 ? `use less water${darker ? `, or add ${touch(darker)}` : ''}` : darker ? `add ${touch(darker)}` : 'let it dry and glaze a second layer' })
  if (dull) out.push({ when: 'Too bright', add: `mute it with ${touch(dull)}` })
  return out
}

export interface Alike {
  text: string
  apart: string
}

/** Pans and mixes in a recipe that could look the same to this user, and how to tell them apart. */
export function alikeIn(r: Recipe, palette: Palette, vision: VisionType): Alike[] {
  const used = r.parts.map(({ pan }) => palette.pans.find((c) => c.pan.number === pan.number) as Colorant)
  const out: Alike[] = []
  const swatch = (c: Colorant) => valueOf(c.rgb)
  const tell = (a: Colorant, b: Colorant) => {
    const [va, vb] = [swatch(a), swatch(b)]
    const test = va === vb ? `both swatches are value ${va}, so go by place and label` : `on a test swatch pan ${a.pan.number} is value ${va} and pan ${b.pan.number} is value ${vb}`
    return `Pan ${a.pan.number} is ${whereIs(a.pan)}; pan ${b.pan.number} is ${whereIs(b.pan)}; ${test}.`
  }
  const who = (types: readonly string[]) => (vision === 'unsure' ? ` (${typeList(types as never)})` : '')
  for (let i = 0; i < used.length; i++)
    for (let j = i + 1; j < used.length; j++) {
      const [a, b] = [used[i] as Colorant, used[j] as Colorant]
      const risk = pairRisk(a.rgb, b.rgb, vision, 12)
      if (risk) out.push({ text: `Pans ${a.pan.number} ${a.pan.name} and ${b.pan.number} ${b.pan.name} may look alike to you${who(risk.types)}.`, apart: tell(a, b) })
    }
  // The wrong pan picked up by mistake: name the likeliest one for each pan used.
  for (const a of used) {
    const near = palette.pans
      .filter((b) => !used.includes(b))
      .map((b) => ({ b, risk: pairRisk(a.rgb, b.rgb, vision, 10) }))
      .filter((x) => x.risk)
      .sort((x, y) => (x.risk?.left ?? 0) - (y.risk?.left ?? 0))[0]
    if (near?.risk) out.push({ text: `Don’t mix up pan ${a.pan.number} ${a.pan.name} with pan ${near.b.pan.number} ${near.b.pan.name}${who(near.risk.types)}.`, apart: tell(a, near.b) })
  }
  // The puddle itself, against the paints that went into it.
  if (used.length > 1) {
    // Only when they really differ: a mix that is close to one of its paints for everybody needs no warning.
    const twin = used.find((c) => deltaE(rgbToLab(c.rgb), rgbToLab(r.result.rgb)) > 11 && pairRisk(c.rgb, r.result.rgb, vision, 7))
    if (twin) out.push({ text: `The finished mix may look the same to you as plain ${twin.pan.name}.`, apart: `Paint both on scrap paper: the mix is value ${r.result.value}, the pan at full strength value ${swatch(twin)}. Count the parts instead of trusting the puddle.` })
  }
  return out
}
