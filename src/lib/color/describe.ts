import { rgbToLab, rgbToOklab, type Rgb } from './space'

export interface Against {
  /** Steps on the 1 to 10 scale, positive is lighter. */
  light: number
  warm: number
  vivid: number
  text: string
}

const amount = (v: number, some: number, much: number) => (Math.abs(v) >= much ? 'much ' : Math.abs(v) >= some ? '' : Math.abs(v) >= some * 0.45 ? 'slightly ' : null)

/** How a color sits against what surrounds it: that is what decides the brushstroke, more than its name does. */
export function compareWith(c: Rgb, around: Rgb): Against {
  const light = ((rgbToLab(c)[0] - rgbToLab(around)[0]) * 9) / 100
  const [, a, b] = rgbToOklab(c)
  const [, a2, b2] = rgbToOklab(around)
  // Warm and cool are opposite ends of one axis, from orange to blue.
  const axis = (55 * Math.PI) / 180
  const warm = (a - a2) * Math.cos(axis) + (b - b2) * Math.sin(axis)
  const vivid = Math.hypot(a, b) - Math.hypot(a2, b2)
  const parts: string[] = []
  const say = (v: number, some: number, much: number, up: string, down: string) => {
    const k = amount(v, some, much)
    if (k !== null) parts.push(`${k}${v > 0 ? up : down}`)
  }
  say(light, 0.8, 2.6, 'lighter', 'darker')
  say(warm, 0.02, 0.085, 'warmer', 'cooler')
  say(vivid, 0.02, 0.08, 'more vivid', 'more muted')
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]
  return { light, warm, vivid, text: list ? `${list.charAt(0).toUpperCase()}${list.slice(1)} than what is around it.` : 'About the same as what is around it.' }
}
