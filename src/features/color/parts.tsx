import type { NamedColor } from '../../lib/color/naming'
import { sentenceCase } from '../../lib/color/naming'
import { rgbToHex, valueOf, hexToRgb } from '../../lib/color/space'
import { placePans, whereIs, type PlacedPan } from '../../lib/color/box'
import { paintOf } from '../../lib/color/paints'
import type { Pan } from '../../lib/settings'
import type { CalibrationRecord } from '../../lib/db'

/** Where a value sits between black and white, as a place and a number, never as a shade alone. */
export function ValueBar({ value }: { value: number }) {
  return (
    <ol className="valuebar" aria-label={`Value ${value} of 10, where 1 is black and 10 is white`}>
      {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
        <li key={n} className={n === value ? 'here' : ''} style={{ background: `hsl(0 0% ${((n - 1) / 9) * 100}%)`, color: n > 5 ? '#000' : '#fff' }} aria-hidden="true">
          {n}
        </li>
      ))}
    </ol>
  )
}

/** A color with its name and value beside it. No swatch in the app appears without them. */
export function Swatch({ color, note, big }: { color: NamedColor; note?: string; big?: boolean }) {
  return (
    <div className={`swatch${big ? ' big' : ''}`}>
      <span className="chip" style={{ background: rgbToHex(color.rgb) }} aria-hidden="true" />
      <span>
        <b>{sentenceCase(color.name)}</b>
        <span className="soft"> value {color.value}{note ? ` · ${note}` : ''}</span>
      </span>
    </div>
  )
}

/** Without "Hue", and with a place to break the one long name on a narrow pan. */
const short = (name: string) => name.replace(/ Hue$/, '').replace('Ultramarine', 'Ultra\u00admarine')

/** The paint box from above, pans numbered. `parts` marks the ones a recipe uses. */
export function BoxDiagram(props: {
  box: readonly (readonly Pan[])[]
  calibration: CalibrationRecord | null
  parts?: ReadonlyMap<number, number>
  selected?: number
  onPick?: (pan: PlacedPan) => void
}) {
  const pans = placePans(props.box)
  const cols = Math.max(1, ...props.box.map((r) => r.length))
  return (
    <div className="boxmap" role={props.onPick ? 'group' : 'img'} aria-label={props.parts ? `Paint box. Used: ${pans.filter((p) => props.parts?.has(p.number)).map((p) => `pan ${p.number}, ${whereIs(p)}`).join('; ')}` : 'Paint box'}>
      {props.box.map((_, r) => (
        <div className="boxrow" key={r} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {pans.filter((p) => p.row === r + 1).map((p) => {
            const hex = props.calibration?.paints[p.paint]?.full ?? paintOf(p.paint)?.full
            const parts = props.parts?.get(p.number)
            const cls = `pan${parts ? ' used' : ''}${props.parts && !parts ? ' idle' : ''}${props.selected === p.number ? ' picked' : ''}`
            const body = (
              <>
                <span className="n">{p.number}</span>
                <span className="paint" style={hex ? { background: hex } : undefined}>
                  <i>{hex ? valueOf(hexToRgb(hex)) : '–'}</i>
                </span>
                <span className="name">{short(p.name)}</span>
                {parts && <span className="parts">{parts} {parts === 1 ? 'part' : 'parts'}</span>}
              </>
            )
            return props.onPick ? (
              <button type="button" key={p.number} className={cls} aria-pressed={props.selected === p.number} aria-label={`Pan ${p.number}, ${p.name}, ${whereIs(p)}`} onClick={() => props.onPick?.(p)}>
                {body}
              </button>
            ) : (
              <div key={p.number} className={cls}>{body}</div>
            )
          })}
        </div>
      ))}
    </div>
  )
}
