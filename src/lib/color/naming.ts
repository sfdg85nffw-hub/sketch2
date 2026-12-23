import { rgbToLab, rgbToOklch, valueOfL, type Rgb } from './space'

export const FAMILIES = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'brown', 'gray', 'black', 'white'] as const
export type Family = (typeof FAMILIES)[number]

export interface NamedColor {
  /** Plain words: "dull reddish brown". */
  name: string
  family: Family
  /** 1 black to 10 white. */
  value: number
  rgb: Rgb
}

interface Base {
  noun: string
  family: Family
  /** Leaning toward a neighbor, as in "reddish". */
  lean?: string
}

/** Where a hue sits, before lightness has its say. Degrees are Oklch hues. */
function hueBase(h: number): Base {
  if (h < 8) return { noun: 'pinkish red', family: 'red' }
  if (h < 33) return { noun: 'red', family: 'red' }
  if (h < 45) return { noun: 'orange', family: 'orange', lean: 'reddish' }
  if (h < 68) return { noun: 'orange', family: 'orange' }
  if (h < 82) return { noun: 'orange', family: 'orange', lean: 'yellowish' }
  if (h < 92) return { noun: 'yellow', family: 'yellow', lean: 'orangish' }
  if (h < 113) return { noun: 'yellow', family: 'yellow' }
  if (h < 131) return { noun: 'green', family: 'green', lean: 'yellowish' }
  if (h < 160) return { noun: 'green', family: 'green' }
  if (h < 180) return { noun: 'green', family: 'green', lean: 'bluish' }
  if (h < 212) return { noun: 'blue-green', family: 'green' }
  if (h < 234) return { noun: 'blue', family: 'blue', lean: 'greenish' }
  if (h < 272) return { noun: 'blue', family: 'blue' }
  if (h < 289) return { noun: 'blue', family: 'blue', lean: 'purplish' }
  if (h < 318) return { noun: 'purple', family: 'purple' }
  if (h < 340) return { noun: 'purple', family: 'purple', lean: 'pinkish' }
  return { noun: 'pink', family: 'pink', lean: 'purplish' }
}

/** The word for a faint tint in something nearly gray. */
const tintOf = (h: number): string =>
  h < 20 ? 'pinkish' : h < 48 ? 'reddish' : h < 85 ? 'brownish' : h < 112 ? 'yellowish' : h < 165 ? 'greenish' : h < 225 ? 'blue-greenish' : h < 285 ? 'bluish' : h < 335 ? 'purplish' : 'pinkish'

