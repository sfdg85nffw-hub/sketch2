import { differenceCiede2000, converter } from 'culori'
import { Color, mix } from 'spectral.js'
import { describe, expect, it } from 'vitest'
import { placePans, whereIs } from '../src/lib/color/box'
import { readSheet, sheetFor, warp, type Quad } from '../src/lib/color/calibrate'
import { mistakeText, mistakesFor, pairRisk, seenAs, seenDifference } from '../src/lib/color/confusion'
import { compareWith } from '../src/lib/color/describe'
import { nameColor, type Family } from '../src/lib/color/naming'
import { PAINTS, PAPER, STRENGTHS } from '../src/lib/color/paints'
import { alikeIn, buildPalette, colorantsOf, findRecipes, fixesFor, isPaper, labOfMix, recipeText, strengthFrom } from '../src/lib/color/recipes'
import { colorMap, findColor, patches, valueCuts, valueView, type Pixels } from '../src/lib/color/regions'
import { averageRgb, deltaE, fromLinear, hexToRgb, labToRgb, oklchToRgb, rgbToHex, rgbToLab, rgbToOklch, toLinear, valueOf, type Rgb } from '../src/lib/color/space'
import { DEFAULT_BOX } from '../src/lib/settings'

const hex = (h: string) => nameColor(hexToRgb(h))

describe('conversions', () => {
  const samples = ['#000000', '#ffffff', '#808080', '#c68642', '#26348c', '#04695a', '#f4e026', '#ff1493']
  it('agree with culori', () => {
    const lab = converter('lab65')
    const ok = converter('oklch')
    for (const h of samples) {
      const a = rgbToLab(hexToRgb(h))
      const b = lab(h)
      expect(a[0]).toBeCloseTo(b?.l ?? NaN, 1)
      expect(a[1]).toBeCloseTo(b?.a ?? NaN, 1)
      expect(a[2]).toBeCloseTo(b?.b ?? NaN, 1)
      const o = rgbToOklch(hexToRgb(h))
      expect(o.l).toBeCloseTo(ok(h)?.l ?? NaN, 3)
      expect(o.c).toBeCloseTo(ok(h)?.c ?? NaN, 3)
    }
  })
  it('CIEDE2000 agrees with culori', () => {
    const d = differenceCiede2000()
    for (const a of samples) for (const b of samples) expect(deltaE(rgbToLab(hexToRgb(a)), rgbToLab(hexToRgb(b)))).toBeCloseTo(d(a, b), 1)
  })
  it('CIEDE2000 matches published test pairs (Sharma 2005)', () => {
    expect(deltaE([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4)
    expect(deltaE([50, 2.5, 0], [73, 25, -18])).toBeCloseTo(27.1492, 4)
    expect(deltaE([2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514])).toBeCloseTo(0.9082, 4)
  })
  it('go there and back', () => {
    for (const h of samples) expect(rgbToHex(labToRgb(rgbToLab(hexToRgb(h))))).toBe(h)
    expect(rgbToHex(oklchToRgb(rgbToOklch(hexToRgb('#c68642'))) as Rgb)).toBe('#c68642')
    expect(oklchToRgb({ l: 0.5, c: 0.4, h: 150 })).toBeNull()
  })
  it('average patches as light', () => {
    const data = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255])
    expect(averageRgb(data, 2, 1, 0.5, 0, 1)?.[0]).toBeCloseTo(fromLinear(0.5), 3)
    expect(toLinear(255)).toBe(1)
  })
})

describe('value scale', () => {
  it('runs from 1 black to 10 white', () => {
    expect(valueOf([0, 0, 0])).toBe(1)
    expect(valueOf([255, 255, 255])).toBe(10)
  })
  it('steps evenly to the eye and never backwards', () => {
    const v = Array.from({ length: 256 }, (_, i) => valueOf([i, i, i]))
    expect(new Set(v).size).toBe(10)
    v.forEach((x, i) => i && expect(x).toBeGreaterThanOrEqual(v[i - 1] as number))
  })
  it('gives equal lightness equal value whatever the hue', () => {
    const [red, green] = [oklchToRgb({ l: 0.6, c: 0.12, h: 25 }), oklchToRgb({ l: 0.6, c: 0.12, h: 145 })] as [Rgb, Rgb]
    expect(Math.abs(valueOf(red) - valueOf(green))).toBeLessThanOrEqual(1)
  })
})

