import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { FORM_NAMES, makeForm, type FormName } from '../../lib/forms'
import { paintLabels, paintLine, type LabelSpot } from '../../lib/paintLines'
import { disposeTree, Viewer } from '../../three/Viewer'
import { Button, Segmented, Slider, Toggle } from '../../ui/controls'
import { DrawButton, DrawControls, DrawingLayer, useDrawing } from '../../ui/DrawingLayer'
import { Workspace } from '../../ui/Workspace'
import { buildForm, buildFormLines } from './FormModel'

type Mode = 'look' | 'practice' | 'ellipses'
const NAMES = Object.keys(FORM_NAMES) as FormName[]
const PRACTICE: FormName[] = NAMES

const spacingWord = (v: number) => (v < 0.2 ? 'Close' : v < 0.32 ? 'Medium' : 'Wide')

export default function FormsScreen() {
  const host = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const viewer = useRef<Viewer | null>(null)
  const turner = useRef<THREE.Group | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(false)
  const [mode, setMode] = useState<Mode>('look')
  const [name, setName] = useState<FormName>('cylinder')
  const [wrapping, setWrapping] = useState(true)
  const [running, setRunning] = useState(false)
  const [hidden, setHidden] = useState(true)
  const [axis, setAxis] = useState(false)
  const [spacing, setSpacing] = useState(0.24)
  const [revealed, setRevealed] = useState(false)
  const [eye, setEye] = useState(0)
  /** A turn on top of the camera's, so practice forms can lie at any angle. */
  const [turn, setTurn] = useState(() => new THREE.Quaternion())
  const drawing = useDrawing()
  const shownName = mode === 'ellipses' ? 'cylinder' : name
  const form = useMemo(() => makeForm(shownName), [shownName])
  const latest = useRef({ mode, eye })
  latest.current = { mode, eye }

  const drawOverlay = useCallback(() => {
    const v = viewer.current
    const c = overlay.current
    const ctx = c?.getContext('2d')
    if (!v || !c || !ctx) return
    const dpr = Math.min(devicePixelRatio, 2)
    const [w, h] = [c.clientWidth, c.clientHeight]
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr)
      c.height = Math.round(h * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    if (latest.current.mode !== 'ellipses') return
    // The camera looks straight ahead, so its own height is the middle of the picture.
    paintLine(ctx, [[0, h / 2], [w, h / 2]], { width: 2, dash: [14, 8] })
    const labels: LabelSpot[] = [{ text: 'Your eye level', x: Math.min(w - 70, w * 0.86), y: h / 2 }]
    const tall = RINGS_HALF
    for (const y of [tall, tall * 0.5, 0, -tall * 0.5, -tall]) {
      const d = y - latest.current.eye
      const p = new THREE.Vector3(-RING_R, y, 0).project(v.camera)
      const text = Math.abs(d) < 0.09 ? 'Straight line' : `${Math.abs(d) < 0.55 ? 'Nearly closed' : Math.abs(d) < 1.05 ? 'Opening' : 'Wide open'}, ${d > 0 ? 'curves up' : 'curves down'}`
      labels.push({ text, x: ((p.x + 1) / 2) * w - 8, y: ((1 - p.y) / 2) * h })
    }
    paintLabels(ctx, labels, w, h, w < 500 ? 12 : 14)
  }, [])

  useEffect(() => {
    const el = host.current
    if (!el) return
    let v: Viewer
    try {
      v = new Viewer(el, { distance: 8.4, fov: 26, width: 3.1 })
    } catch {
      setError(true)
      return
    }
    const sun = new THREE.DirectionalLight(0xffffff, 2.6)
    sun.position.set(-3.4, 4.6, 4.4)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.normalBias = 0.03
    sun.shadow.bias = -0.0008
    Object.assign(sun.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 1, far: 14 })
    v.scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x6a6a6a, 0.75))
    const g = new THREE.Group()
    v.scene.add(g)
    turner.current = g
    v.look({ around: -28, above: 24 }, { glide: false })
    v.afterRender = drawOverlay
    viewer.current = v
    Object.assign(el, { viewer: v })
    setReady(true)
    return () => {
      viewer.current = null
      turner.current = null
      setReady(false)
      v.dispose()
    }
  }, [drawOverlay])

  // The solid only changes with the form; the lines change far more often.
  useEffect(() => {
    const g = turner.current
    if (!g || !ready) return
    const solid = buildForm(form)
    g.add(solid)
    viewer.current?.invalidate()
    return () => {
      g.remove(solid)
      disposeTree(solid)
    }
  }, [form, ready])

  const showLines = mode !== 'practice' || revealed
  useEffect(() => {
    const g = turner.current
    if (!g || !ready || !showLines) return
    const lines = buildFormLines(form, mode === 'ellipses' ? { wrapping: true, running: false, hidden: true, axis: false, spacing: 0.25 } : { wrapping, running, hidden, axis, spacing })
    g.add(lines)
    viewer.current?.invalidate()
    return () => {
      g.remove(lines)
      disposeTree(lines)
      viewer.current?.invalidate()
    }
  }, [form, ready, wrapping, running, hidden, axis, spacing, mode, showLines])

  useEffect(() => {
    const g = turner.current
    const v = viewer.current
    if (!g || !v) return
    if (mode === 'ellipses') {
      // Stand close, look straight ahead, and only move the eye up and down.
      g.quaternion.identity()
      g.scale.set(RING_R / 0.62, RINGS_HALF, RING_R / 0.62)
      v.controls.enabled = false
      v.camera.fov = 58
      v.controls.target.set(0, eye, 0)
      v.camera.position.set(0, eye, EYE_DISTANCE)
    } else {
      g.quaternion.copy(turn)
      g.scale.setScalar(1)
      v.controls.enabled = !drawing.on
      if (v.camera.fov !== 26) {
        v.camera.fov = 26
        v.controls.target.set(0, 0, 0)
        v.camera.position.set(0, 0, 8)
        v.look({ around: -28, above: 24 }, { glide: false })
      }
    }
    v.camera.updateProjectionMatrix()
    v.invalidate()
  }, [mode, eye, turn, drawing.on, ready, form])

  const nextForm = () => {
    setName((old) => {
      const rest = PRACTICE.filter((n) => n !== old)
      return rest[Math.floor(Math.random() * rest.length)] as FormName
    })
    setTurn(new THREE.Quaternion().random())
    setRevealed(false)
    drawing.clear()
  }
  const change = (m: Mode) => {
    setMode(m)
    if (m === 'practice') nextForm()
    else setTurn(new THREE.Quaternion())
    drawing.clear()
  }

  return (
    <Workspace
      label="Forms"
      tools={<DrawButton drawing={drawing} />}
      stage={
        <>
          <div ref={host} className="fill" data-testid="forms" role="img" aria-label={`${form.label}, 3D form`} />
          <canvas ref={overlay} className="fill" style={{ pointerEvents: 'none', zIndex: 3 }} aria-hidden="true" />
          <DrawingLayer drawing={drawing} />
          {error && <div className="stage-msg"><p className="note strong" style={{ color: '#fff' }}>This browser can’t show 3D. Turning on hardware acceleration may help.</p></div>}
          <div className="stage-tools tl">
            <span className="badge">{form.label}</span>
          </div>
        </>
      }
      panel={
        <>
          <h1>Forms and contour lines</h1>
          <Segmented legend="Mode" hideLegend value={mode} options={[{ value: 'look', label: 'Look' }, { value: 'practice', label: 'Practice' }, { value: 'ellipses', label: 'Ellipses' }]} onChange={change} />
          {mode === 'look' && (
            <>
              <Segmented legend="Form" value={name} options={NAMES.map((n) => ({ value: n, label: FORM_NAMES[n] }))} onChange={setName} />
              <p className="note">{form.tip}</p>
            </>
          )}
          {mode === 'practice' && (
            <section className="stack">
              <p>{revealed ? 'Compare: did your lines turn at the same places, and are your ellipses as open as these?' : 'Draw this form on paper, then wrap contour lines around it from imagination. Reveal the answer when you’re done.'}</p>
              <div className="row">
                <Button kind="primary" icon={revealed ? 'eyeoff' : 'eye'} onClick={() => setRevealed(!revealed)}>{revealed ? 'Hide the lines' : 'Reveal the lines'}</Button>
                <Button icon="dice" onClick={nextForm}>New form</Button>
              </div>
              {revealed && <p className="note">{form.tip}</p>}
            </section>
          )}
          {mode === 'ellipses' && (
            <section className="stack">
              <Slider label="Height of your eyes" min={-1.5} max={1.5} step={0.05} value={eye} show={(v) => (Math.abs(v) < 0.03 ? 'Middle of the form' : v > 0 ? 'Higher' : 'Lower')} onChange={setEye} />
              <p>A circle exactly at eye level is seen edge-on, so it draws as a straight line. The farther a circle sits above or below that level, the more you see into it and the rounder its ellipse gets.</p>
              <p>Below eye level you see the top of each ring, so its near edge curves down. Above eye level you see the underside and the near edge curves up.</p>
              <p className="note">On a cup, the ellipse at the base is always a little rounder than the one at the rim. The usual mistake is to draw both the same, or to give them pointed ends.</p>
            </section>
          )}
          {mode !== 'ellipses' && (
            <section>
              <h2>Lines</h2>
              <Toggle label="Wrapping lines" hint="Cross-contours, going around the form" checked={wrapping} onChange={setWrapping} />
              <Toggle label="Lengthwise lines" hint="Running from end to end" checked={running} onChange={setRunning} />
              <Toggle label="Show the far side" hint="Hidden lines, dashed" checked={hidden} onChange={setHidden} />
              <Toggle label="Show the axis" hint="The short width of every ellipse lies along it" checked={axis} onChange={setAxis} />
              <Slider label="Spacing" min={0.12} max={0.5} step={0.02} value={spacing} show={spacingWord} onChange={setSpacing} />
            </section>
          )}
          <DrawControls drawing={drawing} />
        </>
      }
    />
  )
}

const RING_R = 0.95
const RINGS_HALF = 1.6
const EYE_DISTANCE = 4.6