export function nameColor(rgb: Rgb): NamedColor {
  const { l, c, h } = rgbToOklch(rgb)
  const L = rgbToLab(rgb)[0]
  const value = valueOfL(L)
  const out = (name: string, family: Family): NamedColor => ({ name, family, value, rgb })

  // Hardly any color. The eye calls small tints gray sooner in the dark and in warm, papery whites.
  const faint = l > 0.9 ? 0.013 : l < 0.35 ? 0.022 : 0.017
  const tinted = l > 0.9 ? 0.03 : 0.04
  if (L < 9 && c < 0.05) return out(c < 0.02 ? 'black' : `${tintOf(h)} black`, 'black')
  if (c < faint) {
    if (L > 96) return out('white', 'white')
    if (L > 88) return out('off-white', 'white')
    return out(L < 16 ? 'near-black gray' : L < 38 ? 'dark gray' : L < 64 ? 'medium gray' : 'light gray', L < 16 ? 'black' : 'gray')
  }
  if (L > 90 && c < 0.055 && h > 55 && h < 115) return out(c < 0.028 ? 'warm white' : 'cream', c < 0.04 ? 'white' : 'yellow')
  if (c < tinted) {
    if (L > 90) return out(`${tintOf(h)} white`, 'white')
    const warm = h > 40 && h < 95
    // Warm grays have names of their own, and people do call them brown when dark.
    if (warm && L >= 40 && L < 62) return out('grayish brown', 'brown')
    if (warm && L >= 62 && L < 90) return out(L > 80 ? 'pale beige' : 'grayish beige', 'brown')
    return out(`${L < 38 ? 'dark ' : L > 70 ? 'light ' : ''}${tintOf(h)} gray`, L < 14 ? 'black' : 'gray')
  }

  let base = hueBase(h)
  let light = L > 86 ? 'very pale' : L > 72 ? 'light' : L < 18 ? 'very dark' : L < 36 ? 'dark' : ''

  // Brown is dark or dull orange; beige and tan are its light end.
  const duskyRed = h >= 8 && h < 33 && L < 46 && c < 0.08
  if ((h >= 33 && h < 92 && ((l < 0.64 && c < 0.142) || (l < 0.72 && c < (h > 48 ? 0.125 : 0.1)))) || duskyRed) {
    base = { noun: 'brown', family: 'brown' }
    const lean = h < 48 ? 'reddish' : h > 78 ? 'yellowish' : undefined
    if (lean) base.lean = lean
    light = L < 22 ? 'very dark' : L < 38 ? 'dark' : L > 60 ? 'light' : ''
  } else if (h >= 48 && h < 100 && L >= 62 && c < 0.105) {
    base = L > 80 ? { noun: 'beige', family: 'brown' } : { noun: 'tan', family: 'brown' }
    light = L > 90 ? 'pale' : ''
  } else if (h >= 20 && h < 48 && L >= 66 && c < 0.13) {
    base = { noun: 'peach pink', family: 'pink' }
    light = L > 84 ? 'pale' : ''
  } else if ((h < 20 || h >= 340) && L >= 60) {
    base = { noun: 'pink', family: 'pink' }
    light = L > 84 ? 'pale' : L > 74 ? 'light' : ''
  } else if (h >= 20 && h < 33 && L >= 66) {
    base = { noun: 'pinkish red', family: 'pink' }
    light = 'light'
  } else if (h >= 340 && L < 60) {
    base = L < 34 ? { noun: 'red', family: 'red', lean: 'purplish' } : { noun: 'pink', family: 'pink', lean: 'purplish' }
    light = L < 34 ? 'dark' : L < 48 ? 'deep' : ''
  } else if (h >= 92 && h < 122 && L < 66 && c < 0.15) {
    base = { noun: 'olive green', family: 'green' }
    light = L < 38 ? 'dark' : ''
  } else if (h >= 78 && h < 113 && L < 74 && c >= 0.1) {
    base = { noun: 'golden yellow', family: 'yellow' }
    if (L < 60) base = { noun: 'golden brown', family: 'brown' }
    light = ''
  }

  // Vividness, judged against what each hue can reach: blue and red go much further than blue-green.
  const reach = h > 165 && h < 235 ? 0.13 : h > 113 && h <= 165 ? 0.19 : h >= 60 && h <= 113 ? 0.17 : 0.21
  const k = c / reach
  const strength =
    base.noun === 'tan' || base.noun === 'beige' || base.noun === 'olive green' || base.noun === 'peach pink' || base.noun.startsWith('golden') ? '' : base.family === 'brown' ? (c < 0.06 ? 'dull' : c > 0.115 ? 'rich' : '') : k < 0.36 ? 'grayish' : k < 0.62 ? 'dull' : k > 0.92 ? 'vivid' : ''
  if (base.family === 'orange' && L < 60 && !light) light = 'dark'
  if (base.family === 'red' && base.noun === 'red' && L > 58 && k < 0.85) light = 'light'
  let words = [light, strength]
  // "Dark vivid" is what people call deep, and "light vivid" bright.
  if (strength === 'vivid') words = [L > 70 ? 'bright' : light.includes('dark') || light === 'deep' ? 'deep' : 'vivid']
  else if (strength === 'rich' && light) words = [light]
  else if (light === 'very pale' && strength) words = ['very pale']
  else if (light === 'light' && (strength === 'dull' || strength === 'grayish')) words = ['pale', strength === 'grayish' ? 'grayish' : '']
  // One "-ish" is enough.
  if (words.includes('grayish')) delete base.lean
  return out([...words, base.lean, base.noun].filter(Boolean).join(' '), base.family)
}

/** "Dull reddish brown", for the start of a line. */
export const sentenceCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** The form every swatch label takes: name and value together. */
export const labelOf = (c: NamedColor) => `${sentenceCase(c.name)}, value ${c.value}`
