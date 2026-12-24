import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { href } from '../../app/router'
import { clearFit, loadFit, saveFit } from '../../lib/db'
import type { Vec2 } from '../../lib/math/vec'
import { clearSpot, numberTag, paintLine } from '../../lib/paintLines'
import type { Request, Result, Turn } from '../../lib/pen/engine'
import { arrowPath, INK, linesOf, PAPER, paintWash, ribbon, zoneSheet } from '../../lib/pen/paint'
import { APPROACHES, clock, inkWarning, stagesFor, timePlan, type Approach, type Kind, type Order, type Stage, type TimeBox } from '../../lib/pen/plan'
import { usePlan } from '../../lib/pen/usePlan'
import { patchAt, treatmentOf, TREATMENTS, type Treatment, type ZoneCount } from '../../lib/pen/zones'
import { makeCanvas } from '../../lib/photos/image'
import { usePhoto } from '../../lib/photos/usePhoto'
import { useSettings } from '../../lib/settings'
import { useWakeLock } from '../../lib/wakeLock'
import { Button, Segmented, Slider, Stepper, Toggle } from '../../ui/controls'
import { PhotoChooser } from '../../ui/PhotoChooser'
import { PhotoCredit } from '../../ui/PhotoCredit'
import { PhotoStage, type PhotoStageHandle, type StagePointer, type View } from '../../ui/PhotoStage'
import { TimeBar, TimeLeft } from '../../ui/TimeBar'
import { useSessionClock } from '../../ui/useSessionClock'
import { Workspace } from '../../ui/Workspace'
import { PatternChip } from './parts'

type Tab = 'zones' | 'direction' | 'drawing'
const TABS: readonly { value: Tab; label: string }[] = [
  { value: 'zones', label: 'Zones' },
  { value: 'direction', label: 'Direction' },
  { value: 'drawing', label: 'Drawing' },
]
const KINDS: readonly { value: Kind; label: string }[] = [
  { value: 'face', label: 'Head' },
  { value: 'building', label: 'Building' },
  { value: 'other', label: 'Other' },
]
const TIMES: readonly { value: TimeBox; label: string }[] = [
  { value: 0, label: 'All' },
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 3, label: '3' },
  { value: 5, label: '5' },
]

/** What the user decided for one photo. Kept on the device. */
interface Saved {
  count: ZoneCount
  cuts: number[] | null
  treatments: Treatment[] | null
  kind: Kind | null
  turns: Turn[]
  /** Leave the sky white above buildings. */
  sky: boolean
}
const FRESH: Saved = { count: 4, cuts: null, treatments: null, kind: null, turns: [], sky: true }
/** Finished layers are drawn at this many pixels per plan pixel, so they stay sharp when zoomed. */
const DETAIL = 2

