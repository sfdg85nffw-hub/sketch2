import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Photo } from './photos/types'
import type { Subject, SubjectChoice } from './settings'

export interface UploadRecord {
  id: string
  name: string
  subject: Subject
  blob: Blob
  thumb: Blob
  width: number
  height: number
  addedAt: number
}

export interface SessionRecord {
  id: string
  at: number
  subject: SubjectChoice
  minutes: number
  poses: { photoId: string; seconds: number }[]
}

export interface CalibrationRecord {
  id: 'current'
  at: number
  /** Measured sRGB hex per paint key, full strength and diluted. */
  paints: Record<string, { full: string; diluted?: string }>
}

interface Schema extends DBSchema {
  uploads: { key: string; value: UploadRecord }
  /** Pexels photos met before, so links and the contact sheet still work. */
  remote: { key: string; value: Photo }
  seen: { key: string; value: { id: string; at: number } }
  sessions: { key: string; value: SessionRecord; indexes: { at: number } }
  calibration: { key: string; value: CalibrationRecord }
  /** Hand corrections, keyed `tool:photoId`. */
  fits: { key: string; value: { key: string; data: unknown } }
}

let opening: Promise<IDBPDatabase<Schema>> | null = null

export function db(): Promise<IDBPDatabase<Schema>> {
  opening ??= openDB<Schema>('sketchbook-side', 1, {
    upgrade(d) {
      d.createObjectStore('uploads', { keyPath: 'id' })
      d.createObjectStore('remote', { keyPath: 'id' })
      d.createObjectStore('seen', { keyPath: 'id' })
      d.createObjectStore('sessions', { keyPath: 'id' }).createIndex('at', 'at')
      d.createObjectStore('calibration', { keyPath: 'id' })
      d.createObjectStore('fits', { keyPath: 'key' })
    },
  }).catch((e: unknown) => {
    opening = null
    throw e
  })
  return opening
}

export async function loadFit<T>(tool: string, photoId: string): Promise<T | null> {
  try {
    const row = await (await db()).get('fits', `${tool}:${photoId}`)
    return (row?.data as T | undefined) ?? null
  } catch {
    return null
  }
}

export async function saveFit(tool: string, photoId: string, data: unknown): Promise<void> {
  try {
    await (await db()).put('fits', { key: `${tool}:${photoId}`, data })
  } catch {
    // Losing a correction is better than losing the screen.
  }
}

export async function clearFit(tool: string, photoId: string): Promise<void> {
  try {
    await (await db()).delete('fits', `${tool}:${photoId}`)
  } catch {
    // Nothing to clear.
  }
}

export async function lastSession(): Promise<SessionRecord | null> {
  try {
    const cursor = await (await db()).transaction('sessions').store.index('at').openCursor(null, 'prev')
    return cursor?.value ?? null
  } catch {
    return null
  }
}
