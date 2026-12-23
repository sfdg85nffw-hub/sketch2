import type { Pan } from '../settings'

export interface PlacedPan extends Pan {
  /** Counted along the rows, from 1. */
  number: number
  row: number
  column: number
}

export const placePans = (box: readonly (readonly Pan[])[]): PlacedPan[] => {
  let n = 0
  return box.flatMap((row, r) => row.map((pan, c) => ({ ...pan, number: ++n, row: r + 1, column: c + 1 })))
}

const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`
export const whereIs = (p: Pick<PlacedPan, 'row' | 'column'>) => `row ${p.row}, ${ordinal(p.column)} from left`
export const panTitle = (p: PlacedPan) => `Pan ${p.number} ${p.name}`
