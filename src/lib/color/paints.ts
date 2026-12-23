/** The twelve paints of the Winsor & Newton Cotman Sketchers' Pocket Set. */
export interface Paint {
  key: string
  name: string
  pigments: string
  opaque: boolean
  staining: boolean
  granulating: boolean
  /**
   * Color at full strength on white paper. An ESTIMATE, not measured from the paint:
   * the app says so until the user calibrates.
   */
  full: string
  /** How far a little goes, 1 is average. Also an estimate. */
  strength: number
}

const p = (key: string, name: string, pigments: string, notes: string, full: string, strength: number): Paint => ({
  key, name, pigments, full, strength,
  opaque: notes.includes('opaque'),
  staining: notes.includes('staining'),
  granulating: notes.includes('granulating'),
})

export const PAINTS: readonly Paint[] = [
  p('lemon-yellow', 'Lemon Yellow Hue', 'PY175', 'transparent', '#f4e026', 0.85),
  p('cadmium-yellow', 'Cadmium Yellow Hue', 'PY65, PY97', 'transparent, staining', '#f8b51c', 1),
  p('cadmium-red-pale', 'Cadmium Red Pale Hue', 'PR255, PY65', 'transparent, staining', '#dd3f2a', 1.1),
  p('alizarin-crimson', 'Alizarin Crimson Hue', 'PR179', 'transparent', '#8a1c30', 1.1),
  p('ultramarine', 'Ultramarine', 'PB29', 'transparent, granulating', '#26348c', 0.95),
  p('cerulean', 'Cerulean Blue Hue', 'PB15', 'opaque', '#0f78ae', 1.05),
  p('viridian', 'Viridian Hue', 'PG7', 'transparent, staining', '#04695a', 1.25),
  p('sap-green', 'Sap Green', 'PG36, PR101, PY139', 'transparent, staining', '#4a6420', 1),
  p('yellow-ochre', 'Yellow Ochre', 'PY42', 'opaque', '#c48a34', 0.85),
  p('burnt-sienna', 'Burnt Sienna', 'PR101', 'transparent', '#994a26', 0.95),
  p('burnt-umber', 'Burnt Umber', 'PBr7, PY42', 'opaque', '#573827', 1),
  p('chinese-white', 'Chinese White', 'PW5', 'opaque', '#f6f6f3', 0.7),
]
export const paintOf = (key: string) => PAINTS.find((q) => q.key === key)

/** Watercolor paper is a little short of pure white. */
export const PAPER = '#fbfaf6'

export interface Strength {
  name: string
  /** What it looks like in the palette. */
  how: string
  /** Weight of the paper showing through, against one part of paint. */
  water: number
}

/** The usual kitchen words for how wet a mix is, thickest first. */
export const STRENGTHS: readonly Strength[] = [
  { name: 'Butter-strength', how: 'straight from the pan, brush barely damp', water: 0 },
  { name: 'Cream-strength', how: 'mostly paint, it hardly runs', water: 0.3 },
  { name: 'Milk-strength', how: 'flows, but leaves a full color', water: 0.62 },
  { name: 'Coffee-strength', how: 'runs freely, about half as strong', water: 1.05 },
  { name: 'Tea-strength', how: 'mostly water, a clear tint', water: 1.75 },
  { name: 'Weak tea', how: 'water with a trace of paint', water: 3 },
]
