import { updateSettings, useSettings } from '../../lib/settings'
import { Slider, Toggle } from '../../ui/controls'

const mm = (v: number) => `${v.toFixed(1)} mm`

export function PenSettings() {
  const { pen } = useSettings()
  const set = (change: Partial<typeof pen>) => updateSettings({ pen: { ...pen, ...change } })
  return (
    <div className="stack">
      <Slider label="Thinnest line" min={0.1} max={1.2} step={0.1} value={pen.thin} show={mm} onChange={(thin) => set({ thin, thick: Math.max(pen.thick, Number((thin + 0.2).toFixed(1))) })} />
      <Slider label="Thickest line" min={0.5} max={5} step={0.1} value={pen.thick} show={mm} onChange={(thick) => set({ thick, thin: Math.min(pen.thin, Number((thick - 0.2).toFixed(1))) })} />
      <Toggle label="My ink is waterproof" hint="Decides whether a wash can go over the lines" checked={pen.waterproof} onChange={(waterproof) => set({ waterproof })} />
    </div>
  )
}
