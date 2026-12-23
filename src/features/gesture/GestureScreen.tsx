import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { clearFit, loadFit, saveFit } from '../../lib/db'
import { findPoses } from '../../lib/detect/vision'
import { compareLines } from '../../lib/gesture/compare'
import { JOINTS, SIDES, TAPS, figureFromPose, figureFromTaps, moveJoint, type Figure, type Joint } from '../../lib/gesture/figure'
import { gestureNotes } from '../../lib/gesture/notes'
import { paintStart, paintStroke } from '../../lib/gesture/paint'
import { STEP_TITLES, buildGesture, type GestureStep } from '../../lib/gesture/strokes'
import { sampleCurve } from '../../lib/gesture/curve'
import { clamp, dist2, type Vec2 } from '../../lib/math/vec'
import { paintHandles, paintLabels } from '../../lib/paintLines'
import { usePhoto } from '../../lib/photos/usePhoto'
import { Button, Segmented, Slider, Stepper, Toggle } from '../../ui/controls'
import { DrawButton, DrawControls, DrawingLayer, useDrawing } from '../../ui/DrawingLayer'
import { PhotoChooser } from '../../ui/PhotoChooser'
import { PhotoCredit } from '../../ui/PhotoCredit'
import { PhotoStage, type PhotoStageHandle, type StagePointer, type View } from '../../ui/PhotoStage'
import { Workspace } from '../../ui/Workspace'

type Source = 'found' | 'unsure' | 'manual'
interface Work {
  figure: Figure
  /** Lines the user has pulled into place, by stroke id. */
  moved: Record<string, Vec2[]>
  source: Source
}
type Editing = 'off' | 'line' | 'joints'

/** Figures already found, so coming back to a photo is instant. */
const known = new Map<string, Figure[]>()

const JOINT_NAMES: Partial<Record<Joint, string>> = {
  head: 'Head', shoulderL: 'Shoulder', shoulderR: 'Shoulder', elbowL: 'Elbow', elbowR: 'Elbow', wristL: 'Wrist', wristR: 'Wrist',
  handL: 'Hand', handR: 'Hand', hipL: 'Hip', hipR: 'Hip', kneeL: 'Knee', kneeR: 'Knee', ankleL: 'Ankle', ankleR: 'Ankle', toeL: 'Toe', toeR: 'Toe',
}
const MAIN: Joint[] = ['head', 'shoulderL', 'shoulderR', 'hipL', 'hipR', 'kneeL', 'kneeR', 'ankleL', 'ankleR']
const sureness = (f: Figure) => MAIN.reduce((s, j) => s + f.seen[j], 0) / MAIN.length
const sourceOf = (f: Figure): Source => (sureness(f) < 0.68 ? 'unsure' : 'found')

