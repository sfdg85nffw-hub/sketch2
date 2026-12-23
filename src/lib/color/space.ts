/** Color conversions, written plain and fast because some run on every pixel. Tested against culori. */

/** sRGB, 0 to 255. */
export type Rgb = readonly [number, number, number]
/** CIE L*a*b*, D65. */
export type Lab = readonly [number, number, number]
/** Oklab lightness 0 to 1, chroma 0 to about 0.35, hue in degrees. */
export interface Oklch {
  l: number
  c: number
  h: number
}

const LINEAR = Float64Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4))
/** 0 to 255 encoded to 0 to 1 linear light. */
export const toLinear = (v: number) => (Number.isInteger(v) && v >= 0 && v < 256 ? (LINEAR[v] as number) : v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
/** 0 to 1 linear light to 0 to 255 encoded, clipped. */
export const fromLinear = (v: number) => 255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))

export const XYZ_WHITE = [0.9504559270516717, 1, 1.0890577507598784] as const

export function xyzToLab(x: number, y: number, z: number): Lab {
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  const fx = f(x / XYZ_WHITE[0])
  const fy = f(y)
  const fz = f(z / XYZ_WHITE[2])
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

export function linearToLab(r: number, g: number, b: number): Lab {
  return xyzToLab(
    0.41239079926595934 * r + 0.357584339383878 * g + 0.1804807884018343 * b,
    0.21263900587151027 * r + 0.715168678767756 * g + 0.07219231536073371 * b,
    0.01933081871559182 * r + 0.11919477979462598 * g + 0.9505321522496607 * b,
  )
}
export const rgbToLab = (c: Rgb): Lab => linearToLab(toLinear(c[0]), toLinear(c[1]), toLinear(c[2]))

export function labToRgb([L, a, b]: Lab): Rgb {
  const fy = (L + 16) / 116
  const g = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27))
  const x = g(fy + a / 500) * XYZ_WHITE[0]
  const y = L > 8 ? fy ** 3 : L / (24389 / 27)
  const z = g(fy - b / 200) * XYZ_WHITE[2]
  return [
    fromLinear(3.2409699419045226 * x - 1.537383177570094 * y - 0.4986107602930034 * z),
    fromLinear(-0.9692436362808796 * x + 1.8759675015077202 * y + 0.04155505740717559 * z),
    fromLinear(0.05563007969699366 * x - 0.20397695888897652 * y + 1.0569715142428786 * z),
  ]
}

export function linearToOklab(r: number, g: number, b: number): [number, number, number] {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}
export const rgbToOklab = (c: Rgb) => linearToOklab(toLinear(c[0]), toLinear(c[1]), toLinear(c[2]))
export function rgbToOklch(c: Rgb): Oklch {
  const [l, a, b] = rgbToOklab(c)
  return { l, c: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 }
}

/** Null when the screen can't show it. */
export function oklchToRgb({ l, c, h }: Oklch): Rgb | null {
  const a = c * Math.cos((h * Math.PI) / 180)
  const b = c * Math.sin((h * Math.PI) / 180)
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
  const lin = [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S]
  if (lin.some((v) => v < -0.002 || v > 1.002)) return null
  return lin.map(fromLinear) as unknown as Rgb
}

export const hexToRgb = (hex: string): Rgb => {
  const n = Number.parseInt(hex.replace('#', ''), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
export const rgbToHex = (c: Rgb) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`

/** Lightness on the 1 (black) to 10 (white) scale used everywhere in the app. */
export const valueOfL = (L: number) => Math.min(10, Math.max(1, Math.round(1 + (9 * L) / 100)))
export const valueOf = (c: Rgb) => valueOfL(rgbToLab(c)[0])

/** CIEDE2000 color difference. About 1 is just visible; above 10 is clearly another color. */
export function deltaE([L1, a1, b1]: Lab, [L2, a2, b2]: Lab): number {
  const rad = Math.PI / 180
  const cm = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2
  const g = 0.5 * (1 - Math.sqrt(cm ** 7 / (cm ** 7 + 25 ** 7)))
  const p1 = a1 * (1 + g)
  const p2 = a2 * (1 + g)
  const c1 = Math.hypot(p1, b1)
  const c2 = Math.hypot(p2, b2)
  const h1 = c1 === 0 ? 0 : (Math.atan2(b1, p1) / rad + 360) % 360
  const h2 = c2 === 0 ? 0 : (Math.atan2(b2, p2) / rad + 360) % 360
  let dh = c1 * c2 === 0 ? 0 : h2 - h1
  if (dh > 180) dh -= 360
  else if (dh < -180) dh += 360
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin((dh / 2) * rad)
  const Lm = (L1 + L2) / 2
  const Cm = (c1 + c2) / 2
  let hm = h1 + h2
  if (c1 * c2 !== 0) hm = Math.abs(h1 - h2) <= 180 ? hm / 2 : hm < 360 ? hm / 2 + 180 : hm / 2 - 180
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad)
  const SL = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2)
  const SC = 1 + 0.045 * Cm
  const SH = 1 + 0.015 * Cm * T
  const RT = -2 * Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad)
  const l = (L2 - L1) / SL
  const c = (c2 - c1) / SC
  const h = dH / SH
  return Math.sqrt(Math.max(0, l * l + c * c + h * h + RT * c * h))
}

/** Mean of a patch, averaged as light rather than as code values. */
export function averageRgb(data: Uint8ClampedArray, width: number, height: number, x: number, y: number, r: number, hole = 0): Rgb | null {
  let [R, G, B, n] = [0, 0, 0, 0]
  const [x0, x1] = [Math.max(0, Math.floor(x - r)), Math.min(width - 1, Math.ceil(x + r))]
  const [y0, y1] = [Math.max(0, Math.floor(y - r)), Math.min(height - 1, Math.ceil(y + r))]
  for (let j = y0; j <= y1; j++)
    for (let i = x0; i <= x1; i++) {
      const d = Math.hypot(i - x, j - y)
      if (d > r || d < hole) continue
      const k = (j * width + i) * 4
      R += LINEAR[data[k] as number] as number
      G += LINEAR[data[k + 1] as number] as number
      B += LINEAR[data[k + 2] as number] as number
      n++
    }
  return n ? [fromLinear(R / n), fromLinear(G / n), fromLinear(B / n)] : null
}
