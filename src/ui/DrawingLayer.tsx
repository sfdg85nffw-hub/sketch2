import { useCallback, useEffect, useRef, useState } from 'react'
import { updateSettings, useSettings } from '../lib/settings'
import { Button, Segmented, Slider } from './controls'

interface Mark {
  ink: 'light' | 'dark'
  width: number
  /** x, y in stage pixels from the center, and pressure 0 to 1. */
  points: [number, number, number][]
}

export interface Drawing {
  on: boolean
  setOn: (on: boolean) => void
  shown: boolean
  setShown: (on: boolean) => void
  marks: Mark[]
  add: (m: Mark) => void
  undo: () => void
  clear: () => void
}

export function useDrawing(): Drawing {
  const [on, setOn] = useState(false)
  const [shown, setShown] = useState(true)
  const [marks, setMarks] = useState<Mark[]>([])
  return {
    on,
    setOn: useCallback((v: boolean) => {
      setOn(v)
      if (v) setShown(true)
    }, []),
    shown,
    setShown,
    marks,
    add: useCallback((m: Mark) => setMarks((l) => [...l, m]), []),
    undo: useCallback(() => setMarks((l) => l.slice(0, -1)), []),
    clear: useCallback(() => setMarks([]), []),
  }
}

function paint(ctx: CanvasRenderingContext2D, m: Mark, cx: number, cy: number) {
  const edge = m.ink === 'light' ? '#101010' : '#f4f4f4'
  const ink = m.ink === 'light' ? '#ffffff' : '#101010'
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const [color, extra] of [[edge, 1.8], [ink, 0]] as const) {
    ctx.strokeStyle = color
    ctx.fillStyle = color
    const first = m.points[0]
    if (m.points.length === 1 && first) {
      ctx.beginPath()
      ctx.arc(cx + first[0], cy + first[1], (m.width * first[2] + extra) / 2 + 0.5, 0, Math.PI * 2)
      ctx.fill()
    }
    for (let i = 1; i < m.points.length; i++) {
      const a = m.points[i - 1] as [number, number, number]
      const b = m.points[i] as [number, number, number]
      const z = m.points[i - 2] ?? a
      ctx.lineWidth = m.width * (a[2] + b[2]) * 0.5 + extra
      ctx.beginPath()
      ctx.moveTo(cx + (z[0] + a[0]) / 2, cy + (z[1] + a[1]) / 2)
      ctx.quadraticCurveTo(cx + a[0], cy + a[1], cx + (a[0] + b[0]) / 2, cy + (a[1] + b[1]) / 2)
      if (i === m.points.length - 1) ctx.lineTo(cx + b[0], cy + b[1])
      ctx.stroke()
    }
  }
}

/** The sheet of tracing paper over a stage. Strokes are kept from the center, so resizing doesn't shift them. */
export function DrawingLayer({ drawing }: { drawing: Drawing }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const live = useRef<Mark | null>(null)
  const pointer = useRef<number | null>(null)
  const { drawing: look } = useSettings()
  const { marks, on, shown } = drawing

  const redraw = useCallback(() => {
    const c = canvas.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const dpr = Math.min(devicePixelRatio, 2)
    const w = c.clientWidth
    const h = c.clientHeight
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr)
      c.height = Math.round(h * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    for (const m of marks) paint(ctx, m, w / 2, h / 2)
    if (live.current) paint(ctx, live.current, w / 2, h / 2)
  }, [marks])

  useEffect(() => {
    redraw()
    const c = canvas.current
    if (!c) return
    const o = new ResizeObserver(redraw)
    o.observe(c)
    return () => o.disconnect()
  }, [redraw])

  const point = (e: PointerEvent | React.PointerEvent): [number, number, number] => {
    const r = (canvas.current as HTMLCanvasElement).getBoundingClientRect()
    // Mice and most fingers report a constant 0.5; only pens vary it.
    const pressure = e.pointerType === 'pen' && e.pressure > 0 ? 0.35 + e.pressure * 1.3 : 1
    return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2, pressure]
  }
  const end = (e: React.PointerEvent) => {
    if (pointer.current !== e.pointerId) return
    pointer.current = null
    const m = live.current
    live.current = null
    if (m) drawing.add(m)
  }

  return (
    <canvas
      ref={canvas}
      className="fill draw-layer"
      data-testid="drawing"
      aria-hidden="true"
      style={{ pointerEvents: on ? 'auto' : 'none', opacity: shown ? look.opacity : 0, touchAction: 'none', cursor: 'crosshair', zIndex: 4 }}
      onPointerDown={(e) => {
        if (pointer.current !== null) return
        e.currentTarget.setPointerCapture(e.pointerId)
        pointer.current = e.pointerId
        live.current = { ink: look.ink, width: look.width, points: [point(e)] }
        redraw()
      }}
      onPointerMove={(e) => {
        if (pointer.current !== e.pointerId || !live.current) return
        const all = e.nativeEvent.getCoalescedEvents?.() ?? []
        for (const p of all.length ? all : [e.nativeEvent]) live.current.points.push(point(p))
        redraw()
      }}
      onPointerUp={end}
      onPointerCancel={end}
    />
  )
}

export function DrawButton({ drawing }: { drawing: Drawing }) {
  return <Button icon="draw" label={drawing.on ? 'Stop drawing on the picture' : 'Draw on the picture'} aria-pressed={drawing.on} onClick={() => drawing.setOn(!drawing.on)} />
}

/** Panel section for the layer. Appears once drawing is on or there is something drawn. */
export function DrawControls({ drawing }: { drawing: Drawing }) {
  const { drawing: look } = useSettings()
  const set = (change: Partial<typeof look>) => updateSettings({ drawing: { ...look, ...change } })
  if (!drawing.on && drawing.marks.length === 0) return null
  const none = drawing.marks.length === 0
  return (
    <section className="stack" aria-label="Drawing layer">
      <h2>My drawing</h2>
      <div className="row">
        <Button icon="undo" onClick={drawing.undo} disabled={none}>Undo</Button>
        <Button icon="trash" onClick={drawing.clear} disabled={none}>Clear</Button>
        <Button icon={drawing.shown ? 'eyeoff' : 'eye'} onClick={() => drawing.setShown(!drawing.shown)} disabled={none}>{drawing.shown ? 'Hide' : 'Show'}</Button>
      </div>
      <Segmented legend="Line" value={look.ink} options={[{ value: 'light', label: 'White' }, { value: 'dark', label: 'Black' }]} onChange={(ink) => set({ ink })} />
      <Slider label="Line width" min={1} max={14} value={look.width} onChange={(width) => set({ width })} />
      <Slider label="Opacity" min={0.1} max={1} step={0.05} value={look.opacity} show={(v) => `${Math.round(v * 100)}%`} onChange={(opacity) => set({ opacity })} />
    </section>
  )
}
