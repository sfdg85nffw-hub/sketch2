import { useRef } from 'react'
import type { Vec3 } from '../lib/math/vec'

/**
 * A small ball lit the way the subject is. The dot is where the light comes from, as the viewer
 * sees it: in the middle it is behind the viewer, past the inner ring it is behind the subject.
 */
export function LightPad({ dir, onChange }: { dir: Vec3; onChange: (d: Vec3) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const angle = Math.acos(Math.max(-1, Math.min(1, dir[2])))
  const flat = Math.hypot(dir[0], dir[1]) || 1
  const r = Math.min(1, angle / MAX)
  const x = (dir[0] / flat) * r
  const y = (dir[1] / flat) * r
  const set = (px: number, py: number) => {
    const d = Math.hypot(px, py)
    const a = Math.min(1, d) * MAX
    const s = d < 1e-4 ? 0 : Math.sin(a) / d
    onChange([px * s, py * s, Math.cos(a)])
  }
  const move = (e: React.PointerEvent) => {
    const b = ref.current?.getBoundingClientRect()
    if (b) set(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2)
  }
  const side = dir[0] < -0.2 ? 'left' : dir[0] > 0.2 ? 'right' : ''
  const high = dir[1] > 0.3 ? 'above' : dir[1] < -0.3 ? 'below' : ''
  const words = [high, side].filter(Boolean).join(' ') || 'straight ahead'
  return (
    <div className="lightpad">
      <div
        ref={ref}
        className="ball"
        role="slider"
        tabIndex={0}
        aria-label="Light direction. Use the arrow keys."
        aria-valuetext={`From ${words}${dir[2] < 0 ? ', behind the subject' : ''}`}
        aria-valuenow={Math.round((angle * 180) / Math.PI)}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          move(e)
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && move(e)}
        onKeyDown={(e) => {
          const step = { ArrowLeft: [-0.08, 0], ArrowRight: [0.08, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key]
          if (!step) return
          e.preventDefault()
          set(x + (step[0] as number), y + (step[1] as number))
        }}
        style={{ background: `radial-gradient(circle at ${50 + x * 42}% ${50 - y * 42}%, #f4f4f4, #8a8a8a 45%, #2a2a2a 95%)` }}
      >
        <span className="ring" />
        <span className="dot" style={{ left: `${50 + x * 50}%`, top: `${50 - y * 50}%` }} />
      </div>
      <p className="small soft">
        Drag the dot. Light from <b>{words}</b>
        {dir[2] < 0 && <>, <b>behind</b> the subject</>}.
      </p>
    </div>
  )
}

const MAX = (130 / 180) * Math.PI