export function PenPhoto() {
  const p = usePhoto('pen')
  const { photo, img } = p
  const { pen } = useSettings()
  const [choosing, setChoosing] = useState(false)
  const [tab, setTab] = useState<Tab>('zones')
  const [saved, setSaved] = useState<Saved | null>(null)
  const [approach, setApproach] = useState<Approach>('hatch')
  const [order, setOrder] = useState<Order>('paint-first')
  const [time, setTime] = useState<TimeBox>(0)
  const [step, setStep] = useState(0)
  const [through, setThrough] = useState(0)
  const [whole, setWhole] = useState(false)
  const [running, setRunning] = useState(false)
  const [peek, setPeek] = useState(false)
  const stage = useRef<PhotoStageHandle>(null)
  const drag = useRef<{ from: Vec2; to: Vec2; area: HTMLCanvasElement } | null>(null)
  const id = photo?.id

  useEffect(() => {
    setSaved(null)
    setStep(0)
    setRunning(false)
    if (!id) return
    let live = true
    void loadFit<Saved>('pen', id).then((s) => live && setSaved({ ...FRESH, ...s }))
    return () => {
      live = false
    }
  }, [id])

  const request = useMemo((): Request | null => (saved ? { ...saved, nib: { thin: pen.thin, thick: pen.thick }, time } : null), [saved, pen.thin, pen.thick, time])
  const { result, head, busy, error } = usePlan(id, img, photo?.subject ?? null, request)

  const change = useCallback(
    (c: Partial<Saved>) => {
      const next = { ...(saved ?? FRESH), ...c }
      setSaved(next)
      if (id) void saveFit('pen', id, next)
    },
    [id, saved],
  )

  const ink = pen.waterproof && order !== 'paint-first' ? 'ink-first' : order
  const stages = useMemo(() => (result ? stagesFor(approach, ink, result.treatments, result.kind, time) : []), [result, approach, ink, time])
  const at = Math.min(step, Math.max(0, stages.length - 1))
  const sheet = useLinework(result, stages, at, approach === 'wash' && ink === 'bleed', tab === 'drawing', stage)
  const plan = useMemo(() => (result && tab === 'zones' ? zoneSheet(result.zones, result.treatments, DETAIL) : null), [result, tab])

  const toPlan = (v: View) => (img && result ? (img.naturalWidth * v.scale) / result.zones.width : 1)

  const base = (ctx: CanvasRenderingContext2D, v: View) => {
    if (!img) return
    const [w, h] = [img.naturalWidth * v.scale, img.naturalHeight * v.scale]
    ctx.drawImage(img, v.x, v.y, w, h)
    const layer = running && !peek ? null : tab === 'zones' ? plan : tab === 'drawing' ? sheet : null
    if (!layer) return
    ctx.globalAlpha = 1 - through
    ctx.fillStyle = PAPER
    ctx.fillRect(v.x, v.y, w, h)
    ctx.globalAlpha = 1
    ctx.drawImage(layer, v.x, v.y, w, h)
  }

  const paint = (ctx: CanvasRenderingContext2D, v: View) => {
    if (!result || !img || (running && !peek)) return
    const k = toPlan(v)
    const on = (q: Vec2): Vec2 => [v.x + q[0] * k, v.y + q[1] * k]
    if (tab === 'direction') {
      const d = drag.current
      if (d) {
        ctx.globalAlpha = 0.5
        ctx.drawImage(d.area, v.x, v.y, img.naturalWidth * v.scale, img.naturalHeight * v.scale)
        ctx.globalAlpha = 1
      }
      const every = v.width < 500 ? 50 : 66
      for (let y = v.y + every / 2; y < v.y + result.zones.height * k; y += every)
        for (let x = v.x + every / 2; x < v.x + result.zones.width * k; x += every) {
          if (x < 0 || y < 0 || x > v.width || y > v.height) continue
          const [px, py] = [(x - v.x) / k, (y - v.y) / k]
          const label = result.zones.labels[Math.floor(py) * result.zones.width + Math.floor(px)]
          if (label === undefined || result.treatments[label] === 'white') continue
          arrow(ctx, arrowPath(result.field, px, py, (every * 0.33) / k).map(on), 2.2)
        }
      if (d) arrow(ctx, [v.toScreen(d.from), v.toScreen(d.to)], 5)
    }
    if (tab !== 'drawing')
      for (const z of result.zones.zones)
        z.patches.slice(0, 6).forEach((s, i) => {
          if (i === 0 || s.room * k > 17) numberTag(ctx, clearSpot(on([s.at[0] + 0.5, s.at[1] + 0.5]), v, result.zones, k), String(z.number))
        })
  }

  const onDown = (e: StagePointer): boolean => {
    if (tab !== 'direction' || !result || !img || running) return false
    const { zones } = result
    const k = zones.width / img.naturalWidth
    const [x, y] = [e.image[0] * k, e.image[1] * k]
    if (x < 0 || y < 0 || x >= zones.width || y >= zones.height) return false
    const label = zones.labels[Math.floor(y) * zones.width + Math.floor(x)]
    const mask = whole ? zones.labels.map((l) => (l === label ? 1 : 0)) : patchAt(zones, x, y)
    drag.current = { from: e.image, to: e.image, area: tint(mask, zones.width, zones.height) }
    stage.current?.redraw()
    return true
  }
  const onMove = (e: StagePointer) => {
    if (!drag.current) return
    drag.current.to = e.image
    stage.current?.redraw()
  }
  const onUp = (e: StagePointer) => {
    const d = drag.current
    drag.current = null
    stage.current?.redraw()
    if (!d || !img || !saved) return
    const [a, b] = [e.view.toScreen(d.from), e.view.toScreen(d.to)]
    // A tap is not a direction.
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 18) return
    change({ turns: [...saved.turns, { x: d.from[0] / img.naturalWidth, y: d.from[1] / img.naturalHeight, angle: Math.atan2(b[1] - a[1], b[0] - a[0]), whole }] })
  }

  const warning = inkWarning(approach, pen.waterproof)
  const planned = result && time !== 0 ? timePlan(time, approach, result.kind, result.zones, result.treatments) : null
  const chooseApproach = (a: Approach) => {
    setApproach(a)
    setStep(0)
  }

  return (
    <>
      <Workspace
        label="Fude pen"
        stage={
          <>
            {img && (
              <PhotoStage
                handle={stage}
                image={img}
                label={`${photo?.alt ?? 'Photo'}, ${tab === 'zones' ? 'as numbered value zones' : tab === 'direction' ? 'with hatching directions' : `as a pen drawing, ${stages[at]?.title ?? ''}`}`}
                base={base}
                paint={paint}
                onDown={onDown}
                onMove={onMove}
                onUp={onUp}
                cursor={tab === 'direction' ? 'crosshair' : 'default'}
              />
            )}
            {!photo && !p.loading && (
              <div className="stage-msg">
                {p.error && <p className="badge">{p.error}</p>}
                <p>Choose a photo to plan it for the pen.</p>
                <Button kind="primary" icon="photos" onClick={() => setChoosing(true)}>Choose a photo</Button>
              </div>
            )}
            {photo && (p.error ?? error) && <div className="stage-msg"><p className="badge">{p.error ?? error}</p></div>}
            {(p.loading || busy) && !error && !result && <div className="stage-msg"><span className="badge"><span className="spin" /> Planning the drawing…</span></div>}
            {photo && !running && <div className="stage-tools tl"><Button icon="photos" onClick={() => setChoosing(true)}>Photo</Button></div>}
            {photo && !running && <PhotoCredit photo={photo} />}
            {running && planned && <TimedRun key={`${time}${approach}`} steps={planned.steps} minutes={planned.minutes} peek={peek} onPeek={() => setPeek(!peek)} onStop={() => setRunning(false)} />}
          </>
        }
        panel={
          <>
            <div className="row spread">
              <h1>Fude pen</h1>
              <a className="btn ghost" href={href('pen', { view: 'basics' })}>Pen basics</a>
            </div>
            {!photo && <p>The app splits a photo into value zones, suggests how to hatch each one and in which direction, and shows the drawing stage by stage.</p>}
            {photo && !result && !error && <p className="soft">Finding the light and dark shapes…</p>}
            {result && saved && (
              <>
                <Segmented hideLegend legend="View" value={tab} options={TABS} onChange={(t) => { setTab(t); setThrough(0) }} />
                {tab === 'zones' && <ZonePanel result={result} saved={saved} change={change} />}
                {tab === 'direction' && (
                  <>
                    <section className="stack">
                      <Segmented legend="What the strokes follow" value={result.kind} options={head && head.source !== 'none' ? KINDS : KINDS.slice(1)} onChange={(kind) => change({ kind })} />
                      <p>{follows(result, id)}</p>
                      {result.kind === 'face' && head && head.source === 'unsure' && <p className="note strong"><b>? The head fit is a guess.</b> Check it in Loomis: these strokes follow it.</p>}
                      {!result.sure && <p className="note strong"><b>? I’m not sure what this is.</b> If the arrows look wrong, choose another option above or turn the zones yourself.</p>}
                      {!(head && head.source !== 'none') && <p className="soft">No head was found here. If there is one, <a href={href('loomis', { photo: id })}>fit it in Loomis</a> and the strokes can follow it.</p>}
                    </section>
                    <section className="stack">
                      <h2>Turn the strokes</h2>
                      <p>Drag across a zone in the direction you want to hatch it.</p>
                      <Toggle label="Turn every area with that number" checked={whole} onChange={setWhole} />
                      <div className="row">
                        <Button icon="undo" disabled={!saved.turns.length} onClick={() => change({ turns: saved.turns.slice(0, -1) })}>Undo last turn</Button>
                        <Button disabled={!saved.turns.length} onClick={() => change({ turns: [] })}>Use the suggestion</Button>
                      </div>
                    </section>
                  </>
                )}
                {tab === 'drawing' && (
                  <>
                    <section className="stack">
                      <Segmented legend="Approach" value={approach} options={APPROACHES.map((a) => ({ value: a.key, label: a.name }))} onChange={chooseApproach} />
                      <p>{APPROACHES.find((a) => a.key === approach)?.about}</p>
                      {warning && <p className="note strong"><b>!</b> {warning}</p>}
                      {approach === 'wash' && (
                        <Segmented
                          legend="Order"
                          value={ink}
                          options={pen.waterproof ? [{ value: 'paint-first', label: 'Paint first' }, { value: 'ink-first', label: 'Ink first' }] : [{ value: 'paint-first', label: 'Paint first' }, { value: 'bleed', label: 'Let it bleed' }]}
                          onChange={(o: Order) => { setOrder(o); setStep(0) }}
                        />
                      )}
                      {approach === 'wash' && <p className="soft">Washes are shown in gray, for their value. <a href={href('color', { photo: id })}>Mix the colors in Color</a>.</p>}
                    </section>
                    <Segmented legend="Minutes" value={time} options={TIMES} onChange={(t) => { setTime(t); setStep(0) }} />
                    {planned && (
                      <section className="stack">
                        <h2>In {planned.minutes} {planned.minutes === 1 ? 'minute' : 'minutes'}</h2>
                        <ol className="timeline">
                          {planned.steps.map((s) => (
                            <li key={s.from}><span className="num">{clock(s.from)}–{clock(s.to)}</span> <span>{s.text}</span></li>
                          ))}
                        </ol>
                        <p className="note"><b>Skip:</b> {planned.skip.replace(/^Leave out /, '').replace(/^./, (c) => c.toUpperCase())}</p>
                        <Button kind="primary" icon="play" onClick={() => { setPeek(false); setRunning(true) }}>Start {planned.minutes}:00</Button>
                      </section>
                    )}
                    <section className="stack">
                      <Stepper step={at} titles={stages.map((s) => s.title)} onStep={setStep} />
                      <p>{stages[at]?.text}</p>
                    </section>
                  </>
                )}
                {tab !== 'direction' && <Slider label="Photo showing through" min={0} max={1} step={0.05} value={through} show={(v) => `${Math.round(v * 100)}%`} onChange={setThrough} />}
                {tab !== 'drawing' && JSON.stringify(saved) !== JSON.stringify(FRESH) && (
                  <div><Button icon="undo" onClick={() => { setSaved(FRESH); if (id) void clearFit('pen', id) }}>Start this plan over</Button></div>
                )}
              </>
            )}
          </>
        }
      />
      {choosing && <PhotoChooser subject="portraits" onPick={p.open} onClose={() => setChoosing(false)} />}
    </>
  )
}