const stepsOf = (w: Work): GestureStep[] => buildGesture(w.figure).map((s) => ({ ...s, strokes: s.strokes.map((k) => (w.moved[k.id] ? { ...k, knots: w.moved[k.id] as Vec2[], seen: 1 } : k)) }))

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export default function GestureScreen() {
  const p = usePhoto('gesture')
  const { photo, img } = p
  const id = photo?.id
  const [choosing, setChoosing] = useState(false)
  const [people, setPeople] = useState<Figure[]>([])
  const [who, setWho] = useState(0)
  const [work, setWork] = useState<Work | null>(null)
  /** Points tapped so far, or null when not placing a figure by hand. */
  const [taps, setTaps] = useState<Vec2[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [step, setStep] = useState(0)
  const [editing, setEditing] = useState<Editing>('off')
  const [tryFirst, setTryFirst] = useState(false)
  /** The furthest step whose answer has been shown in "Try first" mode. */
  const [shown, setShown] = useState(-1)
  const [labels, setLabels] = useState(true)
  const [gray, setGray] = useState(false)
  const [dim, setDim] = useState(0.25)
  const [size, setSize] = useState(9)
  const stage = useRef<PhotoStageHandle>(null)
  const grab = useRef<{ stroke?: string; index: number; joint?: Joint } | null>(null)
  const clock = useRef(0)
  const start = useRef(0)
  const drawing = useDrawing()
  /** Marks made before this step belong to earlier lines. */
  const before = useRef(0)

  const steps = useMemo(() => (work ? stepsOf(work) : null), [work])
  const notes = useMemo(() => (work && steps ? gestureNotes(work.figure, steps) : null), [work, steps])
  const current = steps?.[step]
  const hidden = tryFirst && shown < step
  const lengths = useMemo(() => (current ? current.strokes.map((s) => 450 + 450 * Math.min(2, s.weight)) : []), [current?.id, work?.figure]) // eslint-disable-line react-hooks/exhaustive-deps

  const play = useCallback(() => {
    cancelAnimationFrame(clock.current)
    if (calm()) {
      start.current = -1e9
      stage.current?.redraw()
      return
    }
    start.current = performance.now()
    const tick = () => {
      stage.current?.redraw()
      if (performance.now() - start.current < 6000) clock.current = requestAnimationFrame(tick)
    }
    tick()
  }, [])
  useEffect(() => () => cancelAnimationFrame(clock.current), [])
  // A new line draws itself; moving a point must not restart it.
  useEffect(() => {
    if (id && work && !hidden && editing === 'off') play()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- replays only for a new line or figure
  }, [id, step, hidden, who, work === null, play])

  const go = (n: number) => {
    before.current = drawing.marks.length
    setStep(clamp(n, 0, STEP_TITLES.length - 1))
  }

  useEffect(() => {
    if (!img || !id) return
    let live = true
    setWork(null)
    setPeople([])
    setWho(0)
    setTaps(null)
    setFailed(false)
    setEditing('off')
    setStep(0)
    setShown(-1)
    drawing.clear()
    before.current = 0
    void (async () => {
      const saved = await loadFit<Work>('gesture', id)
      if (saved && live) setWork(saved)
      try {
        const found = known.get(id) ?? (await findPoses(img)).map(figureFromPose)
        known.set(id, found)
        if (!live) return
        setPeople(found)
        const first = found[0]
        if (saved) return
        if (first) setWork({ figure: first, moved: {}, source: sourceOf(first) })
        else setTaps([])
      } catch {
        if (!live) return
        setFailed(true)
        if (!saved) setTaps([])
      }
    })()
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new photo is the only reason to look again
  }, [img, id])

  const zoomTo = useCallback((f: Figure, w: number, h: number) => {
    const xs = JOINTS.map((j) => f.joints[j][0])
    const ys = JOINTS.map((j) => f.joints[j][1])
    const m = f.headSize * 0.9
    const [x0, y0] = [Math.max(0, Math.min(...xs) - m), Math.max(0, Math.min(...ys) - m)]
    const [x1, y1] = [Math.min(w, Math.max(...xs) + m), Math.min(h, Math.max(...ys) + m)]
    stage.current?.focus({ x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) })
  }, [])
  // Bring each figure up to size once, then leave the zoom to the user.
  useEffect(() => {
    if (work && img) zoomTo(work.figure, img.naturalWidth, img.naturalHeight)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only for a new figure
  }, [id, who, work === null, img, zoomTo])

  const keep = (w: Work) => {
    setWork(w)
    if (id) void saveFit('gesture', id, w)
  }
  const reset = () => {
    if (id) void clearFit('gesture', id)
    const f = people[who]
    setEditing('off')
    if (f) setWork({ figure: f, moved: {}, source: sourceOf(f) })
    else {
      setWork(null)
      setTaps([])
    }
  }
  const nextPerson = () => {
    const n = (who + 1) % people.length
    const f = people[n]
    if (!f) return
    if (id) void clearFit('gesture', id)
    setWho(n)
    setStep(0)
    setShown(-1)
    setWork({ figure: f, moved: {}, source: sourceOf(f) })
  }
  const place = () => {
    setWork(null)
    setEditing('off')
    drawing.setOn(false)
    setTaps([])
  }

  const outside = (q: Vec2) => {
    const [w, h] = [img?.naturalWidth ?? 1, img?.naturalHeight ?? 1]
    const m = Math.max(w, h) * 0.03
    return q[0] < -m || q[1] < -m || q[0] > w + m || q[1] > h + m
  }
  /** Lines the photo cuts off are left out: the detector only imagines them. */
  const cropped = (s: { knots: Vec2[] }) => s.knots.filter(outside).length > s.knots.length / 3

  const paint = (ctx: CanvasRenderingContext2D, v: View) => {
    if (dim > 0 && img) {
      ctx.fillStyle = `rgba(40,40,40,${dim})`
      ctx.fillRect(v.x, v.y, img.naturalWidth * v.scale, img.naturalHeight * v.scale)
    }
    if (taps) {
      const names = ['Head', 'Shoulder', 'Shoulder', 'Hip', 'Hip', 'Hand', 'Hand', 'Foot', 'Foot']
      paintHandles(ctx, taps.map((t, i) => ({ at: v.toScreen(t), name: names[i] ?? '' })), v.width)
      return
    }
    if (!work || !steps || !current) return
    // Line weight follows the figure, within reason, so a small figure isn't buried.
    const big = size * clamp((work.figure.headSize * v.scale) / 62, 0.55, 1.6)
    steps.slice(0, step).forEach((s) => s.strokes.forEach((k) => cropped(k) || paintStroke(ctx, k, v.toScreen, { size: big, past: true })))
    if (hidden) return
    let t = performance.now() - start.current
    const drawn = current.strokes.filter((k) => !cropped(k))
    let done = true
    drawn.forEach((k, i) => {
      const long = lengths[i] ?? 900
      const x = editing === 'off' ? clamp(t / long, 0, 1) : 1
      if (x < 1) done = false
      // Slow at the start and end, the way a real line is made.
      if (x > 0) paintStroke(ctx, k, v.toScreen, { size: big, progress: x * x * (3 - 2 * x) })
      if (x > 0 && editing === 'off') paintStart(ctx, k, v.toScreen, i + 1)
      t -= long + 160
    })
    if (labels && done && editing === 'off')
      paintLabels(ctx, drawn.map((k) => {
        const pts = sampleCurve(k.knots, k.kind, 9)
        const i = k.kind === 'open' ? 5 : 3
        const [q, n] = [v.toScreen(pts[i] as Vec2), v.toScreen(pts[i + 1] as Vec2)]
        return { text: k.seen < 0.5 ? `${k.name}, hidden: a guess` : k.name, x: q[0], y: q[1], beside: Math.abs(n[1] - q[1]) > Math.abs(n[0] - q[0]) }
      }), v.width, v.height, v.width < 500 ? 12 : 14)
    if (editing === 'line') paintHandles(ctx, drawn.flatMap((k) => k.knots.map((q) => ({ at: v.toScreen(q), name: '' }))), v.width, 8)
    if (editing === 'joints') paintHandles(ctx, movable().map((j) => ({ at: jointAt(j, v), name: JOINT_NAMES[j] ?? '' })), v.width, 8)
  }
  const jointAt = (j: Joint, v: View): Vec2 => v.toScreen([work!.figure.joints[j][0], work!.figure.joints[j][1]])
  const movable = (): Joint[] => JOINTS.filter((j) => JOINT_NAMES[j] && work && !outside([work.figure.joints[j][0], work.figure.joints[j][1]]))

  const onDown = (e: StagePointer): boolean => {
    if (taps) {
      // Placed on release, so a second finger can still zoom.
      grab.current = { index: -1 }
      return true
    }
    if (editing === 'off' || !work || !current) return false
    const spots = editing === 'joints'
      ? movable().map((j) => ({ index: 0, joint: j, at: jointAt(j, e.view) }))
      : current.strokes.filter((k) => !cropped(k)).flatMap((k) => k.knots.map((q, index) => ({ index, stroke: k.id, at: e.view.toScreen(q) })))
    const hit = spots.map((s) => ({ s, d: dist2(s.at, e.screen) })).sort((a, b) => a.d - b.d)[0]
    if (!hit || hit.d > 32) return false
    grab.current = hit.s
    return true
  }
  const onMove = (e: StagePointer) => {
    const g = grab.current
    if (!g || g.index < 0 || !work || !steps) return
    if (g.joint) {
      const figure = moveJoint(work.figure, g.joint, e.image)
      // Lines that depend on this joint are rebuilt; the rest keep the user's own shape.
      const old = new Map(buildGesture(work.figure).flatMap((s) => s.strokes).map((s) => [s.id, JSON.stringify(s.knots)]))
      const fresh = buildGesture(figure).flatMap((s) => s.strokes)
      const moved = Object.fromEntries(Object.entries(work.moved).filter(([k]) => fresh.some((s) => s.id === k && JSON.stringify(s.knots) === old.get(k))))
      keep({ figure, moved, source: 'manual' })
    } else if (g.stroke) {
      const knots = steps.flatMap((s) => s.strokes).find((s) => s.id === g.stroke)?.knots
      if (knots) keep({ ...work, moved: { ...work.moved, [g.stroke]: knots.map((q, i) => (i === g.index ? e.image : q)) }, source: 'manual' })
    }
  }
  const onUp = (e: StagePointer) => {
    const g = grab.current
    grab.current = null
    if (!taps || !g || g.index !== -1) return
    const next = [...taps, e.image]
    if (next.length < TAPS.length) return setTaps(next)
    setTaps(null)
    setStep(0)
    setShown(-1)
    setEditing('joints')
    keep({ figure: figureFromTaps(next), moved: {}, source: 'manual' })
  }

  const mine = drawing.marks.slice(before.current)
  const result = useMemo(
    () => (tryFirst && !hidden && current && work ? compareLines(mine.map((m) => m.points.map((q): Vec2 => [q[0], q[1]])), current.strokes, work.figure.headSize) : null),
    [tryFirst, hidden, current, work, drawing.marks], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const looking = p.loading || (img !== null && !work && !taps)
  const missing = current?.strokes.filter(cropped) ?? []
  const guessed = current?.strokes.some((k) => k.seen < 0.5 && !cropped(k))
  const legless = SIDES.every((s) => work && outside([work.figure.joints[`ankle${s}`][0], work.figure.joints[`ankle${s}`][1]]))

  return (
    <>
      <Workspace
        label="Gesture"
        tools={photo && work ? <DrawButton drawing={drawing} /> : undefined}
        stage={
          <>
            {img && (
              <div className="fill" style={{ filter: gray ? 'grayscale(1)' : undefined }}>
                <PhotoStage handle={stage} image={img} label={`${photo?.alt ?? 'Photo'}. ${notes?.[step] ?? ''}`} paint={paint} onDown={onDown} onMove={onMove} onUp={onUp} onView={drawing.follow} cursor={taps ? 'crosshair' : undefined} />
              </div>
            )}
            <DrawingLayer drawing={drawing} />
            {!photo && !p.loading && (
              <div className="stage-msg">
                {p.error && <p className="badge">{p.error}</p>}
                <p>Load a photo of a whole figure to see its gesture.</p>
                <Button kind="primary" icon="photos" onClick={() => setChoosing(true)}>Choose a photo</Button>
              </div>
            )}
            {photo && p.error && <div className="stage-msg"><p className="badge">{p.error}</p></div>}
            {looking && !p.error && <div className="stage-msg"><span className="badge"><span className="spin" /> Looking for the figure…</span></div>}
            {photo && <div className="stage-tools tl"><Button icon="photos" onClick={() => setChoosing(true)}>Photo</Button></div>}
            {taps && <div className="ask"><span className="badge">{taps.length + 1} of {TAPS.length}: {TAPS[taps.length]?.ask}</span></div>}
            {photo && <PhotoCredit photo={photo} />}
          </>
        }
        panel={
          <>
            <h1>Gesture</h1>
            {!photo && (
              <>
                <p>The app finds the pose and gives you its lines one at a time, from the line of action to the hands and feet, each with what to look for.</p>
                <p>Pick a figure whose whole body shows. Draw along on paper.</p>
              </>
            )}
            {taps && (
              <section className="stack">
                <p className="note strong">
                  {people.length === 0 && <><b>No figure found{failed ? ': the detector could not start' : ''}.</b> </>}
                  Nine taps place the figure: head, shoulders, hips, hands and feet. The app guesses the elbows and knees, and you can move everything afterwards.
                </p>
                <p aria-live="polite"><b>{taps.length + 1} of {TAPS.length}.</b> {TAPS[taps.length]?.ask}.</p>
                <div className="row">
                  <Button icon="undo" disabled={!taps.length} onClick={() => setTaps(taps.slice(0, -1))}>Last tap</Button>
                  {people.length > 0 && <Button onClick={() => { setTaps(null); reset() }}>Use the app’s figure</Button>}
                </div>
              </section>
            )}
            {work && steps && notes && current && (
              <>
                {work.source === 'unsure' && (
                  <p className="note strong"><b>? This figure is partly a guess.</b> Parts of the body are hidden or hard to read. Broken lines show the least certain ones. Move them, or place the figure yourself.</p>
                )}
                {legless && step === 0 && <p className="note">The legs run out of the photo, so their lines are left out.</p>}
                <Stepper step={step} titles={STEP_TITLES} onStep={go} />
                <section className="stack">
                  <p className="lead">{hidden ? tryNote(step) : notes[step]}</p>
                  {!hidden && missing.length > 0 && <p className="note">Outside the photo: {[...new Set(missing.map((m) => m.name.toLowerCase()))].join(', ')}.</p>}
                  {!hidden && guessed && <p className="note">The broken line is hidden behind the body, so it is a guess.</p>}
                  {hidden ? (
                    <div className="row">
                      <Button kind="primary" disabled={mine.length === 0} onClick={() => setShown(step)}>Compare</Button>
                      <Button onClick={() => setShown(step)}>Just show me</Button>
                    </div>
                  ) : (
                    <div className="row">
                      <Button icon="play" onClick={play}>Draw it again</Button>
                      {people.length > 1 && <Button onClick={nextPerson}>Another person ({who + 1} of {people.length})</Button>}
                    </div>
                  )}
                  {result && <p className="note strong" aria-live="polite"><b>Compared:</b> {result.text}</p>}
                </section>
                <section className="stack">
                  <Toggle label="Try first" hint="Hides each line until you have drawn your own on the picture, then compares them" checked={tryFirst} onChange={(on) => { setTryFirst(on); setShown(step - 1); before.current = drawing.marks.length; drawing.setOn(on); if (on) setEditing('off') }} />
                  <Segmented legend="Move points" value={editing} options={[{ value: 'off', label: 'Off' }, { value: 'line', label: 'This line' }, { value: 'joints', label: 'Joints' }]} onChange={(e) => { setEditing(e); if (e !== 'off') { drawing.setOn(false); if (hidden) setShown(step) } }} />
                  {editing !== 'off' && <p className="small soft">{editing === 'line' ? 'Drag a dot to bend this line. It stays smooth.' : 'Drag a joint and every line that uses it is redrawn. After placing by tapping, check the elbows and knees first: they are guesses.'}</p>}
                  <div className="row">
                    {work.source === 'manual' && <Button icon="undo" onClick={reset}>Undo my changes</Button>}
                    <Button icon="hand" onClick={place}>Place the figure by tapping</Button>
                    <Button onClick={() => stage.current?.focus(null)}>Whole photo</Button>
                  </div>
                </section>
                <section>
                  <Toggle label="Names on the lines" checked={labels} onChange={setLabels} />
                  <Toggle label="Photo in gray" checked={gray} onChange={setGray} />
                  <Slider label="Dim the photo" min={0} max={0.85} step={0.05} value={dim} show={(v) => `${Math.round(v * 100)}%`} onChange={setDim} />
                  <Slider label="Line weight" min={4} max={16} value={size} onChange={setSize} />
                </section>
                <DrawControls drawing={drawing} />
              </>
            )}
          </>
        }
      />
      {choosing && <PhotoChooser subject="gesture" onPick={p.open} onClose={() => setChoosing(false)} />}
    </>
  )
}

/** What to try, without giving the answer away. */
const TRY = [
  'Draw one line that sums up the whole pose, from the head to the end of the longest sweep.',
  'Draw the egg of the head, leaning the way it leans.',
  'Draw the spine from the base of the skull to the pelvis, then the egg of the ribcage on it.',
  'Draw the pelvis as a tipped bowl.',
  'Draw one straight through the shoulders and one through the hips.',
  'Decide which leg carries the weight, and draw it as one sweep.',
  'Draw the other leg.',
  'Draw each arm as one sweep from the shoulder to the wrist.',
  'Block in the hands and feet as wedges.',
]
const tryNote = (step: number) => TRY[step] ?? ''
