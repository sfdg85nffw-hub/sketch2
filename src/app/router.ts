import { useSyncExternalStore } from 'react'

export interface Route {
  path: string
  params: URLSearchParams
}

function parse(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?')
  return { path: path || 'practice', params: new URLSearchParams(query) }
}

let route = parse(location.hash)
const listeners = new Set<() => void>()

addEventListener('hashchange', () => {
  route = parse(location.hash)
  listeners.forEach((l) => l())
})

export function href(path: string, params?: Record<string, string | undefined>): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined) q.set(k, v)
  const s = q.toString()
  return `#/${path}${s ? `?${s}` : ''}`
}

export function navigate(path: string, params?: Record<string, string | undefined>, replace = false): void {
  const to = href(path, params)
  if (replace) {
    history.replaceState(null, '', to)
    route = parse(to)
    listeners.forEach((l) => l())
  } else location.hash = to
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => route,
  )
}
