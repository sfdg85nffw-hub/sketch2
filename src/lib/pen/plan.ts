import type { Linework } from './linework'
import type { Treatment, Zones } from './zones'
import { treatmentOf } from './zones'

export type Approach = 'line' | 'hatch' | 'wash'
export type Order = 'paint-first' | 'ink-first' | 'bleed'
export type Kind = 'face' | 'building' | 'other'
export type TimeBox = 0 | 1 | 2 | 3 | 5

export const APPROACHES: readonly { key: Approach; name: string; about: string }[] = [
  { key: 'line', name: 'Line only', about: 'Contours and a few accents. Line weight does all the work: thick on the shadow side, thin in the light.' },
  { key: 'hatch', name: 'Line and hatching', about: 'Contours first, then value built up with strokes that follow the form.' },
  { key: 'wash', name: 'Line and wash', about: 'A light drawing with flat watercolor doing the values. Hatch almost nothing.' },
]

export type Layer = keyof Linework | 'light' | 'deep'
export interface Stage {
  title: string
  layers: Layer[]
  text: string
}

const list = (n: readonly number[]) => (n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : String(n[0] ?? ''))
const zonesWith = (t: readonly Treatment[], ...keys: Treatment[]) => t.map((k, i) => (keys.includes(k) ? i + 1 : 0)).filter(Boolean)
const named = (n: readonly number[]) => `${n.length === 1 ? 'zone' : 'zones'} ${list(n)}`

const SHAPES: Record<Kind, string> = {
  face: 'Outline of the head, hairline, jaw and shoulders. Press on the shadow side and lift in the light.',
  building: 'Roofline, corners and ground line first, then the largest openings. Uprights stay upright.',
  other: 'The largest outlines only, in as few strokes as you can. Press where a form turns away from the light.',
}
const ACCENTS: Record<Kind, string> = {
  face: 'Upper lids, nostrils, the line between the lips, and the darkest hair. Stop there.',
  building: 'Doorways, window tops, the shadow under the eaves, and a few dark figures.',
  other: 'The sharpest, darkest few places, where forms touch or overlap.',
}

export function stagesFor(a: Approach, order: Order, t: readonly Treatment[], kind: Kind, time: TimeBox): Stage[] {
  const hatched = zonesWith(t, 'single', 'cross', 'dense')
  const crossed = zonesWith(t, 'cross', 'dense')
  const black = zonesWith(t, 'black')
  const shapes: Stage = { title: 'Big shapes', layers: ['shapes'], text: SHAPES[kind] }
  const shadow: Stage = { title: 'Shadow shapes', layers: ['shadows'], text: 'Find the edge where light turns to shadow, and draw it as one thin line. Join shadows that touch.' }
  let out: Stage[]
  if (a === 'line') {
    out = [shapes, shadow, { title: 'Accents', layers: ['accents'], text: ACCENTS[kind] }]
  } else if (a === 'hatch') {
    out = [
      shapes,
      shadow,
      { title: 'First hatch', layers: ['first'], text: hatched.length ? `One set of strokes over ${named(hatched)}, following the arrows. Keep the pen steep and the spacing even.` : 'No zone is set to hatching, so there is nothing to add here.' },
      { title: 'Second hatch', layers: ['second'], text: crossed.length ? `Cross ${named(crossed)} at an angle of about 60°. Dense zones get a third set.` : 'No zone is set to cross-hatching, so there is nothing to add here.' },
      { title: 'Blacks and accents', layers: ['blacks', 'accents'], text: `${black.length ? `Lay the nib low and fill ${named(black)}, leaving flecks of paper. ` : ''}${ACCENTS[kind]}` },
    ]
  } else {
    const wash: Stage[] = [
      { title: 'Light wash', layers: ['light'], text: 'Tea-strength, over everything except the white zone. Let it dry.' },
      { title: 'Shadow wash', layers: ['deep'], text: 'Milk-strength, over the shadow shapes only. One layer, then leave it alone.' },
    ]
    const accents: Stage = { title: 'Accents', layers: ['accents'], text: ACCENTS[kind] }
    out = order === 'paint-first' ? [...wash, { ...shapes, text: `On dry paint: ${SHAPES[kind].charAt(0).toLowerCase()}${SHAPES[kind].slice(1)}` }, accents] : [shapes, ...wash, accents]
  }
  if (time === 1) out = out.filter((s) => !['Shadow shapes', 'First hatch', 'Second hatch', 'Light wash'].includes(s.title))
  if (time === 2) out = out.filter((s) => !['Second hatch'].includes(s.title) && !(a === 'wash' && s.title === 'Accents'))
  if (time === 3) out = out.filter((s) => s.title !== 'Second hatch')
  return out
}

