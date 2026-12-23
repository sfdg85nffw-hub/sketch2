import { useCallback, useEffect, useReducer, useRef } from 'react'
import { playChime } from '../lib/chime'
import { SessionClock, type SessionEvent, type SessionOptions } from '../lib/session'

/** Runs a SessionClock and re-renders on phase changes. Time itself is read by <TimeBar>. */
export function useSessionClock(options: SessionOptions & { chime: boolean }, onEvent?: (e: SessionEvent) => void) {
  const ref = useRef<SessionClock | null>(null)
  ref.current ??= new SessionClock(options)
  const clock = ref.current
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const handler = useRef(onEvent)
  handler.current = onEvent
  const chime = useRef(options.chime)
  chime.current = options.chime

  useEffect(() => {
    const step = () => {
      const events = clock.tick()
      if (events.length === 0) return
      for (const e of events) {
        if (e === 'chime' && chime.current) playChime()
        handler.current?.(e)
      }
      redraw()
    }
    const id = setInterval(step, 200)
    document.addEventListener('visibilitychange', step)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', step)
    }
  }, [clock])

  /** Change the clock, then redraw. */
  const act = useCallback(
    (change: (c: SessionClock) => void) => {
      change(clock)
      redraw()
    },
    [clock],
  )
  return { clock, act }
}
