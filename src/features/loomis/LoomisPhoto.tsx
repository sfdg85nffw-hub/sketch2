import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { clearFit, loadFit, saveFit } from '../../lib/db'
import { findFace, findPose, headCrop } from '../../lib/detect/vision'
import { buildConstruction, restingBody } from '../../lib/loomis/construction'
import { fitHead, startingFit, type HeadFit } from '../../lib/loomis/fit'
import { headNotes } from '../../lib/loomis/notes'
import { paintHead } from '../../lib/loomis/paint'
import { projectHead } from '../../lib/loomis/project'
import { STEPS } from '../../lib/loomis/steps'
import { RAD, apply, clamp, poseMatrix, type Pose, type Vec2 } from '../../lib/math/vec'
import { paintHandles } from '../../lib/paintLines'
import { usePhoto } from '../../lib/photos/usePhoto'
import { Button, Slider, Stepper, Toggle } from '../../ui/controls'
import { DrawButton, DrawControls, DrawingLayer, useDrawing } from '../../ui/DrawingLayer'
import { PhotoChooser } from '../../ui/PhotoChooser'
import { PhotoCredit } from '../../ui/PhotoCredit'
import { PhotoStage, type PhotoStageHandle, type StagePointer, type View } from '../../ui/PhotoStage'
import { Workspace } from '../../ui/Workspace'
import { STEP_TITLES, leanWord, wrap } from './LoomisLesson'

type Source = 'found' | 'unsure' | 'manual' | 'none'
interface State {
  fit: HeadFit
  source: Source
  doubts: string[]
}
type Grip = 'move' | 'face' | 'size' | 'lean'

/** What the detectors said about each photo, so coming back to one is instant. */
const known = new Map<string, State>()

