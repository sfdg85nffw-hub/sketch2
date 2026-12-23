import { useSyncExternalStore } from 'react'

export interface Offline {
  /** 'insecure' means plain http on another device, where browsers refuse to save apps. */
  state: 'off' | 'insecure' | 'unsupported' | 'saving' | 'ready' | 'partial'
  done: number
  total: number
  /** A newer version is saved and waits for a reload. */
  update: boolean
}

let now: Offline = { state: 'off', done: 0, total: 0, update: false }
const listeners = new Set<() => void>()
const set = (c: Partial<Offline>) => {
  now = { ...now, ...c }
  listeners.forEach((l) => l())
}
let waiting: ServiceWorker | null = null

export function startOffline(): void {
  if (!window.isSecureContext) return set({ state: 'insecure' })
  if (!('serviceWorker' in navigator)) return set({ state: 'unsupported' })
  if (!import.meta.env.PROD) return
  const sw = navigator.serviceWorker
  // The very first visit also gains a controller. Only a swap of versions needs a reload.
  let had = sw.controller !== null
  sw.addEventListener('controllerchange', () => {
    if (had) location.reload()
    had = true
  })
  sw.addEventListener('message', (e: MessageEvent<{ type?: string; done: number; total: number; failed?: boolean }>) => {
    if (e.data.type !== 'offline') return
    const { done, total, failed } = e.data
    set({ done, total, state: done >= total ? 'ready' : failed ? 'partial' : 'saving' })
  })
  void (async () => {
    try {
      const r = await sw.register('./sw.js')
      const watch = (w: ServiceWorker | null) => {
        if (!w) return
        const check = () => {
          if (w.state === 'installed' && sw.controller) {
            waiting = w
            set({ update: true })
          }
        }
        w.addEventListener('statechange', check)
        check()
      }
      watch(r.waiting)
      r.addEventListener('updatefound', () => watch(r.installing))
      const ready = await sw.ready
      ready.active?.postMessage('fill')
      window.addEventListener('online', () => ready.active?.postMessage('fill'))
    } catch {
      set({ state: 'unsupported' })
    }
  })()
}

export const applyUpdate = () => (waiting ? waiting.postMessage('update') : location.reload())

export const useOffline = () =>
  useSyncExternalStore((l) => {
    listeners.add(l)
    return () => listeners.delete(l)
  }, () => now)
