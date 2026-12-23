import { useCallback, useEffect, useRef, useState } from 'react'
import { useImmersive } from '../../app/immersive'
import { href } from '../../app/router'
import { db, type SessionRecord } from '../../lib/db'
import { loadImage } from '../../lib/photos/image'
import { createPicker, rememberRemote } from '../../lib/photos/library'
import type { PhotoPicker } from '../../lib/photos/picker'
import type { Photo } from '../../lib/photos/types'
import { updatePractice, useSettings, type GridMode } from '../../lib/settings'
import { useWakeLock } from '../../lib/wakeLock'
import { Button } from '../../ui/controls'
import { GridLines } from '../../ui/GridLines'
import { PhotoCredit } from '../../ui/PhotoCredit'
import { TimeBar, TimeLeft } from '../../ui/TimeBar'
import { useSessionClock } from '../../ui/useSessionClock'

const GRID_NEXT: Record<GridMode, GridMode> = { off: 'thirds', thirds: 'quarters', quarters: 'off' }
const GRID_NAMES: Record<GridMode, string> = { off: 'off', thirds: 'thirds', quarters: 'quarters' }

/** Photos for a session, by pose number, each fetched and decoded before it is needed. */
function usePoses(subject: Parameters<typeof createPicker>[0]) {
  const [photos, setPhotos] = useState<Photo[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const picker = useRef<Promise<PhotoPicker> | null>(null)
  const busy = useRef(false)
  const list = useRef<Photo[]>([])

  const need = useCallback(
    async (count: number) => {
      if (busy.current) return
      busy.current = true
      try {
        picker.current ??= createPicker(subject)
        const p = await picker.current
        let failures = 0
        while (list.current.length < count) {
          const photo = await p.next()
          setProblem(p.problem?.message ?? null)
          if (!photo) {
            setProblem(p.problem?.message ?? 'There are no photos to show. Add some on the Photos screen, or a free Pexels key in Settings.')
            return
          }
          try {
            const img = await loadImage(photo.src)
            await img.decode?.().catch(() => undefined)
            photo.width = img.naturalWidth || photo.width
            photo.height = img.naturalHeight || photo.height
          } catch {
            // A photo that won't load is left out rather than shown broken.
            if (++failures < 4) continue
            setProblem('Photos are not loading. Check your connection.')
            return
          }
          if (photo.source === 'pexels') void rememberRemote(photo)
          list.current = [...list.current, photo]
          setPhotos(list.current)
        }
      } finally {
        busy.current = false
      }
    },
    [subject],
  )
  return { photos, problem, need }
}

export function PracticeSession({ onDone }: { onDone: (record: SessionRecord | null) => void }) {
  const settings = useSettings()
  const p = settings.practice
  const [setup] = useState({ subject: p.subject, minutes: p.minutes, count: p.count === 'endless' ? Infinity : p.count })
  const { photos, problem, need } = usePoses(setup.subject)
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [quiet, setQuiet] = useState(false)
  const hideTimer = useRef(0)
  const finished = useRef(false)
  const wake = useWakeLock(true)
  useImmersive(true)

  const { clock, act } = useSessionClock({ poseMs: setup.minutes * 60_000, gapMs: p.gap ? 5000 : 0, count: setup.count, chime: p.chime })
  const photo = photos[clock.index]

  useEffect(() => {
    void need(Math.min(clock.index + 2, setup.count))
  }, [need, clock.index, setup.count, photos.length])

  // Hold the clock until the photo is on screen.
  const ready = photo !== undefined
  useEffect(() => act((c) => c.setWaiting(!ready)), [act, ready])

  const finish = useCallback(async () => {
    if (finished.current) return
    finished.current = true
    clock.stop()
    const poses = photos
      .slice(0, clock.index + 1)
      .map((x, i) => ({ photoId: x.id, seconds: Math.round((clock.spent[i] ?? 0) / 1000) }))
      .filter((x) => x.seconds > 0)
    if (poses.length === 0) return onDone(null)
    const record: SessionRecord = { id: String(Date.now()), at: Date.now(), subject: setup.subject, minutes: setup.minutes, poses }
    try {
      await (await db()).put('sessions', record)
      onDone(record)
    } catch {
      onDone(null)
    }
  }, [clock, onDone, photos, setup])

  const done = clock.phase === 'done'
  useEffect(() => {
    if (done) void finish()
  }, [done, finish])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const o = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    o.observe(el)
    return () => o.disconnect()
  }, [])

  // Controls fade during a pose and come back on any touch or movement.
  const wakeControls = useCallback(() => {
    setQuiet(false)
    clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => setQuiet(true), 3200)
  }, [])
  useEffect(() => {
    wakeControls()
    return () => clearTimeout(hideTimer.current)
  }, [wakeControls])

  const toggle = useCallback(() => act((c) => (c.paused ? c.resume() : c.pause())), [act])
  const skip = useCallback(() => act((c) => c.skip()), [act])
  const back = useCallback(() => act((c) => c.previous()), [act])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const onButton = e.target instanceof HTMLButtonElement
      if (e.key === ' ' && !onButton) {
        e.preventDefault()
        toggle()
      } else if (e.key === 'ArrowRight') skip()
      else if (e.key === 'ArrowLeft') back()
      else if (e.key === 'Escape') void finish()
      else if (e.key === 'f') updatePractice({ flip: !p.flip })
      else if (e.key === 'g') updatePractice({ grayscale: !p.grayscale })
      wakeControls()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [toggle, skip, back, finish, wakeControls, p.flip, p.grayscale])

  const k = photo ? Math.min(size.w / photo.width, size.h / photo.height) : 0
  const hidden = quiet && !clock.paused && clock.phase === 'pose' && ready
  const total = setup.count === Infinity ? '' : ` of ${setup.count}`

  return (
    <div
      ref={box}
      className={`pose${hidden ? ' quiet' : ''}`}
      // A clicked button gives the focus back, so the space bar goes on pausing. Keyboard use keeps its focus.
      onClick={(e) => e.detail > 0 && (e.target as Element).closest('button')?.blur()}
      onPointerMove={(e) => e.pointerType === 'mouse' && wakeControls()}
      onPointerDown={(e) => {
        const onControl = (e.target as Element).closest('button, a')
        // A tap on the picture shows the controls, or puts them away again.
        if (!onControl && !quiet && e.pointerType !== 'mouse') {
          clearTimeout(hideTimer.current)
          setQuiet(true)
        } else wakeControls()
      }}
    >
      {photo && (
        <div className="frame">
          <div className="hold" style={{ width: photo.width * k, height: photo.height * k }}>
            <img key={photo.id} src={photo.src} alt={photo.alt} crossOrigin={photo.source === 'pexels' ? 'anonymous' : undefined} style={{ transform: p.flip ? 'scaleX(-1)' : undefined, filter: p.grayscale ? 'grayscale(1)' : undefined }} />
            <GridLines mode={p.grid} />
          </div>
        </div>
      )}
      {!photo && (
        <div className="stage-msg">
          {problem ? (
            <div className="note strong stack" style={{ color: '#fff' }}>
              <p>{problem}</p>
              <div className="row">
                <a className="btn primary" href={href('photos')}>Photos</a>
                <a className="btn ghost" href={href('settings')}>Settings</a>
              </div>
            </div>
          ) : <div className="spin" role="status" aria-label="Loading the photo" />}
        </div>
      )}
      {clock.phase === 'gap' && (
        <div className="gapcard" role="status">
          <p>Next pose in</p>
          <p className="n"><TimeLeft clock={clock} /></p>
          <p>Turn the page. Pose {clock.index + 1}{total}</p>
        </div>
      )}
      <div className="top">
        <span className="badge num time">
          {clock.index + 1}{total} · <TimeLeft clock={clock} />
          {clock.paused && ' · Paused'}
        </span>
        <span className="row">
          {problem && photo && <span className="badge">{problem}</span>}
          {wake === 'unavailable' && <span className="badge">Screen may sleep</span>}
          <Button icon="stop" onClick={() => void finish()}>End</Button>
        </span>
      </div>
      {clock.away && (
        <div className="stage-msg" style={{ zIndex: 6 }}>
          <div className="note strong stack" style={{ color: '#fff' }}>
            <p>You were away for more than a whole pose, so I paused here.</p>
            <Button kind="primary" icon="play" onClick={toggle}>Carry on</Button>
          </div>
        </div>
      )}
      {photo && clock.phase === 'pose' && <PhotoCredit photo={photo} />}
      <div className="hud">
        <Button icon="prev" label="Previous" onClick={back} disabled={clock.index === 0} />
        <Button icon={clock.paused ? 'play' : 'pause'} kind="primary" label={clock.paused ? 'Resume' : 'Pause'} onClick={toggle} />
        <Button icon="next" label="Skip" onClick={skip} />
        <Button icon="flip" aria-pressed={p.flip} onClick={() => updatePractice({ flip: !p.flip })}>Flip</Button>
        <Button icon="gray" aria-pressed={p.grayscale} onClick={() => updatePractice({ grayscale: !p.grayscale })}>Gray</Button>
        <Button icon="grid" aria-pressed={p.grid !== 'off'} onClick={() => updatePractice({ grid: GRID_NEXT[p.grid] })}>Grid {GRID_NAMES[p.grid]}</Button>
      </div>
      <TimeBar clock={clock} />
    </div>
  )
}
