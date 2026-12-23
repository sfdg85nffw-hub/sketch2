import { useMemo, useSyncExternalStore } from 'react'
import { db, type CalibrationRecord } from '../db'
import { useSettings } from '../settings'
import { buildPalette, colorantsOf, type Palette } from './recipes'

let current: CalibrationRecord | null = null
let asked = false
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((l) => l())

async function load(): Promise<void> {
  try {
    current = (await (await db()).get('calibration', 'current')) ?? null
  } catch {
    current = null
  }
  tell()
}

export function useCalibration(): CalibrationRecord | null {
  return useSyncExternalStore((l) => {
    listeners.add(l)
    if (!asked) {
      asked = true
      void load()
    }
    return () => listeners.delete(l)
  }, () => current)
}

export async function saveCalibration(paints: CalibrationRecord['paints']): Promise<void> {
  current = { id: 'current', at: Date.now(), paints }
  tell()
  await (await db()).put('calibration', current)
}
export async function clearCalibration(): Promise<void> {
  current = null
  tell()
  await (await db()).delete('calibration', 'current')
}

/** Every mix the user's own box can make. Rebuilt only when the box or the calibration changes. */
export function usePalette(): Palette {
  const { box } = useSettings()
  const calibration = useCalibration()
  return useMemo(() => buildPalette(colorantsOf(box, calibration)), [box, calibration])
}