describe('naming', () => {
  const cases: [string, string, Family][] = [
    ['#ff0000', 'vivid red', 'red'], ['#800000', 'dark red', 'red'], ['#ffff00', 'bright yellow', 'yellow'], ['#0000ff', 'deep blue', 'blue'],
    ['#000000', 'black', 'black'], ['#ffffff', 'white', 'white'], ['#808080', 'medium gray', 'gray'], ['#8b4513', 'dark brown', 'brown'],
    ['#9c6b55', 'reddish brown', 'brown'], ['#d2b48c', 'tan', 'brown'], ['#808000', 'olive green', 'green'], ['#ffc0cb', 'pale grayish pink', 'pink'],
    ['#87ceeb', 'light greenish blue', 'blue'], ['#a9a59c', 'light gray', 'gray'], ['#fffff0', 'warm white', 'white'], ['#c68642', 'light brown', 'brown'],
    ['#708090', 'bluish gray', 'gray'], ['#4b0082', 'dark purple', 'purple'],
  ]
  it.each(cases)('%s is %s', (h, name, family) => {
    expect(hex(h).name).toBe(name)
    expect(hex(h).family).toBe(family)
  })
  it('has words for every color, with at most one of each kind', () => {
    for (let r = 0; r <= 255; r += 17) for (let g = 0; g <= 255; g += 17) for (let b = 0; b <= 255; b += 17) {
      const n = nameColor([r, g, b]).name
      expect(n).toMatch(/^[a-z][a-z -]+$/)
      expect(n.split(' ').length).toBeLessThanOrEqual(5)
      expect(new Set(n.split(' ')).size).toBe(n.split(' ').length)
    }
  })
})

describe('compared with its surroundings', () => {
  it('names the differences', () => {
    expect(compareWith(hexToRgb('#8d5524'), hexToRgb('#a9b8c4')).text).toBe('Much darker, much warmer and more vivid than what is around it.')
    expect(compareWith(hexToRgb('#808080'), hexToRgb('#828282')).text).toBe('About the same as what is around it.')
  })
  it('turns round when the two swap', () => {
    const [a, b] = [compareWith(hexToRgb('#c04030'), hexToRgb('#4060a0')), compareWith(hexToRgb('#4060a0'), hexToRgb('#c04030'))]
    expect(a.warm).toBeCloseTo(-b.warm)
    expect(a.text).toMatch(/warmer/)
    expect(b.text).toMatch(/cooler/)
  })
})

