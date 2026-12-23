import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'

/** A canvas that fills its box, redrawn on resize and whenever the component renders. */
export function useCanvas(paint: (ctx: CanvasRenderingContext2D, width: number, height: number) => void) {
  const ref = useRef<HTMLCanvasElement>(null)
  const latest = useRef(paint)
  const frame = useRef(0)
  const redraw = useCallback(() => {
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      const c = ref.current
      const ctx = c?.getContext('2d')
      if (!c || !ctx || !c.clientWidth) return
      const dpr = Math.min(devicePixelRatio, 2)
      const [w, h] = [c.clientWidth, c.clientHeight]
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr)
        c.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      latest.current(ctx, w, h)
    })
  }, [])
  useLayoutEffect(() => {
    latest.current = paint
    redraw()
  })
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const o = new ResizeObserver(redraw)
    o.observe(c)
    // Labels are drawn on the canvas, so draw again once the typeface has arrived.
    void document.fonts?.ready.then(redraw)
    return () => {
      o.disconnect()
      cancelAnimationFrame(frame.current)
      frame.current = 0
    }
  }, [redraw])
  return ref
}
