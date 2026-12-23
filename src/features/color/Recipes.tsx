import { useMemo, useState } from 'react'
import { href } from '../../app/router'
import { panTitle, whereIs } from '../../lib/color/box'
import { STRENGTHS } from '../../lib/color/paints'
import { alikeIn, findRecipes, fixesFor, isPaper, type Match } from '../../lib/color/recipes'
import type { Rgb } from '../../lib/color/space'
import { useCalibration, usePalette } from '../../lib/color/useCalibration'
import { useSettings } from '../../lib/settings'
import { Segmented } from '../../ui/controls'
import { BoxDiagram, Swatch } from './parts'

const MATCH: Record<Match, { short: string; text: string }> = {
  close: { short: 'close', text: 'Close match' },
  approximate: { short: 'near', text: 'Approximate match' },
  'out of reach': { short: 'far', text: 'Out of reach: this is the nearest your box gets' },
}

/** "Choose paint": up to three recipes from the user's own box, written so no pan has to be recognized by eye. */
export function Recipes({ rgb }: { rgb: Rgb }) {
  const { box, vision } = useSettings()
  const calibration = useCalibration()
  const palette = usePalette()
  const recipes = useMemo(() => findRecipes(rgb, palette), [rgb, palette])
  const [pick, setPick] = useState(0)
  const at = Math.min(pick, recipes.length - 1)
  const r = recipes[at]
  const fixes = useMemo(() => (r ? fixesFor(r, palette) : []), [r, palette])
  const alike = useMemo(() => (r ? alikeIn(r, palette, vision) : []), [r, palette, vision])
  const used = r ? palette.pans.filter((c) => r.parts.some((p) => p.pan.number === c.pan.number)) : []
  const measured = used.length > 0 && used.every((c) => c.measured)
  const strength = r && STRENGTHS[r.strength]

  return (
    <section className="stack recipe" aria-label="Choose paint">
      <h2>Choose paint</h2>
      {isPaper(rgb) && <p className="note strong"><b>Leave the paper white.</b> This is as light as bare paper, so paint around it.</p>}
      {!r || !strength ? (
        <p>None of the pans in your box has a known color yet. <a href={href('color', { view: 'calibrate' })}>Calibrate your paints</a>.</p>
      ) : (
        <>
          {recipes.length > 1 && <Segmented legend="Recipe" hideLegend value={at} options={recipes.map((x, i) => ({ value: i, label: `${i + 1}: ${MATCH[x.match].short}` }))} onChange={setPick} />}
          <ol className="mix">
            {r.parts.map(({ pan, parts }) => (
              <li key={pan.number}>
                <b>{panTitle(pan)}</b> ({whereIs(pan)}){r.parts.length > 1 && <>: <b>{parts} {parts === 1 ? 'part' : 'parts'}</b></>}.
              </li>
            ))}
            <li><b>{strength.name}</b>: {strength.how}.</li>
          </ol>
          <BoxDiagram box={box} calibration={calibration} parts={new Map(r.parts.map((p) => [p.pan.number, p.parts]))} />
          <div className="stack tight">
            <p className="small soft">The mix should dry to:</p>
            <Swatch color={r.result} />
            <p><b>{MATCH[r.match].text}.</b> {r.gap}</p>
          </div>
          {alike.length > 0 && (
            <div className="note strong stack tight">
              <h3>! May look alike to you</h3>
              {alike.map((a) => <p key={a.text}><b>{a.text}</b> {a.apart}</p>)}
            </div>
          )}
          <details open>
            <summary>If the mix goes wrong</summary>
            <ul className="fixes">
              {fixes.map((f) => <li key={f.when}><b>{f.when}:</b> {f.add}.</li>)}
            </ul>
          </details>
          <p className="small soft">
            {measured ? 'Worked out from your own painted swatches.' : <>Paint colors are <b>estimates</b>, not measured from your set. <a href={href('color', { view: 'calibrate' })}>Calibrate your paints</a> to replace them.</>} Test on scrap paper first: every paper and brush differs.
          </p>
        </>
      )}
    </section>
  )
}
