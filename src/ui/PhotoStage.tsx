import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react'
import type { Vec2 } from '../lib/math/vec'

/** How the image sits on the stage: screen = offset + image pixels × scale. */
export interface View {
  scale: number
  x: number
  y: number
  width: number
  height: number
  toScreen: (p: Vec2) => Vec2
  toImage: (p: Vec2) => Vec2
}

export interface StagePointer {
  image: Vec2
  screen: Vec2
  view: View
  event: PointerEvent
}

export interface PhotoStageHandle {
  redraw: () => void
  view: () => View | null
  /** Zoom to a region of the image, in image pixels. Null shows the whole image. */
  focus: (r: { x: number; y: number; w: number; h: number } | null) => void
}

interface Props {
  image: CanvasImageSource & { width: number; height: number }
  /** Real pixel size when it differs from the image's own size. */
  size?: { width: number; height: number }
  paint?: ((ctx: CanvasRenderingContext2D, view: View) => void) | undefined
  /** Draw something else in place of the photo. */
  base?: ((ctx: CanvasRenderingContext2D, view: View) => void) | undefined
  /** Return true to take over this pointer. Otherwise it moves a zoomed picture. */
  onDown?: ((p: StagePointer) => boolean) | undefined
  onMove?: ((p: StagePointer) => void) | undefined
  onUp?: ((p: StagePointer) => void) | undefined
  onHover?: ((p: StagePointer | null) => void) | undefined
  /** Two fingers on the picture. Return true to use the change instead of zooming. */
  onPinch?: ((c: { scale: number; turn: number; dx: number; dy: number }) => boolean) | undefined
  /** Told where the picture sits each time it is drawn, so other layers can follow it. */
  onView?: ((view: View) => void) | undefined
  label: string
  handle?: Ref<PhotoStageHandle>
  cursor?: string
}

