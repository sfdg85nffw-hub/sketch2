import { useEffect, useRef } from 'react'
import { formatClock, type SessionClock } from '../lib/session'

/** The thin bar along the bottom edge. It empties from the right. */
export function TimeBar({ clock }: { clock: SessionClock }) {
  const bar = useRef<HTMLElement>(null)
  useEffect(() => {
    let id = 0
    const draw = () => {
      if (bar.current) bar.current.style.transform = `scaleX(${clock.length ? clock.remaining / clock.length : 0})`
      id = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(id)
  }, [clock])
  return (
    <div className="timebar" aria-hidden="true">
      <i ref={bar} />
    </div>
  )
}

export function TimeLeft({ clock }: { clock: SessionClock }) {
  const el = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const draw = () => {
      if (el.current) el.current.textContent = formatClock(clock.remaining)
    }
    draw()
    const id = setInterval(draw, 200)
    return () => clearInterval(id)
  }, [clock])
  return <span ref={el} className="num" role="timer" aria-label="Time left" />
}