function follows(r: Result, id: string | undefined) {
  if (r.kind === 'face') return <>Strokes lie flat on the planes of the <a href={href('loomis', { photo: id })}>fitted Loomis head</a> and wrap around it. Hair, clothes and background follow the picture.</>
  if (r.kind === 'building') return r.walls ? `Strokes run along each wall toward its vanishing point, and down the slope of roofs. I found ${r.walls === 1 ? 'one vanishing point' : 'two vanishing points'} from the straight edges.` : 'I found no clear vanishing point, so walls get level strokes. Drag to correct them.'
  return 'Estimated from the picture: strokes run along nearby edges, and slant the easy way where nothing gives a direction.'
}

function ZonePanel({ result, saved, change }: { result: Result; saved: Saved; change: (c: Partial<Saved>) => void }) {
  const { zones, treatments } = result
  const cuts = saved.cuts ?? zones.cuts
  const n = zones.zones.length
  const setCut = (i: number, v: number) => {
    const next = [...cuts]
    next[i] = v
    // Limits push each other along instead of crossing.
    for (let j = i + 1; j < next.length; j++) next[j] = Math.max(next[j] as number, (next[j - 1] as number) + 2)
    for (let j = i - 1; j >= 0; j--) next[j] = Math.min(next[j] as number, (next[j + 1] as number) - 2)
    change({ cuts: next })
  }
  return (
    <>
      <Segmented
        legend="Value zones"
        value={saved.count}
        options={[3, 4, 5].map((v) => ({ value: v as ZoneCount, label: String(v) }))}
        onChange={(count) => change({ count, cuts: null, treatments: null })}
      />
      {result.sky && <Toggle label="Leave the sky white" hint="It joins zone 1, whatever its color. The roofs then stand out by themselves" checked={saved.sky} onChange={(sky) => change({ sky, cuts: null })} />}
      <ol className="zonelist">
        {zones.zones.map((z, i) => (
          <li key={z.number}>
            <span className="n">{z.number}</span>
            <PatternChip treatment={treatments[i] as Treatment} />
            <div>
              <span className="small soft">{i === 0 ? 'Lightest' : i === n - 1 ? 'Darkest' : 'Middle'}, value {z.value} · {z.share < 0.01 ? 'under 1' : Math.round(z.share * 100)}%</span>
              <select className="input" aria-label={`Treatment for zone ${z.number}`} value={treatments[i]} onChange={(e) => change({ treatments: treatments.map((t, j) => (j === i ? (e.target.value as Treatment) : t)) })}>
                {TREATMENTS.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
              </select>
              <p className="small">{treatmentOf(treatments[i] as Treatment).how}</p>
            </div>
          </li>
        ))}
      </ol>
      <details>
        <summary>Move the limits between zones</summary>
        <div className="stack">
          {cuts.map((_, k) => {
            const i = cuts.length - 1 - k
            return <Slider key={i} label={`Zones ${k + 1} and ${k + 2}`} min={3} max={97} value={Math.round(cuts[i] as number)} show={(v) => `value ${(1 + v * 0.09).toFixed(1)}`} onChange={(v) => setCut(i, v)} />
          })}
        </div>
      </details>
    </>
  )
}

/** Clock over the picture. The photo stays in view, since that is what gets drawn. */
function TimedRun({ steps, minutes, peek, onPeek, onStop }: { steps: { from: number; to: number; text: string }[]; minutes: number; peek: boolean; onPeek: () => void; onStop: () => void }) {
  const { practice } = useSettings()
  const { clock: c, act } = useSessionClock({ poseMs: minutes * 60_000, gapMs: 0, count: 1, chime: practice.chime })
  const [now, setNow] = useState(0)
  const done = c.phase === 'done'
  useWakeLock(!done && !c.paused)
  useEffect(() => {
    const t = setInterval(() => setNow(c.elapsed / 1000), 250)
    return () => clearInterval(t)
  }, [c])
  const n = Math.max(0, steps.findIndex((s) => now < s.to))
  return (
    <>
      <div className="pen-run">
        <p className="badge" aria-live="polite">{done ? 'Time. Pen down.' : <><b>{n + 1} of {steps.length}</b> {steps[n]?.text}</>}</p>
        <div className="row">
          {!done && <span className="badge time"><TimeLeft clock={c} /></span>}
          {!done && <Button icon={c.paused ? 'play' : 'pause'} label={c.paused ? 'Go on' : 'Pause'} onClick={() => act((k) => (k.paused ? k.resume() : k.pause()))} />}
          <Button aria-pressed={peek} onClick={onPeek}>{peek ? 'Show the photo' : 'Show the plan'}</Button>
          <Button icon="stop" onClick={onStop}>{done ? 'Close' : 'Stop'}</Button>
        </div>
      </div>
      <TimeBar clock={c} />
    </>
  )
}

/** Draws finished stages at once and lets the current one appear stroke by stroke. */
function useLinework(result: Result | null, stages: Stage[], at: number, bleed: boolean, active: boolean, stage: React.RefObject<PhotoStageHandle | null>): HTMLCanvasElement | null {
  const canvas = useMemo(() => (result ? makeCanvas(result.zones.width * DETAIL, result.zones.height * DETAIL) : null), [result?.zones.width, result?.zones.height]) // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useRef({ result: null as Result | null, at: -1, stages: null as Stage[] | null })
  useEffect(() => {
    if (!result || !canvas || !active) return
    const [, ctx] = canvas
    const before = shown.current
    const next = before.result === result && before.stages === stages && at === before.at + 1
    const still = before.result !== null && !next && before.at === at
    shown.current = { result, at, stages }
    ctx.fillStyle = INK
    const drawn = (n: number) => stages.slice(0, n).flatMap((s) => linesOf(result.lines, s.layers))
    const wash = (s: Stage | undefined, upTo: number) => {
      for (const l of s?.layers ?? []) if (l === 'light' || l === 'deep') paintWash(ctx, l, result.zones, result.treatments, DETAIL, bleed && l === 'light' ? drawn(upTo) : null)
      ctx.fillStyle = INK
    }
    if (!next) {
      ctx.clearRect(0, 0, canvas[0].width, canvas[0].height)
      for (let i = 0; i < at; i++) {
        wash(stages[i], i)
        for (const l of linesOf(result.lines, stages[i]?.layers ?? [])) ribbon(ctx, l, DETAIL)
      }
    }
    wash(stages[at], at)
    const lines = linesOf(result.lines, stages[at]?.layers ?? [])
    const calm = still || matchMedia('(prefers-reduced-motion: reduce)').matches
    let i = 0
    let frame = 0
    const start = performance.now()
    const go = () => {
      const upTo = calm ? lines.length : Math.min(lines.length, Math.ceil(((performance.now() - start + 16) / 1200) * lines.length))
      for (; i < upTo; i++) ribbon(ctx, lines[i] as (typeof lines)[number], DETAIL)
      stage.current?.redraw()
      if (i < lines.length) frame = requestAnimationFrame(go)
    }
    go()
    return () => {
      cancelAnimationFrame(frame)
      // Cut short: the canvas is missing strokes, so the next pass has to start clean.
      if (i < lines.length) shown.current = { result: null, at: -1, stages: null }
    }
  }, [result, canvas, stages, at, bleed, active, stage])
  return result && canvas ? canvas[0] : null
}

function arrow(ctx: CanvasRenderingContext2D, p: Vec2[], width: number) {
  const [a, b] = [p[p.length - 2], p[p.length - 1]]
  if (!a || !b) return
  const t = Math.atan2(b[1] - a[1], b[0] - a[0])
  const r = 5 + width * 2
  const barb = (s: number): Vec2 => [b[0] - Math.cos(t + s) * r, b[1] - Math.sin(t + s) * r]
  paintLine(ctx, p, { width })
  paintLine(ctx, [barb(0.55), b, barb(-0.55)], { width })
}

function tint(mask: Uint8Array, w: number, h: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(w, h)
  const d = ctx.createImageData(w, h)
  for (let i = 0; i < mask.length; i++) if (mask[i]) d.data.set([255, 255, 255, 255], i * 4)
  ctx.putImageData(d, 0, 0)
  return c
}
