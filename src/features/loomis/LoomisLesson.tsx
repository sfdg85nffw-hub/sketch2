import { useMemo, useRef, useState, type ReactNode } from 'react'
import { buildConstruction, restingBody } from '../../lib/loomis/construction'
import { describePose, headNotes } from '../../lib/loomis/notes'
import { paintHead } from '../../lib/loomis/paint'
import { projectHead } from '../../lib/loomis/project'
import { STEPS } from '../../lib/loomis/steps'
import { clamp, poseMatrix, type Pose } from '../../lib/math/vec'
import { Button, Slider, Stepper, Toggle } from '../../ui/controls'
import { DrawButton, DrawControls, DrawingLayer, useDrawing } from '../../ui/DrawingLayer'
import { useCanvas } from '../../ui/useCanvas'
import { Workspace } from '../../ui/Workspace'

const PRESETS: readonly { name: string; pose: Pose }[] = [
  { name: 'Front', pose: { yaw: 0, pitch: 0, roll: 0 } },
  { name: 'Three-quarter', pose: { yaw: -38, pitch: -4, roll: 0 } },
  { name: 'Profile', pose: { yaw: -90, pitch: 0, roll: 0 } },
  { name: 'Looking up', pose: { yaw: -24, pitch: 28, roll: 0 } },
  { name: 'Looking down', pose: { yaw: -24, pitch: -30, roll: 0 } },
]
export const STEP_TITLES = STEPS.map((s) => s.title)
const HEAD = buildConstruction()

export function LoomisLesson({ tabs }: { tabs: ReactNode }) {
  const [step, setStep] = useState(0)
  const [pose, setPose] = useState<Pose>(PRESETS[1]?.pose ?? { yaw: 0, pitch: 0, roll: 0 })
  const [labels, setLabels] = useState(true)
  const [hidden, setHidden] = useState(true)
  const drag = useRef<{ x: number; y: number; id: number } | null>(null)
  const drawing = useDrawing()
  const flat = useMemo(() => {
    const m = poseMatrix(pose)
    return projectHead(HEAD, m, step + 1, restingBody(m, pose.yaw))
  }, [pose, step])
  const notes = useMemo(() => headNotes(pose, HEAD, false), [pose])
  const lesson = STEPS[step]

  const canvas = useCanvas((ctx, w, h) => {
    // Keep the ball in one place for steps 1 to 9. Only the shoulders need the picture pulled back.
    const last = step === 9
    const scale = last ? Math.min(w / 5, h / 5.1) : Math.min(w / 2.75, h / 3)
    paintHead(ctx, flat, { scale, x: w / 2, y: last ? h * 0.27 : h * 0.44, width: w, height: h, step: step + 1, labels, shade: 1, hidden, line: clamp(Math.min(w, h) / 560, 0.75, 1.35), labelSize: w < 500 ? 13 : 15 })
  })

  return (
    <Workspace
      label="Loomis lesson"
      tools={<DrawButton drawing={drawing} />}
      stage={
        <>
          <canvas
            ref={canvas}
            className="fill"
            role="img"
            tabIndex={0}
            data-testid="loomis-lesson"
            aria-label={`Loomis head, step ${step + 1}: ${lesson?.title}. ${describePose(pose)} Arrow keys turn it.`}
            style={{ cursor: 'grab', touchAction: 'none' }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
            }}
            onPointerMove={(e) => {
              const d = drag.current
              if (!d || d.id !== e.pointerId) return
              const k = 200 / Math.min(e.currentTarget.clientWidth, e.currentTarget.clientHeight)
              const [dx, dy] = [(e.clientX - d.x) * k, (e.clientY - d.y) * k]
              drag.current = { ...d, x: e.clientX, y: e.clientY }
              setPose((p) => ({ ...p, yaw: wrap(p.yaw + dx), pitch: clamp(p.pitch - dy, -80, 80) }))
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onKeyDown={(e) => {
              const d = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key]
              if (!d) return
              e.preventDefault()
              setPose((p) => ({ ...p, yaw: wrap(p.yaw + (d[0] as number)), pitch: clamp(p.pitch + (d[1] as number), -80, 80) }))
            }}
          />
          <DrawingLayer drawing={drawing} />
          <div className="stage-tools bl" style={{ pointerEvents: 'none' }}><span className="badge">{notes.summary}</span></div>
        </>
      }
      panel={
        <>
          {tabs}
          <Stepper step={step} titles={STEP_TITLES} onStep={setStep} />
          <section className="stack">
            <p>{lesson?.draw}</p>
            <p className="note"><b>Usual mistake:</b> {lesson?.mistake}</p>
            <p><b>At this angle:</b> {notes.steps[step]}</p>
          </section>
          <section className="stack">
            <h2>Angle</h2>
            <p className="soft">Drag the head to turn it.</p>
            <div className="row">
              {PRESETS.map((p) => (
                <Button key={p.name} onClick={() => setPose(p.pose)}>{p.name}</Button>
              ))}
            </div>
            <Slider label="Lean" min={-40} max={40} value={Math.round(pose.roll)} show={leanWord} onChange={(roll) => setPose({ ...pose, roll })} />
          </section>
          <section>
            <Toggle label="Names on the lines" checked={labels} onChange={setLabels} />
            <Toggle label="Lines on the far side" hint="Dashed" checked={hidden} onChange={setHidden} />
          </section>
          <DrawControls drawing={drawing} />
        </>
      }
    />
  )
}

export const leanWord = (v: number) => (Math.abs(v) < 3 ? 'Upright' : `${Math.abs(Math.round(v))}° to your ${v < 0 ? 'left' : 'right'}`)
export const wrap = (v: number) => ((((v + 180) % 360) + 360) % 360) - 180
