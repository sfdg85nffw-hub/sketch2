import { describe, expect, it } from 'vitest'
import { clearSpot } from '../src/lib/paintLines'

describe('numbers on a photo', () => {
  const stage = { width: 400, height: 500, x: 0, y: 0 }
  // Left half is area 0, right half area 1.
  const map = { width: 40, height: 50, labels: new Uint8Array(2000).map((_, i) => (i % 40 < 20 ? 0 : 1)) }

  it('stay where they are in the open', () => {
    expect(clearSpot([200, 250], stage, map, 10)).toEqual([200, 250])
  })
  it('move out from under a corner button, within their own area', () => {
    for (const [from, left] of [[[60, 30], true], [[370, 30], false], [[60, 485], true]] as const) {
      const [x, y] = clearSpot([from[0], from[1]], stage, map, 10)
      expect([x, y]).not.toEqual(from)
      expect(x < 200).toBe(left)
      expect(y < 78 && (x < 146 || x > 316)).toBe(false)
      expect(y > 454 && x < 200).toBe(false)
    }
  })
  it('stay put when their whole area is under the button', () => {
    const labels = new Uint8Array(2000)
    for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) labels[y * 40 + x] = 1
    expect(clearSpot([25, 25], stage, { width: 40, height: 50, labels }, 10)).toEqual([25, 25])
  })
})
