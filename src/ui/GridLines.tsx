import type { GridMode } from '../lib/settings'

/** Thirds are dashed, quarters are solid. White with a dark edge, so they read on any photo. */
export function GridLines({ mode }: { mode: GridMode }) {
  if (mode === 'off') return null
  const n = mode === 'thirds' ? 3 : 4
  const at = Array.from({ length: n - 1 }, (_, i) => ((i + 1) * 100) / n)
  const d = at.map((v) => `M${v} 0V100M0 ${v}H100`).join('')
  const dash = mode === 'thirds' ? '12 7' : undefined
  return (
    <svg className="grid-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="none" stroke="#111" strokeOpacity="0.65" strokeWidth="3.5" vectorEffect="non-scaling-stroke" strokeDasharray={dash} />
      <path d={d} fill="none" stroke="#fff" strokeWidth="1.4" vectorEffect="non-scaling-stroke" strokeDasharray={dash} />
    </svg>
  )
}