export function LoomisPhoto({ tabs }: { tabs: ReactNode }) {
  const p = usePhoto('loomis')
  const [choosing, setChoosing] = useState(false)
  const [state, setState] = useState<State | null>(null)
  const [failed, setFailed] = useState(false)
  const [adjust, setAdjust] = useState(false)
  const [step, setStep] = useState(0)
  const [labels, setLabels] = useState(true)
  const [gray, setGray] = useState(false)
  const [dim, setDim] = useState(0.15)
  const stage = useRef<PhotoStageHandle>(null)
  const grip = useRef<{ kind: Grip; from: Vec2; fit: HeadFit } | null>(null)
  const drawing = useDrawing()
  const { photo, img } = p
  const id = photo?.id

  const showHead = useCallback((f: HeadFit, w: number, h: number, force = false) => {
    const box = { x: f.center[0] - f.radius * 1.7, y: f.center[1] - f.radius * 1.35, w: f.radius * 3.4, h: f.radius * 3.3 }
    // Only zoom when the head would otherwise be small.
    if (force || box.h < h * 0.62 || box.w < w * 0.3) stage.current?.focus(box)
  }, [])

  useEffect(() => {
    if (!img || !id) return
    let live = true
    setState(null)
    setFailed(false)
    setAdjust(false)
    drawing.clear()
    const [w, h] = [img.naturalWidth, img.naturalHeight]
    const show = (s: State) => {
      if (!live) return
      setState(s)
      setAdjust(s.source === 'none')
      showHead(s.fit, w, h)
    }
    void (async () => {
      const saved = await loadFit<HeadFit>('loomis', id)
      if (saved) return show({ fit: saved, source: 'manual', doubts: [] })
      const before = known.get(id)
      if (before) return show(before)
      try {
        const pose = await findPose(img)
        const face = await findFace(img, pose ? headCrop(pose, w, h) : null)
        let s: State
        if (face) {
          const f = fitHead(face, pose)
          const doubts = face.zoomed ? [...f.doubts, 'I had to search hard to find a face'] : f.doubts
          s = { fit: f, source: doubts.length ? 'unsure' : 'found', doubts }
        } else {
          const crop = pose && headCrop(pose, w, h)
          s = { fit: startingFit(w, h, crop ? { center: [crop.x + crop.w / 2, crop.y + crop.h * 0.42], radius: crop.w * 0.27 } : null), source: 'none', doubts: [] }
        }
        known.set(id, s)
        show(s)
      } catch {
        if (!live) return
        setFailed(true)
        show({ fit: startingFit(w, h), source: 'none', doubts: [] })
      }
    })()
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new photo is the only reason to look again
  }, [img, id])

  const change = useCallback(
    (f: HeadFit) => {
      setState((s) => s && { ...s, fit: f, source: 'manual' })
      if (id) void saveFit('loomis', id, f)
    },
    [id],
  )
  const reset = () => {
    if (!id) return
    void clearFit('loomis', id)
    const before = known.get(id)
    if (before) setState(before)
    else if (img) setState({ fit: startingFit(img.naturalWidth, img.naturalHeight), source: 'none', doubts: [] })
  }

  const fit = state?.fit
  const construction = useMemo(() => (fit ? buildConstruction(fit.shape) : null), [fit?.shape]) // eslint-disable-line react-hooks/exhaustive-deps
  const flat = useMemo(() => {
    if (!fit || !construction) return null
    const m = poseMatrix(fit.pose)
    return projectHead(construction, m, step + 1, fit.body ?? restingBody(m, fit.pose.yaw))
  }, [fit, construction, step])
  const notes = useMemo(() => (fit && construction ? headNotes(fit.pose, construction, true) : null), [fit, construction])

  const paint = (ctx: CanvasRenderingContext2D, v: View) => {
    if (dim > 0 && img) {
      ctx.fillStyle = `rgba(40,40,40,${dim})`
      ctx.fillRect(v.x, v.y, img.naturalWidth * v.scale, img.naturalHeight * v.scale)
    }
    if (!fit || !flat) return
    const [x, y] = v.toScreen(fit.center)
    const r = fit.radius * v.scale
    ctx.save()
    paintHead(ctx, flat, { scale: r, x, y, width: v.width, height: v.height, step: step + 1, labels: labels && !adjust, shade: 0.42, hidden: true, line: clamp(r / 170, 0.6, 1.25), labelSize: v.width < 500 ? 12 : 14, unsure: state?.source === 'unsure' })
    if (adjust) paintHandles(ctx, grips(fit, v), v.width)
    ctx.restore()
  }

  const onDown = (e: StagePointer): boolean => {
    if (!adjust || !fit) return false
    const hit = grips(fit, e.view).map((g) => ({ g, d: Math.hypot(g.at[0] - e.screen[0], g.at[1] - e.screen[1]) })).sort((a, b) => a.d - b.d)[0]
    const c = e.view.toScreen(fit.center)
    const inside = Math.hypot(c[0] - e.screen[0], c[1] - e.screen[1]) < fit.radius * e.view.scale
    if (!hit || (hit.d > 34 && !inside)) return false
    grip.current = { kind: hit.d <= 34 ? hit.g.kind : 'move', from: e.image, fit }
    return true
  }
  const onMove = (e: StagePointer) => {
    const g = grip.current
    if (!g) return
    const { fit: f } = g
    const d: Vec2 = [e.image[0] - g.from[0], e.image[1] - g.from[1]]
    const to: Vec2 = [e.image[0] - f.center[0], -(e.image[1] - f.center[1])]
    if (g.kind === 'move') change({ ...f, center: [f.center[0] + d[0], f.center[1] + d[1]], body: null })
    else if (g.kind === 'size') change({ ...f, radius: clamp(Math.hypot(...to), 12, 5000), body: null })
    else if (g.kind === 'lean') change({ ...f, pose: { ...f.pose, roll: clamp(Math.atan2(to[0], to[1]) / RAD, -90, 90) }, body: null })
    else {
      // The handle is the point where brow and center line cross. Undo the lean, then read the turn and tilt off it.
      const a = f.pose.roll * RAD
      const x = (to[0] * Math.cos(a) - to[1] * Math.sin(a)) / f.radius
      const y = (to[0] * Math.sin(a) + to[1] * Math.cos(a)) / f.radius
      const pitch = Math.asin(clamp(y, -0.94, 0.94))
      const yaw = Math.asin(clamp(x / Math.cos(pitch), -1, 1))
      change({ ...f, pose: { ...f.pose, yaw: yaw / RAD, pitch: pitch / RAD }, body: null })
    }
  }

  const setPose = (change2: Partial<Pose>) => fit && change({ ...fit, pose: { ...fit.pose, ...change2 }, body: null })
  const lesson = STEPS[step]
  const looking = p.loading || (img !== null && state === null)

  return (
    <>
      <Workspace
        label="Loomis on a photo"
        tools={photo ? <DrawButton drawing={drawing} /> : undefined}
        stage={
          <>
            {img && (
              <div className="fill" style={{ filter: gray ? 'grayscale(1)' : undefined }}>
                <PhotoStage
                  handle={stage}
                  image={img}
                  label={`${photo?.alt ?? 'Photo'}. ${notes?.summary ?? ''}`}
                  paint={paint}
                  onView={drawing.follow}
                  onDown={onDown}
                  onMove={onMove}
                  onUp={() => (grip.current = null)}
                  onPinch={(c) => {
                    if (!adjust || !fit) return false
                    const v = stage.current?.view()
                    if (!v) return false
                    change({ ...fit, radius: fit.radius * c.scale, center: [fit.center[0] + c.dx / v.scale, fit.center[1] + c.dy / v.scale], pose: { ...fit.pose, roll: fit.pose.roll + c.turn }, body: null })
                    return true
                  }}
                />
              </div>
            )}
            <DrawingLayer drawing={drawing} />
            {!photo && !p.loading && (
              <div className="stage-msg">
                {p.error && <p className="badge">{p.error}</p>}
                <p>Load a photo of a head to see its construction.</p>
                <Button kind="primary" icon="photos" onClick={() => setChoosing(true)}>Choose a photo</Button>
              </div>
            )}
            {photo && p.error && <div className="stage-msg"><p className="badge">{p.error}</p></div>}
            {looking && !p.error && (
              <div className="stage-msg"><span className="badge"><span className="spin" /> Looking for the head…</span></div>
            )}
            {photo && <div className="stage-tools tl"><Button icon="photos" onClick={() => setChoosing(true)}>Photo</Button></div>}
            {photo && <PhotoCredit photo={photo} />}
          </>
        }
        panel={
          <>
            {tabs}
            {state && fit && notes && (
              <>
                <Status state={state} failed={failed} adjusting={adjust} onAdjust={() => setAdjust(true)} />
                <Stepper step={step} titles={STEP_TITLES} onStep={setStep} />
                <section className="stack">
                  <p><b>{notes.summary}</b> {notes.steps[step]}</p>
                  <p>{lesson?.draw}</p>
                  <p className="note"><b>Usual mistake:</b> {lesson?.mistake}</p>
                </section>
                <section className="stack">
                  <h2>Fit</h2>
                  <Toggle label="Adjust by hand" hint="Drag the handles on the photo, or use two fingers to move, size and lean it" checked={adjust} onChange={setAdjust} />
                  {adjust && (
                    <>
                      <Slider label="Turn" min={-100} max={100} value={Math.round(wrap(fit.pose.yaw))} show={(v) => (Math.abs(v) < 3 ? 'Facing you' : `${Math.abs(v)}° to your ${v < 0 ? 'left' : 'right'}`)} onChange={(yaw) => setPose({ yaw })} />
                      <Slider label="Tilt" min={-70} max={70} value={Math.round(fit.pose.pitch)} show={(v) => (Math.abs(v) < 3 ? 'Level' : `${Math.abs(v)}° ${v < 0 ? 'down' : 'up'}`)} onChange={(pitch) => setPose({ pitch })} />
                      <Slider label="Lean" min={-90} max={90} value={Math.round(fit.pose.roll)} show={leanWord} onChange={(roll) => setPose({ roll })} />
                      <Slider label="Size" min={10} max={Math.round(Math.max(img?.naturalWidth ?? 1, img?.naturalHeight ?? 1) * 0.6)} value={Math.round(fit.radius)} show={() => ''} onChange={(radius) => change({ ...fit, radius, body: null })} />
                    </>
                  )}
                  <div className="row">
                    {state.source === 'manual' && <Button icon="undo" onClick={reset}>Undo my changes</Button>}
                    <Button onClick={() => img && showHead(fit, img.naturalWidth, img.naturalHeight, true)}>Zoom to the head</Button>
                    <Button onClick={() => stage.current?.focus(null)}>Whole photo</Button>
                  </div>
                </section>
                <section>
                  <Toggle label="Names on the lines" checked={labels} onChange={setLabels} />
                  <Toggle label="Photo in gray" checked={gray} onChange={setGray} />
                  <Slider label="Dim the photo" min={0} max={0.8} step={0.05} value={dim} show={(v) => `${Math.round(v * 100)}%`} onChange={setDim} />
                </section>
                <DrawControls drawing={drawing} />
              </>
            )}
            {!photo && <p>The app finds the face and sets the same ten steps over it, with notes for that head. You can always move the construction yourself.</p>}
          </>
        }
      />
      {choosing && <PhotoChooser subject="portraits" onPick={p.open} onClose={() => setChoosing(false)} />}
    </>
  )
}