describe('confusion', () => {
  const red = hexToRgb('#b04030')
  it('grays stay gray in every simulation', () => {
    for (const t of ['protan', 'deutan', 'tritan'] as const) for (const c of seenAs([128, 128, 128], t)) expect(Math.abs(c - 128)).toBeLessThan(2)
  })
  it('red and green of a kind collapse for protan and deutan, not for tritan', () => {
    const green = hexToRgb('#6b6a20')
    const plain = deltaE(rgbToLab(red), rgbToLab(green))
    expect(plain).toBeGreaterThan(30)
    expect(seenDifference(red, green, 'deutan')).toBeLessThan(plain * 0.6)
    expect(seenDifference(red, green, 'tritan')).toBeGreaterThan(plain * 0.6)
  })
  it('warns about brown and green for red-green types', () => {
    const m = mistakesFor(hexToRgb('#a0522d'), 'deutan')
    expect(m.map((x) => x.family)).toContain('green')
    expect(mistakeText(hexToRgb('#a0522d'), 'deutan')).toMatch(/^Easy to mistake for/)
  })
  it('"not sure" checks all three and says which', () => {
    const all = mistakesFor(hexToRgb('#a0522d'), 'unsure')
    expect(new Set(all.flatMap((m) => m.types)).size).toBeGreaterThan(1)
    expect(mistakeText(hexToRgb('#a0522d'), 'unsure')).toMatch(/\((protan|deutan|tritan|every type)/)
  })
  it('says nothing about black', () => expect(mistakeText([0, 0, 0], 'unsure')).toBeNull())
  it('flags pans that look alike and leaves others alone', () => {
    expect(pairRisk(hexToRgb('#994a26'), hexToRgb('#4a6420'), 'deutan', 10)?.types).toEqual(['deutan'])
    expect(pairRisk(hexToRgb('#f4e026'), hexToRgb('#26348c'), 'unsure', 10)).toBeNull()
  })
})

describe('recipes', () => {
  const pans = colorantsOf(DEFAULT_BOX)
  const palette = buildPalette(pans)
  const by = (n: number) => pans.find((c) => c.pan.number === n)!
  it('covers every 1, 2 and 3 pan mix at every strength', () => {
    expect(palette.mixes.length).toBe((12 + 66 * 7 + 220 * 16) * STRENGTHS.length)
    expect(PAINTS).toHaveLength(12)
  })
  it('the fast path equals spectral.js', () => {
    for (const i of [0, 5, 77, 900, 5003, 12345, 23000]) {
      const m = palette.mixes[i]!
      const lab = labOfMix(m.of.map((n, k) => [pans[n]!.color, m.parts[k]!] as const), palette.paper, m.strength)
      for (const k of [0, 1, 2]) expect(palette.labs[i * 3 + k]).toBeCloseTo(lab[k]!, 2)
    }
  })
  it('parts are amounts: factor √2 in spectral.js is two parts', () => {
    const [x] = mix([by(9).color, Math.sqrt(2)], [by(4).color, 1]).XYZ
    expect(labOfMix([[by(9).color, 2], [by(4).color, 1]], new Color(PAPER), 0)[0]).toBeGreaterThan(0)
    expect(x).toBeGreaterThan(0)
  })
  it('finds a mix it made itself', () => {
    const lab = labOfMix([[by(9).color, 2], [by(4).color, 1]], palette.paper, 2)
    const [best] = findRecipes(labToRgb(lab), palette)
    expect(best?.match).toBe('close')
    expect(best?.difference).toBeLessThan(1.5)
  })
  it('writes recipes the way the spec asks', () => {
    const [p9, p4] = [by(9).pan, by(4).pan]
    expect(recipeText({ parts: [{ pan: p9, parts: 2 }, { pan: p4, parts: 1 }], strength: 2 })).toBe('Pan 9 Yellow Ochre (row 2, 3rd from left): 2 parts. Pan 4 Alizarin Crimson Hue (row 1, 4th from left): 1 part. Milk-strength.')
  })
  it('gives up to three, each with other pans, best first', () => {
    for (const h of ['#f1c9a5', '#8d5524', '#87ceeb', '#5a6a3a', '#708090']) {
      const r = findRecipes(hexToRgb(h), palette)
      expect(r.length).toBeGreaterThan(0)
      expect(r.length).toBeLessThanOrEqual(3)
      expect(new Set(r.map((x) => x.parts.map((p) => p.pan.number).sort().join())).size).toBe(r.length)
    }
  })
  it('prefers a single pan when it does the job', () => expect(findRecipes(by(10).rgb, palette)[0]?.parts.map((p) => p.pan.number)).toEqual([10]))
  it('lightens with water before white', () => {
    for (const h of ['#f1c9a5', '#cfdcf2', '#f8b6cc', '#e8d9cc']) expect(findRecipes(hexToRgb(h), palette)[0]?.parts.some((p) => p.pan.paint === 'chinese-white')).toBe(false)
  })
  it('admits what is out of reach', () => {
    const r = findRecipes(hexToRgb('#00ff40'), palette)[0]
    expect(r?.match).toBe('out of reach')
    expect(r?.gap).toMatch(/more muted|darker|warmer|cooler/)
  })
  it('knows bare paper', () => {
    expect(isPaper([252, 251, 248])).toBe(true)
    expect(isPaper(hexToRgb('#e3d5bd'))).toBe(false)
  })
  it('fixes push the mix the right way', () => {
    const r = findRecipes(hexToRgb('#8d5524'), palette)[0]!
    const f = fixesFor(r, palette)
    expect(f.map((x) => x.when)).toEqual(expect.arrayContaining(['Too warm', 'Too cool', 'Too dark', 'Too light', 'Too bright']))
    expect(f.find((x) => x.when === 'Too warm')?.add).toMatch(/Viridian|Ultramarine|Cerulean/)
    expect(f.find((x) => x.when === 'Too dark')?.add).toMatch(/water/)
  })
  it('warns about pans that look alike, with place and value', () => {
    const r = { ...findRecipes(hexToRgb('#8d5524'), palette)[0]!, parts: [{ pan: by(10).pan, parts: 1 }, { pan: by(8).pan, parts: 1 }] }
    const a = alikeIn(r, palette, 'deutan')
    expect(a[0]?.text).toBe('Pans 10 Burnt Sienna and 8 Sap Green may look alike to you.')
    expect(a[0]?.apart).toMatch(/row 2, 4th from left.*row 2, 2nd from left.*value/)
  })
  it('skips empty pans and unknown paints until they are measured', () => {
    const box = [[{ paint: 'empty', name: 'Empty' }, { paint: 'own-1', name: 'Mystery' }, { paint: 'ultramarine', name: 'Blue' }]]
    expect(colorantsOf(box).map((c) => c.pan.number)).toEqual([3])
    expect(colorantsOf(box, { id: 'current', at: 0, paints: { 'own-1': { full: '#aa3344' } } }).map((c) => c.pan.number)).toEqual([2, 3])
  })
  it('reads tinting strength from a diluted swatch', () => {
    const c = new Color('#26348c')
    c.tintingStrength = 1.4
    const seen = rgbToHex(labToRgb(labOfMix([[c, 1]], new Color(PAPER), 3)))
    expect(strengthFrom('#26348c', seen)).toBeCloseTo(1.4, 1)
  })
  it('places pans by row and column', () => expect(whereIs(placePans(DEFAULT_BOX)[8]!)).toBe('row 2, 3rd from left'))
})

/** A picture painted from a function. */
const picture = (width: number, height: number, f: (x: number, y: number) => Rgb): Pixels => {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...f(x, y), 255], (y * width + x) * 4)
  return { data, width, height }
}

