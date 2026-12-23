import { useSyncExternalStore } from 'react'

export type Subject = 'gesture' | 'portraits' | 'architecture'
export type SubjectChoice = Subject | 'mixed'
export type VisionType = 'unsure' | 'protan' | 'deutan' | 'tritan'
export type Minutes = 1 | 2 | 3 | 5
export type PoseCount = number | 'endless'
export type GridMode = 'off' | 'thirds' | 'quarters'

export interface Pan {
  /** Stable key of the paint in this pan, or 'empty'. */
  paint: string
  /** Name shown to the user, editable. */
  name: string
}

export interface Settings {
  vision: VisionType
  pexelsKey: string
  sources: { pexels: boolean; uploads: boolean; starter: boolean }
  matchScreen: boolean
  practice: {
    subject: SubjectChoice
    minutes: Minutes
    count: PoseCount
    chime: boolean
    gap: boolean
    grayscale: boolean
    flip: boolean
    grid: GridMode
  }
  skullMinutes: Minutes
  /** Rows of pans, left to right. Pan numbers count along the rows. */
  box: Pan[][]
  pen: { thin: number; thick: number; waterproof: boolean }
  drawing: { opacity: number; width: number; ink: 'light' | 'dark' }
}

const pan = (paint: string, name: string): Pan => ({ paint, name })

export const DEFAULT_BOX: Pan[][] = [
  [
    pan('lemon-yellow', 'Lemon Yellow Hue'),
    pan('cadmium-yellow', 'Cadmium Yellow Hue'),
    pan('cadmium-red-pale', 'Cadmium Red Pale Hue'),
    pan('alizarin-crimson', 'Alizarin Crimson Hue'),
    pan('ultramarine', 'Ultramarine'),
    pan('cerulean', 'Cerulean Blue Hue'),
  ],
  [
    pan('viridian', 'Viridian Hue'),
    pan('sap-green', 'Sap Green'),
    pan('yellow-ochre', 'Yellow Ochre'),
    pan('burnt-sienna', 'Burnt Sienna'),
    pan('burnt-umber', 'Burnt Umber'),
    pan('chinese-white', 'Chinese White'),
  ],
]

export const DEFAULT_SETTINGS: Settings = {
  vision: 'unsure',
  pexelsKey: '',
  sources: { pexels: true, uploads: true, starter: true },
  matchScreen: false,
  practice: {
    subject: 'gesture',
    minutes: 2,
    count: 10,
    chime: false,
    gap: false,
    grayscale: false,
    flip: false,
    grid: 'off',
  },
  skullMinutes: 2,
  box: DEFAULT_BOX,
  pen: { thin: 0.4, thick: 2.2, waterproof: false },
  drawing: { opacity: 0.9, width: 3, ink: 'light' },
}

const KEY = 'sketchbook-side.settings'

/** Fill anything missing from saved settings with defaults, one level of nesting deep. */
export function mergeSettings(saved: unknown): Settings {
  const out = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>
  if (saved === null || typeof saved !== 'object') return out as unknown as Settings
  for (const [key, value] of Object.entries(saved as Record<string, unknown>)) {
    if (!(key in out) || value === undefined || value === null) continue
    const base = out[key]
    if (Array.isArray(base)) {
      if (Array.isArray(value) && value.length > 0) out[key] = value
    } else if (typeof base === 'object') {
      if (typeof value === 'object') out[key] = { ...(base as object), ...(value as object) }
    } else if (typeof value === typeof base) {
      out[key] = value
    }
  }
  return out as unknown as Settings
}

function read(): Settings {
  try {
    return mergeSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return structuredClone(DEFAULT_SETTINGS)
  }
}

let current: Settings | null = null
const listeners = new Set<() => void>()

export function getSettings(): Settings {
  current ??= read()
  return current
}

export function updateSettings(change: Partial<Settings> | ((s: Settings) => Partial<Settings>)): void {
  const before = getSettings()
  current = { ...before, ...(typeof change === 'function' ? change(before) : change) }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // Private browsing can refuse storage. Settings then last until the tab closes.
  }
  listeners.forEach((l) => l())
}

export function updatePractice(change: Partial<Settings['practice']>): void {
  updateSettings((s) => ({ practice: { ...s.practice, ...change } }))
}

export function useSettings(): Settings {
  return useSyncExternalStore((l) => {
    listeners.add(l)
    return () => listeners.delete(l)
  }, getSettings)
}
