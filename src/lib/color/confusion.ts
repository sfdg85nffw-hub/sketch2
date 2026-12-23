import { filterDeficiencyDeuter, filterDeficiencyProt, filterDeficiencyTrit } from 'culori'
import type { VisionType } from '../settings'
import { nameColor, type Family } from './naming'
import { deltaE, fromLinear, linearToLab, oklchToRgb, rgbToLab, rgbToOklch, toLinear, type Lab, type Rgb } from './space'

export type Deficiency = Exclude<VisionType, 'unsure'>
export const DEFICIENCIES: readonly Deficiency[] = ['protan', 'deutan', 'tritan']

const filters = { protan: filterDeficiencyProt(1), deutan: filterDeficiencyDeuter(1), tritan: filterDeficiencyTrit(1) }

/** The types to check for a setting: "not sure" checks all three. */
export const typesFor = (v: VisionType): readonly Deficiency[] => (v === 'unsure' ? DEFICIENCIES : [v])

/**
 * Machado's matrices describe light, so they get linear values. culori applies them to
 * whatever numbers it is given, and it is given linear ones here.
 */
function seenLinear(c: Rgb, type: Deficiency): [number, number, number] {
  const r = filters[type]({ mode: 'rgb', r: toLinear(c[0]), g: toLinear(c[1]), b: toLinear(c[2]) }) as { r: number; g: number; b: number }
  return [r.r, r.g, r.b].map((v) => Math.min(1, Math.max(0, v))) as [number, number, number]
}
export const seenAs = (c: Rgb, type: Deficiency): Rgb => seenLinear(c, type).map(fromLinear) as unknown as Rgb
const seenLab = (c: Rgb, type: Deficiency): Lab => linearToLab(...seenLinear(c, type))

/** How different two colors look to someone with this type, on the CIEDE2000 scale. */
export const seenDifference = (a: Rgb, b: Rgb, type: Deficiency) => deltaE(seenLab(a, type), seenLab(b, type))

export interface PairRisk {
  types: Deficiency[]
  /** Smallest difference left for any checked type. */
  left: number
}

/** Would these two colors, plainly different to most people, look alike to me? */
export function pairRisk(a: Rgb, b: Rgb, vision: VisionType, close = 9): PairRisk | null {
  const plain = deltaE(rgbToLab(a), rgbToLab(b))
  const seen = typesFor(vision).map((t) => ({ t, d: seenDifference(a, b, t) }))
  // Colors that are close for everybody count too: a swatch is a swatch.
  const types = seen.filter(({ d }) => d < close && (d < plain * 0.75 || plain < close)).map(({ t }) => t)
  return types.length ? { types, left: Math.min(...seen.map(({ d }) => d)) } : null
}

export interface Mistake {
  name: string
  family: Family
  types: Deficiency[]
  rgb: Rgb
}

const TYPE_WORDS: Record<Deficiency, string> = { protan: 'protan', deutan: 'deutan', tritan: 'tritan' }
export const typeList = (t: readonly Deficiency[]) => (t.length === 3 ? 'every type' : t.map((x) => TYPE_WORDS[x]).join(' and '))

/**
 * What this color could be taken for. Tries colors of similar lightness right round the wheel and keeps
 * those that are clearly different to most people yet nearly the same after the simulation.
 */
export function mistakesFor(c: Rgb, vision: VisionType): Mistake[] {
  const me = nameColor(c)
  const lab = rgbToLab(c)
  const { l } = rgbToOklch(c)
  const mine = typesFor(vision).map((t) => ({ t, lab: seenLab(c, t) }))
  const best = new Map<Family, { score: number; m: Mistake }>()
  for (const dl of [0, -0.05, 0.05])
    for (let h = 0; h < 360; h += 12)
      for (const ch of [0, 0.045, 0.08, 0.12, 0.16, 0.2]) {
        if (ch === 0 && h > 0) continue
        const rgb = oklchToRgb({ l: l + dl, c: ch, h })
        if (!rgb) continue
        const plain = deltaE(lab, rgbToLab(rgb))
        if (plain < 15) continue
        const n = nameColor(rgb)
        if (n.family === me.family) continue
        for (const { t, lab: seen } of mine) {
          const left = deltaE(seen, seenLab(rgb, t))
          if (left > 5.5 || left > plain * 0.3) continue
          // The more different it really is, and the more alike it looks, the more it matters.
          const score = plain - left * 4
          const was = best.get(n.family)
          if (!was) best.set(n.family, { score, m: { name: n.name, family: n.family, types: [t], rgb } })
          else {
            if (!was.m.types.includes(t)) was.m.types.push(t)
            if (score > was.score) best.set(n.family, { score, m: { ...was.m, name: n.name, rgb } })
          }
        }
      }
  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, 3).map(({ m }) => ({ ...m, types: DEFICIENCIES.filter((t) => m.types.includes(t)) }))
}

/** One sentence, or null when nothing is likely to be confused. */
export function mistakeText(c: Rgb, vision: VisionType): string | null {
  const list = mistakesFor(c, vision)
  if (!list.length) return null
  const a = (n: string) => `${/^[aeiou]/.test(n) ? 'an' : 'a'} ${n}`
  const names = list.map((m) => (vision === 'unsure' ? `${a(m.name)} (${typeList(m.types)})` : a(m.name)))
  const joined = names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0]
  return `Easy to mistake for ${joined}.`
}