function Status({ state, failed, adjusting, onAdjust }: { state: State; failed: boolean; adjusting: boolean; onAdjust: () => void }) {
  if (state.source === 'manual') return <p className="note">✎ Your own fit, saved for this photo.</p>
  if (state.source === 'found') return <p className="note">Placed by the app. Check it against the photo and adjust it if a line is off.</p>
  return (
    <div className="note strong stack">
      {state.source === 'unsure' ? (
        <p><b>? This fit is a guess.</b> I’m not sure of it because {state.doubts.join(', and ')}. Its lines are broken to show that.</p>
      ) : (
        <p><b>No face found{failed ? ': the detector could not start' : ''}.</b> Drag the ball over the skull, point “Face” where the brow meets the center of the face, then set the size and lean.</p>
      )}
      {!adjusting && <div><Button onClick={onAdjust}>Adjust it</Button></div>}
    </div>
  )
}

function grips(f: HeadFit, v: View): { kind: Grip; name: string; at: Vec2 }[] {
  const m = poseMatrix(f.pose)
  const c = v.toScreen(f.center)
  const r = f.radius * v.scale
  const front = apply(m, [0, 0, 1])
  const a = f.pose.roll * RAD
  return [
    { kind: 'face', name: 'Face', at: [c[0] + front[0] * r, c[1] - front[1] * r] },
    { kind: 'lean', name: 'Lean', at: [c[0] + Math.sin(a) * r, c[1] - Math.cos(a) * r] },
    { kind: 'size', name: 'Size', at: [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r] },
    { kind: 'move', name: 'Move', at: [c[0] - Math.sin(a) * r * 0.5, c[1] + Math.cos(a) * r * 0.5] },
  ]
}