/** How much of the line work fits in the time. */
export const effortFor = (t: TimeBox) => ({ 0: 1, 1: 0.32, 2: 0.5, 3: 0.72, 5: 0.9 })[t]

/** What a warning about wet paper should say, or null when the ink can take it. */
export function inkWarning(a: Approach, waterproof: boolean): string | null {
  return a === 'wash' && !waterproof ? 'Your ink isn’t waterproof, so a wash will dissolve it. Paint first and draw once it is dry, or let the lines bleed on purpose.' : null
}

export interface TimePlan {
  minutes: Exclude<TimeBox, 0>
  steps: { from: number; to: number; text: string }[]
  skip: string
}

/** What to do, second by second, and what to leave out. */
export function timePlan(minutes: Exclude<TimeBox, 0>, a: Approach, kind: Kind, z: Zones, t: readonly Treatment[]): TimePlan {
  const darkest = z.zones.length
  const crossed = zonesWith(t, 'cross', 'dense')
  const shades = zonesWith(t, 'single', 'cross', 'dense', 'black')
  const dark = shades.filter((n) => n > z.zones.length / 2)
  const target = dark.length ? named(dark) : named([darkest])
  const thing = { face: 'the head, jaw and shoulders', building: 'the roofline, main corners and ground', other: 'the main outline' }[kind]
  const detail = { face: 'eyes, nostrils and mouth, as dark marks', building: 'doors, windows and eaves, as dark marks', other: 'the darkest few marks' }[kind]
  const left = { face: 'hair strands, ears, clothing folds', building: 'bricks, window bars, signs', other: 'texture, background' }[kind]
  const lay = (parts: [number, string][]) => {
    let s = 0
    return parts.map(([d, text]) => {
      const from = s
      s += d
      return { from, to: s, text }
    })
  }
  const shade = (one: string) => (a === 'line' ? `Go back over the shadow side of the outline with the broad side.` : a === 'wash' ? `One milk-strength wash over ${target}.` : one)
  const m: Record<Exclude<TimeBox, 0>, TimePlan> = {
    1: {
      minutes: 1,
      steps: lay([[10, 'Look. Squint, and find the one biggest dark shape.'], [30, `Draw ${thing} without lifting much.`], [20, shade(`Fill ${named([darkest])} with the broad side of the nib.`)]]),
      skip: `Leave out ${left}, all mid-values, and every small light shape.`,
    },
    2: {
      minutes: 2,
      steps: lay([[15, 'Look for the big shapes and where the light comes from.'], [50, `Draw ${thing}.`], [35, shade(`One loose set of strokes over ${target}, along the arrows.`)], [20, `Add ${detail}.`]]),
      skip: `Leave out cross-hatching, ${left}, and anything in the lightest zone.`,
    },
    3: {
      minutes: 3,
      steps: lay([[20, 'Look, and count the values you will use: white, one gray, black.'], [60, `Draw ${thing}, then the edge of the shadow.`], [60, shade(`Hatch ${target} along the arrows. Then black in the very darkest part.`)], [40, `Add ${detail}.`]]),
      skip: `Leave out the second hatch and ${left}. Keep the background to one line, or nothing.`,
    },
    5: {
      minutes: 5,
      steps: lay([
        [25, 'Look. Name the lightest and the darkest place.'],
        [90, `Draw ${thing}, then the edge of the shadow.`],
        [80, a === 'wash' ? 'Tea-strength wash over all but the whites.' : a === 'line' ? 'Second pass of line: thicken the shadow side, break the line in the light.' : `First hatch over ${shades.length ? named(shades) : named([darkest])}.`],
        [60, a === 'hatch' ? (crossed.length ? `Cross ${named(crossed)}.` : `Deepen ${named([darkest])}.`) : shade('')],
        [45, `Add ${detail}.`],
      ]),
      skip: `Leave out ${left}. If you run late, drop the last mid-value, not the blacks.`,
    },
  }
  return m[minutes]
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
export const treatmentText = (t: Treatment) => treatmentOf(t).how
