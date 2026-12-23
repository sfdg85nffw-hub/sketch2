import { useMemo, useRef, useState } from 'react'
import { href } from '../../app/router'
import { readSheet, sheetFor, warp, type Quad, type Sheet as SwatchSheet } from '../../lib/color/calibrate'
import { nameColor } from '../../lib/color/naming'
import { STRENGTHS } from '../../lib/color/paints'
import { DILUTED_STEP } from '../../lib/color/recipes'
import { hexToRgb } from '../../lib/color/space'
import { clearCalibration, saveCalibration, useCalibration } from '../../lib/color/useCalibration'
import type { CalibrationRecord } from '../../lib/db'
import { dist2, type Vec2 } from '../../lib/math/vec'
import { paintHandles, paintLine } from '../../lib/paintLines'
import { imagePixels, loadImage, normalizeUpload } from '../../lib/photos/image'
import { useSettings } from '../../lib/settings'
import { Button, Stepper } from '../../ui/controls'
import { PhotoStage, type StagePointer, type View } from '../../ui/PhotoStage'
import { Swatch } from './parts'

const STEPS = ['Paint the swatches', 'Photograph them', 'Line up the grid', 'Check and save'] as const

/** Paint numbered swatches, photograph them, and the app's guesses are replaced by the real paints. */
export function Calibrate() {
  const { box } = useSettings()
  const saved = useCalibration()
  const sheet = useMemo(() => sheetFor(box), [box])
  const [step, setStep] = useState(0)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [quad, setQuad] = useState<Quad | null>(null)
  const [paper, setPaper] = useState<Vec2 | null>(null)
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const camera = useRef<HTMLInputElement>(null)
  const files = useRef<HTMLInputElement>(null)
  const grab = useRef<number | null>(null)

  const px = useMemo(() => (img ? imagePixels(img, 2000) : null), [img])
  const reading = useMemo(() => {
    if (!px || !img || !quad || !paper || step !== 3) return null
    const k = px.width / img.naturalWidth
    return readSheet(px, sheet, quad.map((q) => [q[0] * k, q[1] * k]) as unknown as Quad, [paper[0] * k, paper[1] * k])
  }, [px, img, quad, paper, sheet, step])

  const load = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      const { blob } = await normalizeUpload(file)
      const image = await loadImage(URL.createObjectURL(blob))
      const [w, h] = [image.naturalWidth, image.naturalHeight]
      setImg(image)
      setQuad([[w * 0.12, h * 0.14], [w * 0.88, h * 0.14], [w * 0.88, h * 0.86], [w * 0.12, h * 0.86]])
      setPaper([w * 0.5, h * 0.06])
      setSkip(new Set())
      setStep(2)
    } catch {
      setError('This file could not be read as a photo. Try a JPEG or PNG.')
    }
  }

  const NAMES = ['Top left', 'Top right', 'Bottom right', 'Bottom left', 'Bare paper']
  const points = quad && paper ? [...quad, paper] : []
  const paint = (ctx: CanvasRenderingContext2D, v: View) => {
    if (!quad || !paper) return
    const at = warp(quad)
    const line = (a: Vec2, b: Vec2, width: number) => paintLine(ctx, [v.toScreen(a), v.toScreen(b)], { width })
    for (let i = 0; i <= sheet.columns; i++) line(at(i / sheet.columns, 0), at(i / sheet.columns, 1), i % sheet.columns ? 0.8 : 2)
    for (let j = 0; j <= sheet.rows; j++) line(at(0, j / sheet.rows), at(1, j / sheet.rows), j % 2 ? 0.8 : 2)
    ctx.save()
    ctx.font = "600 13px 'Atkinson Hyperlegible Next Variable', system-ui, sans-serif"
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const c of sheet.cells) {
      const [x, y] = v.toScreen(at(c.u, c.v))
      ctx.strokeStyle = '#101010'
      ctx.lineWidth = 3
      const t = `${c.pan.number}${c.kind === 'full' ? '' : ' d'}`
      ctx.strokeText(t, x, y)
      ctx.fillStyle = '#fff'
      ctx.fillText(t, x, y)
    }
    ctx.restore()
    paintHandles(ctx, points.map((p, i) => ({ at: v.toScreen(p), name: NAMES[i] ?? '' })), v.width)
  }
  const down = (e: StagePointer) => {
    const hit = points.map((p, i) => ({ i, d: dist2(e.view.toScreen(p), e.screen) })).sort((a, b) => a.d - b.d)[0]
    if (!hit || hit.d > 40) return false
    grab.current = hit.i
    return true
  }
  const drag = (e: StagePointer) => {
    const i = grab.current
    if (i === null || !quad) return
    if (i === 4) setPaper(e.image)
    else setQuad(quad.map((q, n) => (n === i ? e.image : q)) as unknown as Quad)
  }

  const keyOf = (r: { cell: { pan: { number: number }; kind: string } }) => `${r.cell.pan.number}-${r.cell.kind}`
  const good = reading?.readings.filter((r) => !r.problem && !skip.has(keyOf(r))) ?? []
  const save = async () => {
    // Start from what was measured before, so one bad square doesn't lose an old good one.
    const paints: CalibrationRecord['paints'] = { ...saved?.paints }
    for (const r of good.filter((g) => g.cell.kind === 'full')) {
      const diluted = good.find((g) => g.cell.kind === 'diluted' && g.cell.pan.number === r.cell.pan.number)?.hex
      paints[r.cell.pan.paint] = { full: r.hex, ...(diluted ? { diluted } : {}) }
    }
    try {
      await saveCalibration(paints)
      setDone(true)
    } catch {
      setError('This browser would not store the result. Private windows often refuse.')
    }
  }

  return (
    <div className="page">
      <div className="inner">
        <div className="row"><a className="btn" href={href('color')}>← Color</a><a className="btn" href={href('color', { view: 'box' })}>My box</a></div>
        <section>
          <h1>Calibrate my paints</h1>
          <p>
            {saved ? <><b>✓ {Object.keys(saved.paints).length} paints measured</b> on {new Date(saved.at).toLocaleDateString()}. Do it again whenever you change paper or paints.</> : <>The app starts with <b>estimated</b> paint colors. Painted swatches replace them with your own, and recipes get closer.</>}
          </p>
          {saved && <div><Button icon="trash" onClick={() => void clearCalibration()}>Go back to the estimates</Button></div>}
        </section>
        <Stepper step={step} titles={STEPS} onStep={(n) => { if (n < 2 || img) { setDone(false); setStep(n) } else setError('Add a photo of your swatches first.') }} />
        {error && <p className="note strong" role="alert">{error}</p>}

        {step === 0 && (
          <section>
            <ol className="how">
              <li>On your usual white paper, rule a grid of {sheet.columns} by {sheet.rows} squares, each about 2 cm. Leave a little bare paper between the squares and a strip above them.</li>
              <li>Write the pan numbers beside the squares, as below. The first row of each pair is full strength, the second is diluted.</li>
              <li><b>Full strength:</b> a loaded, barely damp brush, straight from the pan.</li>
              <li><b>Diluted:</b> {STRENGTHS[DILUTED_STEP]?.name.toLowerCase()}, which {STRENGTHS[DILUTED_STEP]?.how}. Mix a small puddle and lay it flat.</li>
              <li>Let everything dry completely. Watercolor dries lighter.</li>
            </ol>
            <SheetPlan sheet={sheet} />
          </section>
        )}
        {step === 1 && (
          <section>
            <ol className="how">
              <li>Use daylight, away from direct sun and from colored walls. No flash.</li>
              <li>Hold the camera flat above the page, with some bare paper in the picture.</li>
              <li>Keep your shadow off it.</li>
            </ol>
            <div className="row">
              <Button kind="primary" onClick={() => camera.current?.click()}>Take a photo</Button>
              <Button icon="photos" onClick={() => files.current?.click()}>Choose a photo</Button>
            </div>
            <input ref={camera} hidden type="file" accept="image/*" capture="environment" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = '' }} />
            <input ref={files} hidden type="file" accept="image/*" data-testid="swatch-file" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = '' }} />
          </section>
        )}
        {step === 2 && img && (
          <section>
            <p>Drag the four corners to the outside corners of your grid, so each number sits in the middle of its square (“d” is diluted). Put <b>Bare paper</b> on clean white paper: it tells the app the color of the light.</p>
            <div className="calib-stage">
              <PhotoStage image={img} label="Your swatches with a grid to line up" paint={paint} onDown={down} onMove={drag} onUp={() => (grab.current = null)} />
            </div>
            <div className="row"><Button kind="primary" onClick={() => setStep(3)}>Read the colors</Button><Button onClick={() => setStep(1)}>Another photo</Button></div>
          </section>
        )}
        {step === 3 && reading && (
          <section>
            {reading.warnings.map((w) => <p key={w} className="note strong"><b>! </b>{w}</p>)}
            {done ? (
              <div className="note strong stack">
                <p><b>✓ Saved.</b> Recipes now use {new Set(good.map((g) => g.cell.pan.number)).size} of your own paints.</p>
                <div><a className="btn primary" href={href('color')}>Back to Color</a></div>
              </div>
            ) : (
              <>
                <p>Compare with your page. Untick any square that was read wrongly, or go back and move the grid.</p>
                <ul className="readings">
                  {reading.readings.map((r) => {
                    const key = keyOf(r)
                    return (
                      <li key={key}>
                        <label>
                          <input type="checkbox" checked={!r.problem && !skip.has(key)} disabled={r.problem !== null} onChange={(e) => { const s = new Set(skip); if (e.target.checked) s.delete(key); else s.add(key); setSkip(s) }} />
                          <span className="stack tight">
                            <span className="small"><b>{r.cell.pan.number} {r.cell.pan.name}</b>, {r.cell.kind === 'full' ? 'full strength' : 'diluted'}</span>
                            <Swatch color={nameColor(hexToRgb(r.hex))} />
                            {r.problem && <span className="small"><b>✕ {r.problem}</b></span>}
                          </span>
                        </label>
                      </li>
                    )
                  })}
                </ul>
                <div className="row">
                  <Button kind="primary" disabled={!good.some((g) => g.cell.kind === 'full')} onClick={() => void save()}>Save these colors</Button>
                  <Button onClick={() => setStep(2)}>Move the grid</Button>
                </div>
              </>
            )}
          </section>
        )}
      </div>
    </div>
  )
}

function SheetPlan({ sheet }: { sheet: SwatchSheet }) {
  const rows = Array.from({ length: sheet.rows }, (_, r) => sheet.cells.filter((c) => Math.floor(c.v * sheet.rows) === r))
  return (
    <figure className="plan">
      {rows.map((cells, r) => (
        <div key={r} className="planrow">
          <span className="small soft">{r % 2 ? 'Diluted' : 'Full'}</span>
          <div style={{ gridTemplateColumns: `repeat(${sheet.columns}, minmax(0, 1fr))` }}>
            {cells.map((c) => (
              <span key={c.pan.number} className={`square ${c.kind}`} style={{ gridColumn: c.pan.column }} title={c.pan.name}><b>{c.pan.number}</b></span>
            ))}
          </div>
        </div>
      ))}
      <figcaption className="small soft">{sheet.cells.filter((c) => c.kind === 'full').map((c) => `${c.pan.number} ${c.pan.name}`).join(' · ')}</figcaption>
    </figure>
  )
}
