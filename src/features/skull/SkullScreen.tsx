import { useCallback, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { useImmersive } from '../../app/immersive'
import { unlockChime } from '../../lib/chime'
import { paintLabels } from '../../lib/paintLines'
import type { Vec3 } from '../../lib/math/vec'
import { updateSettings, useSettings, type Minutes } from '../../lib/settings'
import { useWakeLock } from '../../lib/wakeLock'
import { Button, Segmented, Slider, Toggle } from '../../ui/controls'
import { DrawButton, DrawControls, DrawingLayer, useDrawing } from '../../ui/DrawingLayer'
import { LightPad } from '../../ui/LightPad'
import { TimeBar, TimeLeft } from '../../ui/TimeBar'
import { useSessionClock } from '../../ui/useSessionClock'
import { Workspace } from '../../ui/Workspace'
import { Viewer, type ViewAngles } from '../../three/Viewer'
import { SKULL_CREDIT } from '../settings/Credits'
import { PRESET_LIGHTS, SkullModel, type ContourWay, type LightName, type SkullView } from './SkullModel'

const VIEWS: readonly { name: string; at: ViewAngles }[] = [
  { name: 'Front', at: { around: 0, above: 0 } },
  { name: 'Three-quarter left', at: { around: 42, above: 4 } },
  { name: 'Three-quarter right', at: { around: -42, above: 4 } },
  { name: 'Profile', at: { around: 90, above: 0 } },
  { name: 'From below', at: { around: 22, above: -42 } },
  { name: 'From above', at: { around: 22, above: 46 } },
  { name: 'Back', at: { around: 180, above: 0 } },
]
const MODES: readonly { value: SkullView; label: string }[] = [
  { value: 'bone', label: 'Bone' },
  { value: 'clay', label: 'Clay' },
  { value: 'values3', label: '3 values' },
  { value: 'values5', label: '5 values' },
  { value: 'planes', label: 'Planes' },
  { value: 'contour', label: 'Contour lines' },
]
const MODE_HINT: Record<SkullView, string> = {
  bone: 'As it would look on your table.',
  clay: 'One even gray, so only light and form are left.',
  values3: 'Light, middle and dark. Squint at your drawing until it matches.',
  values5: 'Five steps: light, half-light, middle, shadow, darkest dark.',
  planes: 'The big facets. Decide for each one whether it faces the light.',
  contour: 'Lines that wrap the form. Follow them when you hatch.',
}

interface Stage {
  viewer: Viewer
  model: SkullModel
  light: THREE.DirectionalLight
  fill: THREE.HemisphereLight
}

/** Angles that are useful to draw: mostly around the face, sometimes from behind. */
function randomPose(): { view: ViewAngles; light: Vec3 } {
  const behind = Math.random() < 0.15
  const around = (Math.random() * 2 - 1) * (behind ? 180 : 100)
  const above = (Math.random() + Math.random() - 1) * 52
  const a = Math.random() * 2 * Math.PI
  const h = -0.35 + Math.random() * 1.3
  const r = Math.sqrt(Math.max(0.05, 1 - Math.min(0.95, h * h)))
  // The light stays on the camera's side of the skull, so there is something to see.
  const c = (around * Math.PI) / 180
  const v: Vec3 = [Math.sin(a) * r, h, Math.cos(a) * r]
  const toward = v[0] * Math.sin(c) + v[2] * Math.cos(c)
  return { view: { around, above }, light: toward < -0.1 ? [-v[0], v[1], -v[2]] : v }
}

/** Presets light the viewer's left, or the viewer's side when the skull is seen from its other side. */
function presetLight(name: LightName, around: number): Vec3 {
  const d = PRESET_LIGHTS[name].dir
  return around > 60 && around < 180 ? [-d[0], d[1], d[2]] : d
}

export default function SkullScreen() {
  const host = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const stage = useRef<Stage | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<SkullView>('bone')
  const [light, setLight] = useState<Vec3>(PRESET_LIGHTS.rembrandt.dir)
  const [preset, setPreset] = useState<LightName | null>('rembrandt')
  const [locked, setLocked] = useState(false)
  const [jaw, setJaw] = useState(true)
  const [labels, setLabels] = useState(false)
  const [loomis, setLoomis] = useState(false)
  const [way, setWay] = useState<ContourWay>('around')
  const [spacing, setSpacing] = useState(0.14)
  const [timed, setTimed] = useState(false)
  // The camera's rotation, so the light pad can show the light as the viewer sees it.
  const [camera, setCamera] = useState(new THREE.Quaternion())
  const minutes = useSettings().skullMinutes
  const drawing = useDrawing()
  const show = useRef({ labels, jaw })
  show.current = { labels, jaw }

  const drawLabels = useCallback(() => {
    const s = stage.current
    const c = overlay.current
    const ctx = c?.getContext('2d')
    if (!s || !c || !ctx) return
    const dpr = Math.min(devicePixelRatio, 2)
    const w = c.clientWidth
    const h = c.clientHeight
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr)
      c.height = Math.round(h * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    if (!show.current.labels) return
    const cam = s.viewer.camera
    const spots = []
    for (const l of s.model.labels) {
      if (l.jaw && !show.current.jaw) continue
      const best = l.spots
        .map((p) => ({ p, facing: p.normal.dot(cam.position.clone().sub(p.point).normalize()) }))
        .filter((x) => x.facing > 0.12 && !s.model.covered(x.p.point, cam))
        .sort((a, b) => b.facing - a.facing)[0]
      if (!best) continue
      const v = best.p.point.clone().project(cam)
      const x = ((v.x + 1) / 2) * w
      const y = ((1 - v.y) / 2) * h
      if (x > 0 && y > 0 && x < w && y < h) spots.push({ text: l.text, x, y })
    }
    paintLabels(ctx, spots, w, h, w < 500 ? 13 : 15)
  }, [])

  useEffect(() => {
    const el = host.current
    if (!el) return
    let live = true
    let viewer: Viewer
    try {
      viewer = new Viewer(el, { distance: 7.4 })
    } catch {
      setError('This browser can’t show 3D. Turning on hardware acceleration may help.')
      return
    }
    // The head is taller below the brow than above it, so aim a little under the ball's center.
    viewer.controls.target.set(0, -0.17, -0.02)
    viewer.look({ around: 32, above: 4 }, { glide: false })
    const sun = new THREE.DirectionalLight(0xffffff, 3.1)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.018
    sun.shadow.radius = 2.5
    Object.assign(sun.shadow.camera, { left: -1.75, right: 1.75, top: 1.75, bottom: -1.75, near: 1, far: 12 })
    const fill = new THREE.HemisphereLight(0xffffff, 0x8c8c8c, 0.62)
    viewer.scene.add(sun, sun.target, fill)
    sun.target.position.set(0, -0.2, 0)
    viewer.afterRender = () => {
      drawLabels()
      setCamera((q) => (q.angleTo(viewer.camera.quaternion) > 0.002 ? viewer.camera.quaternion.clone() : q))
    }
    Object.assign(el, { viewer })
    SkullModel.load().then(
      (model) => {
        if (!live) return
        viewer.scene.add(model.root)
        stage.current = { viewer, model, light: sun, fill }
        setReady(true)
        viewer.invalidate()
      },
      () => live && setError('The skull could not be loaded. Check your connection and reload.'),
    )
    return () => {
      live = false
      stage.current = null
      setReady(false)
      viewer.dispose()
    }
  }, [drawLabels])

  useEffect(() => {
    const s = stage.current
    if (!s) return
    const values = mode === 'values3' || mode === 'values5'
    s.model.setView(mode)
    s.model.setJaw(jaw)
    s.model.setLoomis(loomis)
    s.model.setContour(way, spacing)
    s.light.position.set(light[0], light[1], light[2]).multiplyScalar(6).add(s.light.target.position)
    // Value views need shadows to read as one flat shape, so there is less light bouncing about.
    s.fill.intensity = preset === 'flat' ? 1.5 : values ? 0.3 : 0.62
    s.light.intensity = preset === 'flat' ? 2 : 3.1
    s.viewer.invalidate()
  }, [ready, mode, jaw, loomis, way, spacing, light, preset, labels])

  useEffect(() => {
    if (stage.current) stage.current.viewer.controls.enabled = !locked && !drawing.on
  }, [locked, drawing.on, ready])

  const random = useCallback((glide = true) => {
    const p = randomPose()
    stage.current?.viewer.look(p.view, { glide })
    setLight(p.light)
    setPreset(null)
  }, [])

  // The light is fixed to the skull; the pad shows and changes it from the viewer's side.
  const seen = new THREE.Vector3(...light).applyQuaternion(camera.clone().invert())

  return (
    <>
      <Workspace
        label="Skull"
        tools={
          <>
            <DrawButton drawing={drawing} />
            <Button icon={locked ? 'lock' : 'unlock'} label={locked ? 'Unlock the pose' : 'Lock the pose'} aria-pressed={locked} onClick={() => setLocked(!locked)} />
          </>
        }
        stage={
          <>
            <div ref={host} className="fill" data-testid="skull" role="img" aria-label="Rotatable 3D skull" />
            <canvas ref={overlay} className="fill" style={{ pointerEvents: 'none', zIndex: 3 }} aria-hidden="true" />
            <DrawingLayer drawing={drawing} />
            {!ready && !error && <div className="stage-msg"><div className="spin" role="status" aria-label="Loading the skull" /></div>}
            {error && <div className="stage-msg"><p className="note strong" style={{ color: '#fff' }}>{error}</p></div>}
            {locked && <div className="stage-tools tl"><span className="badge">Pose locked</span></div>}
          </>
        }
        panel={
          <>
            <h1>Skull</h1>
            <section className="stack">
              <h2>Timed skull</h2>
              <p className="soft">A new random angle and light every time.</p>
              <Segmented legend="Minutes per pose" value={minutes} options={([1, 2, 3, 5] as Minutes[]).map((m) => ({ value: m, label: m }))} onChange={(m) => updateSettings({ skullMinutes: m })} />
              <Button kind="primary" icon="play" disabled={!ready} onClick={() => { unlockChime(); setLabels(false); drawing.clear(); random(false); setTimed(true) }}>Start</Button>
            </section>
            <section className="stack">
              <h2>Angle</h2>
              <div className="row">
                {VIEWS.map((v) => (
                  <Button key={v.name} disabled={locked} onClick={() => { stage.current?.viewer.look(v.at); if (preset) setLight(presetLight(preset, v.at.around)) }}>{v.name}</Button>
                ))}
                <Button icon="dice" disabled={locked} onClick={() => random()}>Random pose</Button>
              </div>
              {locked && <p className="soft">The pose is locked. Unlock it with the padlock on the picture.</p>}
            </section>
            <Segmented legend="Show as" value={mode} options={MODES} onChange={setMode} />
            <p className="soft">{MODE_HINT[mode]}</p>
            {mode === 'contour' && (
              <section className="stack">
                <Segmented legend="Line direction" value={way} options={[{ value: 'around', label: 'Around' }, { value: 'down', label: 'Lengthwise' }, { value: 'both', label: 'Both' }]} onChange={setWay} />
                <Slider label="Spacing" min={0.06} max={0.3} step={0.01} value={spacing} show={(v) => (v < 0.11 ? 'Close' : v < 0.2 ? 'Medium' : 'Wide')} onChange={setSpacing} />
              </section>
            )}
            <section className="stack">
              <h2>Light</h2>
              <LightPad
                dir={[seen.x, seen.y, seen.z]}
                onChange={(d) => {
                  const w = new THREE.Vector3(...d).applyQuaternion(camera)
                  setLight([w.x, w.y, w.z])
                  setPreset(null)
                }}
              />
              <div className="row">
                {(Object.keys(PRESET_LIGHTS) as LightName[]).map((k) => (
                  <Button key={k} aria-pressed={preset === k} onClick={() => { setLight(presetLight(k, stage.current?.viewer.angles.around ?? 0)); setPreset(k) }}>{PRESET_LIGHTS[k].name}</Button>
                ))}
              </div>
            </section>
            <section>
              <Toggle label="Name the bones" checked={labels} onChange={setLabels} />
              <Toggle label="Loomis ball and planes" hint="Solid in front of the bone, dashed inside it" checked={loomis} onChange={setLoomis} />
              <Toggle label="Hide the jaw" checked={!jaw} onChange={(v) => setJaw(!v)} />
            </section>
            <DrawControls drawing={drawing} />
            <p className="small soft">{SKULL_CREDIT}</p>
          </>
        }
      />
      {timed && <TimedSkull minutes={minutes} onNext={() => { random(false); drawing.clear() }} onStop={() => setTimed(false)} />}
    </>
  )
}

/** Sits over the stage while a timed skull runs. The skull itself is the screen underneath, made full. */
function TimedSkull({ minutes, onNext, onStop }: { minutes: Minutes; onNext: () => void; onStop: () => void }) {
  const chime = useSettings().practice.chime
  const { clock, act } = useSessionClock({ poseMs: minutes * 60_000, gapMs: 0, count: Infinity, chime }, (e) => e === 'pose' && onNext())
  useImmersive(true)
  const wake = useWakeLock(true)
  useEffect(() => {
    document.body.classList.add('timed')
    return () => document.body.classList.remove('timed')
  }, [])
  return (
    <div className="timed-hud">
      <div className="top row spread">
        <span className="badge num time">
          Pose {clock.index + 1} · <TimeLeft clock={clock} />
          {clock.paused && ' · Paused'}
        </span>
        <span className="row">
          {wake === 'unavailable' && <span className="badge">Screen may sleep</span>}
          <Button icon="stop" onClick={onStop}>End</Button>
        </span>
      </div>
      <div className="bottom row">
        <Button icon={clock.paused ? 'play' : 'pause'} kind="primary" label={clock.paused ? 'Resume' : 'Pause'} onClick={() => act((c) => (c.paused ? c.resume() : c.pause()))} />
        <Button icon="next" onClick={() => { act((c) => c.skip()); onNext() }}>New pose</Button>
      </div>
      <TimeBar clock={clock} />
    </div>
  )
}