/** A photo fitted to its stage, with pinch or wheel zoom and a 2D overlay drawn in screen pixels. */
export function PhotoStage(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const zoom = useRef({ k: 1, cx: 0.5, cy: 0.5 })
  const p = useRef(props)
  const pointers = useRef(new Map<number, Vec2>())
  const taken = useRef<number | null>(null)
  const pinch = useRef<{ d: number; a: number; x: number; y: number } | null>(null)
  const frame = useRef(0)

  const size = () => {
    const i = p.current.image as Partial<HTMLImageElement> & { width: number; height: number }
    return p.current.size ?? { width: i.naturalWidth || i.width, height: i.naturalHeight || i.height }
  }

  const view = useCallback((): View | null => {
    const c = canvas.current
    if (!c || !c.clientWidth) return null
    const [w, h] = [c.clientWidth, c.clientHeight]
    const s = size()
    const fit = Math.min(w / s.width, h / s.height)
    const z = zoom.current
    const scale = fit * z.k
    // Keep the picture on the stage: center it where it is smaller, clamp it where it is larger.
    const place = (stage: number, img: number, c01: number) => {
      const full = img * scale
      if (full <= stage) return (stage - full) / 2
      return Math.min(0, Math.max(stage - full, stage / 2 - c01 * full))
    }
    const x = place(w, s.width, z.cx)
    const y = place(h, s.height, z.cy)
    return {
      scale, x, y, width: w, height: h,
      toScreen: (q) => [x + q[0] * scale, y + q[1] * scale],
      toImage: (q) => [(q[0] - x) / scale, (q[1] - y) / scale],
    }
  }, [])

  const draw = useCallback(() => {
    frame.current = 0
    const c = canvas.current
    const ctx = c?.getContext('2d')
    const v = view()
    if (!c || !ctx || !v) return
    const dpr = Math.min(devicePixelRatio, 2)
    const [W, H] = [Math.round(v.width * dpr), Math.round(v.height * dpr)]
    if (c.width !== W || c.height !== H) {
      c.width = W
      c.height = H
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, v.width, v.height)
    ctx.imageSmoothingQuality = 'high'
    const s = size()
    if (p.current.base) p.current.base(ctx, v)
    else ctx.drawImage(p.current.image, v.x, v.y, s.width * v.scale, s.height * v.scale)
    p.current.paint?.(ctx, v)
    p.current.onView?.(v)
  }, [view])

  const redraw = useCallback(() => {
    if (!frame.current) frame.current = requestAnimationFrame(draw)
  }, [draw])

  useLayoutEffect(() => {
    p.current = props
    redraw()
  })
  useImperativeHandle(props.handle, () => ({
    redraw,
    view,
    focus: (r) => {
      const c = canvas.current
      const s = size()
      if (!r || !c) zoom.current = { k: 1, cx: 0.5, cy: 0.5 }
      else {
        const fit = Math.min(c.clientWidth / s.width, c.clientHeight / s.height)
        const k = Math.min(c.clientWidth / r.w, c.clientHeight / r.h) / fit
        zoom.current = { k: Math.min(8, Math.max(1, k)), cx: (r.x + r.w / 2) / s.width, cy: (r.y + r.h / 2) / s.height }
      }
      redraw()
    },
  }), [redraw, view])

  useEffect(() => {
    const c = canvas.current
    if (!c) return
    const o = new ResizeObserver(redraw)
    o.observe(c)
    const at = (e: PointerEvent | WheelEvent): Vec2 => {
      const r = c.getBoundingClientRect()
      return [e.clientX - r.left, e.clientY - r.top]
    }
    const zoomAt = (q: Vec2, factor: number, dx = 0, dy = 0) => {
      const v = view()
      if (!v) return
      const s = size()
      const [ix, iy] = v.toImage(q)
      const fit = v.scale / zoom.current.k
      const k = Math.min(8, Math.max(1, zoom.current.k * factor))
      const scale = fit * k
      // The spot under the fingers stays under the fingers.
      zoom.current = {
        k,
        cx: (v.width / 2 - (q[0] + dx) + ix * scale) / (s.width * scale),
        cy: (v.height / 2 - (q[1] + dy) + iy * scale) / (s.height * scale),
      }
      redraw()
    }
    const make = (e: PointerEvent): StagePointer | null => {
      const v = view()
      const screen = at(e)
      return v && { image: v.toImage(screen), screen, view: v, event: e }
    }
    const two = () => {
      const [a, b] = [...pointers.current.values()]
      if (!a || !b) return null
      return { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, a: Math.atan2(b[1] - a[1], b[0] - a[0]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }
    }
    const down = (e: PointerEvent) => {
      try {
        c.setPointerCapture(e.pointerId)
      } catch {
        // The pointer can already be gone.
      }
      pointers.current.set(e.pointerId, at(e))
      if (pointers.current.size === 2) {
        const was = taken.current
        if (was !== null) {
          const m = make(e)
          if (m) p.current.onUp?.(m)
        }
        taken.current = null
        pinch.current = two()
        return
      }
      const m = make(e)
      if (m && p.current.onDown?.(m)) taken.current = e.pointerId
    }
    const move = (e: PointerEvent) => {
      const before = pointers.current.get(e.pointerId)
      if (!before) {
        p.current.onHover?.(make(e))
        return
      }
      const now = at(e)
      pointers.current.set(e.pointerId, now)
      if (pinch.current && pointers.current.size >= 2) {
        const n = two()
        const o2 = pinch.current
        if (!n) return
        const c2 = { scale: n.d / o2.d, turn: ((n.a - o2.a) * 180) / Math.PI, dx: n.x - o2.x, dy: n.y - o2.y }
        if (!p.current.onPinch?.(c2)) zoomAt([o2.x, o2.y], c2.scale, c2.dx, c2.dy)
        pinch.current = n
        return
      }
      if (taken.current === e.pointerId) {
        const m = make(e)
        if (m) p.current.onMove?.(m)
      } else if (pointers.current.size === 1 && !pinch.current) zoomAt(before, 1, now[0] - before[0], now[1] - before[1])
    }
    const up = (e: PointerEvent) => {
      if (!pointers.current.delete(e.pointerId)) return
      if (pointers.current.size === 0) pinch.current = null
      if (taken.current === e.pointerId) {
        taken.current = null
        const m = make(e)
        if (m) p.current.onUp?.(m)
      }
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomAt(at(e), Math.exp(-e.deltaY * 0.0015))
    }
    const leave = () => p.current.onHover?.(null)
    c.addEventListener('pointerdown', down)
    c.addEventListener('pointermove', move)
    c.addEventListener('pointerup', up)
    c.addEventListener('pointercancel', up)
    c.addEventListener('pointerleave', leave)
    c.addEventListener('wheel', wheel, { passive: false })
    return () => {
      o.disconnect()
      cancelAnimationFrame(frame.current)
      frame.current = 0
      c.removeEventListener('pointerdown', down)
      c.removeEventListener('pointermove', move)
      c.removeEventListener('pointerup', up)
      c.removeEventListener('pointercancel', up)
      c.removeEventListener('pointerleave', leave)
      c.removeEventListener('wheel', wheel)
    }
  }, [redraw, view])

  return <canvas ref={canvas} className="fill" role="img" aria-label={props.label} data-testid="photo-stage" style={{ touchAction: 'none', cursor: props.cursor }} />
}
