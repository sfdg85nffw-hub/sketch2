import { describe, expect, it } from 'vitest'
import { SessionClock, formatClock, type SessionOptions } from '../src/lib/session'

function make(o: Partial<SessionOptions> = {}) {
  let t = 1000
  const clock = new SessionClock({ poseMs: 60_000, gapMs: 0, count: 3, now: () => t, ...o })
  return { clock, go: (ms: number) => ((t += ms), clock.tick()) }
}

describe('SessionClock', () => {
  it('measures from timestamps, however rarely it is asked', () => {
    const { clock, go } = make()
    go(17)
    go(41_234)
    expect(clock.elapsed).toBe(41_251)
    expect(clock.remaining).toBe(18_749)
  })

  it('does not drift: a late tick is taken off the next pose', () => {
    const { clock, go } = make()
    expect(go(60_900)).toContain('pose')
    expect(clock.index).toBe(1)
    expect(clock.elapsed).toBe(900)
  })

  it('stands still while paused, over several pauses', () => {
    const { clock, go } = make()
    go(20_000)
    clock.pause()
    expect(go(500_000)).toEqual([])
    expect(clock.elapsed).toBe(20_000)
    clock.resume()
    go(5_000)
    clock.pause()
    go(3_000)
    clock.resume()
    go(1_000)
    expect(clock.elapsed).toBe(26_000)
    expect(clock.index).toBe(0)
  })

  it('does not run while a photo is loading, even across a pause', () => {
    const { clock, go } = make()
    clock.setWaiting(true)
    go(8_000)
    clock.pause()
    go(1_000)
    clock.setWaiting(false)
    go(1_000)
    expect(clock.elapsed).toBe(0)
    clock.resume()
    go(2_000)
    expect(clock.elapsed).toBe(2_000)
  })

  it('chimes once, ten seconds before the end', () => {
    const { go } = make()
    expect(go(49_999)).toEqual([])
    expect(go(1)).toEqual(['chime'])
    expect(go(5_000)).toEqual([])
    expect(go(5_000)).toEqual(['pose'])
    expect(go(50_000)).toEqual(['chime'])
  })

  it('puts the gap between poses and not after the last', () => {
    const { clock, go } = make({ gapMs: 5000, count: 2 })
    expect(go(60_000)).toContain('gap')
    expect(clock.index).toBe(1)
    expect(clock.phase).toBe('gap')
    expect(go(5_000)).toEqual(['pose'])
    expect(go(60_000)).toContain('done')
    expect(clock.phase).toBe('done')
  })

  it('waits when whole poses passed unseen instead of burning photos', () => {
    const { clock, go } = make({ count: Infinity })
    expect(go(3_600_000)).toContain('away')
    expect(clock.index).toBe(1)
    expect(clock.paused).toBe(true)
    expect(clock.elapsed).toBe(0)
    clock.resume()
    go(1_000)
    expect(clock.elapsed).toBe(1_000)
  })

  it('skips and goes back, and records the time really spent', () => {
    const { clock, go } = make({ gapMs: 5000 })
    go(12_000)
    clock.skip()
    expect([clock.index, clock.phase, clock.elapsed]).toEqual([1, 'pose', 0])
    go(3_000)
    clock.previous()
    expect([clock.index, clock.elapsed]).toEqual([0, 0])
    clock.skip()
    clock.skip()
    expect(clock.index).toBe(2)
    expect(clock.skip()).toBe('done')
    expect(clock.spent[0]).toBe(12_000)
    expect(clock.spent[1]).toBe(3_000)
  })

  it('keeps a pause when skipping', () => {
    const { clock, go } = make()
    clock.pause()
    go(1_000)
    clock.skip()
    go(9_000)
    expect(clock.elapsed).toBe(0)
    expect(clock.paused).toBe(true)
  })

  it('formats time left', () => {
    expect(formatClock(60_000)).toBe('1:00')
    expect(formatClock(59_001)).toBe('1:00')
    expect(formatClock(9_000)).toBe('0:09')
  })
})
