/**
 * The clock behind every timed session. It never counts ticks: elapsed time is
 * always worked out from timestamps, so a throttled background tab stays accurate.
 */
export type Phase = 'pose' | 'gap' | 'done'

export interface SessionOptions {
  poseMs: number
  gapMs: number
  /** Number of poses, or Infinity to run until stopped. */
  count: number
  /** Milliseconds before the end of a pose when the chime sounds. */
  chimeAtMs?: number
  now?: () => number
}

export type SessionEvent = 'chime' | 'pose' | 'gap' | 'done' | 'away'

export class SessionClock {
  readonly o: Required<SessionOptions>
  index = 0
  phase: Phase = 'pose'
  paused = false
  /** True while the photo for this pose is still loading. Time doesn't run. */
  waiting = false
  /** Set when more than a whole pose went by unseen, for example with the tablet asleep. */
  away = false
  private startedAt: number
  private heldAt: number | null = null
  private chimed = false
  /** Milliseconds actually spent on each pose. */
  readonly spent: number[] = []

  constructor(options: SessionOptions) {
    this.o = { chimeAtMs: 10_000, now: () => performance.now(), ...options }
    this.startedAt = this.o.now()
  }

  get length(): number {
    return this.phase === 'gap' ? this.o.gapMs : this.o.poseMs
  }

  get elapsed(): number {
    if (this.phase === 'done') return 0
    return Math.max(0, (this.heldAt ?? this.o.now()) - this.startedAt)
  }

  get remaining(): number {
    return Math.max(0, this.length - this.elapsed)
  }

  private updateHold(): void {
    const hold = this.paused || this.waiting
    const now = this.o.now()
    if (hold && this.heldAt === null) this.heldAt = now
    else if (!hold && this.heldAt !== null) {
      this.startedAt += now - this.heldAt
      this.heldAt = null
    }
  }

  pause(): void {
    this.paused = true
    this.updateHold()
  }

  resume(): void {
    this.paused = false
    this.away = false
    this.updateHold()
  }

  setWaiting(waiting: boolean): void {
    this.waiting = waiting
    this.updateHold()
  }

  private begin(phase: Phase, at: number): void {
    this.phase = phase
    this.startedAt = at
    if (this.heldAt !== null) this.heldAt = at
    if (phase === 'pose') this.chimed = false
  }

  private record(ms: number): void {
    this.spent[this.index] = (this.spent[this.index] ?? 0) + ms
  }

  /** Move on from the current pose or gap. `at` is when the new phase counts from. */
  private advance(at: number): SessionEvent {
    if (this.phase === 'gap') {
      this.begin('pose', at)
      return 'pose'
    }
    if (this.index + 1 >= this.o.count) {
      this.phase = 'done'
      return 'done'
    }
    this.index++
    if (this.o.gapMs > 0) {
      this.begin('gap', at)
      return 'gap'
    }
    this.begin('pose', at)
    return 'pose'
  }

  /** Call often. Returns what happened since the last call. */
  tick(): SessionEvent[] {
    const events: SessionEvent[] = []
    if (this.phase === 'done' || this.heldAt !== null) return events
    const now = this.o.now()
    if (this.phase === 'pose' && !this.chimed && this.remaining <= this.o.chimeAtMs) {
      this.chimed = true
      if (this.remaining > 0 && this.o.poseMs > this.o.chimeAtMs) events.push('chime')
    }
    while (now - this.startedAt >= this.length) {
      const end = this.startedAt + this.length
      if (this.phase === 'pose') this.record(this.o.poseMs)
      const event = this.advance(end)
      events.push(event)
      if (event === 'done') return events
      // A whole further pose also ran out while nobody was watching: wait there instead of burning photos.
      if (event === 'pose' && now - end >= this.o.poseMs) {
        this.begin('pose', now)
        this.away = true
        this.pause()
        events.push('away')
        return events
      }
    }
    return events
  }

  skip(): SessionEvent {
    if (this.phase === 'done') return 'done'
    if (this.phase === 'pose') this.record(this.elapsed)
    const wasGap = this.phase === 'gap'
    if (!wasGap && this.index + 1 < this.o.count) {
      // A skip is a wish to see the next photo now, so it never adds the gap.
      this.index++
      this.begin('pose', this.o.now())
      return 'pose'
    }
    return this.advance(this.o.now())
  }

  previous(): void {
    if (this.phase === 'done') return
    if (this.phase === 'pose') this.record(this.elapsed)
    if (this.index > 0) this.index--
    this.begin('pose', this.o.now())
  }

  stop(): void {
    if (this.phase === 'pose') this.record(this.elapsed)
    this.phase = 'done'
  }
}

export function formatClock(ms: number): string {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
