import { useEffect, useMemo, useRef, useState } from 'react'
import { findHead, type HeadState } from '../loomis/find'
import type { HeadFit } from '../loomis/fit'
import { imagePixels } from '../photos/image'
import type { Subject } from '../settings'
import type { Request, Result } from './engine'
import type { FromWorker, ToWorker } from './worker'

export interface PlanState {
  result: Result | null
  head: HeadState | null
  busy: boolean
  error: string | null
}

/** Long side of the picture the plan is worked out on. */
const SIZE = 900

/** Keeps a worker per photo and asks it for a new plan whenever the request changes. `request` null waits. */
export function usePlan(id: string | undefined, img: HTMLImageElement | null, subject: Subject | null, request: Request | null): PlanState {
  const worker = useRef<Worker | null>(null)
  const [head, setHead] = useState<HeadState | null>(null)
  const [ready, setReady] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(0)
  const [asked, setAsked] = useState(0)
  const last = useRef(0)

  useEffect(() => {
    setReady(false)
    setResult(null)
    setHead(null)
    setError(null)
    if (!id || !img) return
    let live = true
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    w.onmessage = (e: MessageEvent<FromWorker>) => {
      if (!live) return
      setDone(e.data.id)
      if (e.data.id === last.current) setResult(e.data.result)
    }
    w.onerror = () => live && setError('This photo could not be worked out. Try another one.')
    void (async () => {
      const h = await findHead(id, img).catch(() => null)
      if (!live) return
      const px = imagePixels(img, SIZE)
      const k = px.width / img.naturalWidth
      const seen = h && h.source !== 'none' ? h.fit : null
      const fit: HeadFit | null = seen && { ...seen, center: [seen.center[0] * k, seen.center[1] * k], radius: seen.radius * k }
      w.postMessage({ type: 'photo', px: { data: px.data, width: px.width, height: px.height }, fit, person: h?.person ?? false, subject } satisfies ToWorker)
      setHead(h)
      setReady(true)
    })()
    return () => {
      live = false
      w.terminate()
      worker.current = null
    }
  }, [id, img, subject])

  const key = useMemo(() => JSON.stringify(request), [request])
  useEffect(() => {
    if (!ready || !request) return
    // Dragging a slider asks many times a second. Only the latest matters.
    const t = setTimeout(() => {
      last.current++
      setAsked(last.current)
      worker.current?.postMessage({ type: 'plan', id: last.current, request } satisfies ToWorker)
    }, result ? 120 : 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the request; a new result must not ask again
  }, [ready, key])

  return { result, head, busy: Boolean(id && img) && !error && (!ready || asked !== done || !result), error }
}