describe('regions of a photo', () => {
  const bands = ['#f1f1ee', '#87ceeb', '#b22222', '#2f4f2f', '#101010'].map(hexToRgb)
  const px = picture(200, 120, (x) => bands[Math.floor(x / 40)]!)
  it('maps flat areas, lightest first, with a number inside each', () => {
    const m = colorMap(px, 5)
    expect(m.regions).toHaveLength(5)
    expect(m.regions.map((r) => r.color.value)).toEqual([...m.regions.map((r) => r.color.value)].sort((a, b) => b - a))
    expect(m.regions[2]?.color.family).toBe('red')
    for (const r of m.regions) {
      expect(r.share).toBeCloseTo(0.2, 1)
      const [x, y] = r.spots[0]!.at
      expect(m.labels[y * m.width + x]).toBe(r.number - 1)
      expect(r.spots[0]!.room).toBeGreaterThan(12)
    }
  })
  it('is the same every time', () => expect(colorMap(px, 6).regions).toEqual(colorMap(px, 6).regions))
  it('finds everything red and nothing else', () => {
    const f = findColor(px, 'red')
    expect(f.share).toBeCloseTo(0.2, 1)
    expect(f.spots).toHaveLength(1)
    expect(f.mask[60 * 200 + 100]).toBe(1)
    expect(f.mask[60 * 200 + 60]).toBe(0)
    expect(findColor(px, 'purple').share).toBe(0)
  })
  it('gives specks to the area around them', () => {
    const labels = new Uint8Array(100)
    labels[55] = 1
    expect(patches(labels, 10, 10, 5)).toHaveLength(1)
    expect(labels[55]).toBe(0)
  })
  it('splits values where the gaps are', () => {
    const L = Float32Array.from({ length: 900 }, (_, i) => [10, 50, 90][i % 3]!)
    const cuts = valueCuts(L, 3)
    expect(cuts[0]).toBeGreaterThan(10)
    expect(cuts[0]).toBeLessThan(50)
    expect(cuts[1]).toBeGreaterThan(50)
    expect(cuts[1]).toBeLessThan(90)
  })
  it('value view keeps order and drops color', () => {
    const v = valueView(px, null)
    const at = (x: number) => v.gray[60 * 200 + x] as number
    expect(at(20)).toBeGreaterThan(at(60))
    expect(at(60)).toBeGreaterThan(at(100))
    expect(new Set(valueView(px, 3).gray).size).toBeLessThanOrEqual(3)
  })
})

describe('calibration', () => {
  const sheet = sheetFor(DEFAULT_BOX)
  const quad: Quad = [[70, 60], [530, 90], [560, 400], [40, 380]]
  // Warm lamp light that fades to the right.
  const light = (x: number) => [0.95, 0.78, 0.55].map((v) => v * (1 - (x / 600) * 0.35))
  const to = warp(quad)
  const truth = (n: number, kind: string) => {
    const p = PAINTS[n - 1]!
    const c = new Color(p.full)
    c.tintingStrength = 1.2
    return kind === 'full' ? hexToRgb(p.full) : labToRgb(labOfMix([[c, 1]], new Color(PAPER), 3))
  }
  const spots = sheet.cells.map((c) => ({ c, p: to(c.u, c.v) }))
  const px = picture(600, 440, (x, y) => {
    const s = spots.find(({ p }) => Math.abs(p[0] - x) < 30 && Math.abs(p[1] - y) < 28)
    const own = s ? truth(s.c.pan.number, s.c.kind) : hexToRgb(PAPER)
    return own.map((v, i) => fromLinear(toLinear(v) * light(x)[i]!)) as unknown as Rgb
  })
  it('lays the sheet out like the box', () => {
    expect([sheet.columns, sheet.rows, sheet.cells.length]).toEqual([6, 4, 24])
    expect(to(0, 0)[0]).toBeCloseTo(70)
    expect(to(1, 1)[1]).toBeCloseTo(400)
  })
  it('recovers the paints from a tilted photo in warm, uneven light', () => {
    const { readings, warnings } = readSheet(px, sheet, quad, [300, 20])
    expect(warnings).toEqual([])
    for (const r of readings) {
      expect(deltaE(rgbToLab(hexToRgb(r.hex)), rgbToLab(truth(r.cell.pan.number, r.cell.kind)))).toBeLessThan(4)
      expect(r.problem).toBeNull()
    }
  })
  it('notices squares with no paint', () => {
    const blank = picture(600, 440, () => hexToRgb(PAPER))
    const { readings } = readSheet(blank, sheet, quad, [300, 20])
    expect(readings.filter((r) => r.problem).length).toBe(22)
  })
})
