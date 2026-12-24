import { useEffect, useState } from 'react'
import { db, type UploadRecord } from '../db'
import { getSettings, type Subject, type SubjectChoice } from '../settings'
import { normalizeUpload } from './image'
import { searchPexels } from './pexels'
import { MemorySeen, PhotoPicker } from './picker'
import type { Photo } from './types'

interface StarterEntry {
  id: string
  subject: Subject
  file: string
  thumb: string
  width: number
  height: number
  title: string
  author: string
  license: string
  source: string
  site: string
}

let starter: Promise<Photo[]> | null = null

export function starterPhotos(): Promise<Photo[]> {
  starter ??= fetch(`${import.meta.env.BASE_URL}starter/credits.json`)
    .then((r) => {
      if (!r.ok) throw new Error('The starter photos could not be loaded.')
      return r.json() as Promise<StarterEntry[]>
    })
    .then((list) =>
      list.map((e): Photo => ({
        id: `starter:${e.id}`,
        source: 'starter',
        subject: e.subject,
        src: `${import.meta.env.BASE_URL}starter/${e.file}`,
        thumb: `${import.meta.env.BASE_URL}starter/${e.thumb}`,
        width: e.width,
        height: e.height,
        alt: e.title,
        credit: { name: e.author, url: e.source, site: e.site, license: e.license },
      })),
    )
    .catch((e: unknown) => {
      starter = null
      throw e
    })
  return starter
}

const urls = new Map<string, { src: string; thumb: string }>()

function uploadToPhoto(u: UploadRecord): Photo {
  let made = urls.get(u.id)
  if (!made) {
    made = { src: URL.createObjectURL(u.blob), thumb: URL.createObjectURL(u.thumb) }
    urls.set(u.id, made)
  }
  return {
    id: `uploads:${u.id}`,
    source: 'uploads',
    subject: u.subject,
    ...made,
    width: u.width,
    height: u.height,
    alt: u.name,
  }
}

const uploadListeners = new Set<() => void>()

export async function uploadedPhotos(): Promise<Photo[]> {
  const rows = await (await db()).getAll('uploads')
  return rows.sort((a, b) => b.addedAt - a.addedAt).map(uploadToPhoto)
}

export async function addUpload(file: File, subject: Subject): Promise<Photo> {
  const made = await normalizeUpload(file)
  const record: UploadRecord = {
    id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: file.name.replace(/\.[^.]+$/, '') || 'My photo',
    subject,
    ...made,
    addedAt: Date.now(),
  }
  await (await db()).put('uploads', record)
  uploadListeners.forEach((l) => l())
  return uploadToPhoto(record)
}

export async function setUploadSubject(photo: Photo, subject: Subject): Promise<void> {
  const d = await db()
  const row = await d.get('uploads', photo.id.slice('uploads:'.length))
  if (row) await d.put('uploads', { ...row, subject })
  uploadListeners.forEach((l) => l())
}

export async function deleteUpload(photo: Photo): Promise<void> {
  const id = photo.id.slice('uploads:'.length)
  await (await db()).delete('uploads', id)
  const made = urls.get(id)
  if (made) {
    URL.revokeObjectURL(made.src)
    URL.revokeObjectURL(made.thumb)
    urls.delete(id)
  }
  uploadListeners.forEach((l) => l())
}

export async function rememberRemote(photo: Photo): Promise<void> {
  try {
    await (await db()).put('remote', photo)
  } catch {
    // Only means a link to this photo won't survive a reload.
  }
}

export async function findPhoto(id: string): Promise<Photo | null> {
  if (id.startsWith('starter:')) return (await starterPhotos()).find((p) => p.id === id) ?? null
  if (id.startsWith('uploads:')) return (await uploadedPhotos()).find((p) => p.id === id) ?? null
  return (await (await db()).get('remote', id)) ?? null
}

/** Uploads and starter photos, kept up to date as uploads change. */
export function useLocalPhotos(): { photos: Photo[]; ready: boolean; error: string | null } {
  const [state, setState] = useState<{ photos: Photo[]; ready: boolean; error: string | null }>({
    photos: [],
    ready: false,
    error: null,
  })
  useEffect(() => {
    let live = true
    const load = async () => {
      const [mine, pack] = await Promise.allSettled([uploadedPhotos(), starterPhotos()])
      if (!live) return
      setState({
        photos: [
          ...(mine.status === 'fulfilled' ? mine.value : []),
          ...(pack.status === 'fulfilled' ? pack.value : []),
        ],
        ready: true,
        error: pack.status === 'rejected' ? 'The starter photos could not be loaded.' : null,
      })
    }
    void load()
    uploadListeners.add(load)
    return () => {
      live = false
      uploadListeners.delete(load)
    }
  }, [])
  return state
}

/** Seen photos, held in memory and written through to IndexedDB. */
class StoredSeen extends MemorySeen {
  override add(id: string) {
    super.add(id)
    void db()
      .then((d) => d.put('seen', { id, at: Date.now() }))
      .catch(() => undefined)
  }
  override forget(match: (id: string) => boolean) {
    const gone = [...this.ids].filter(match)
    super.forget(match)
    void db()
      .then(async (d) => {
        const tx = d.transaction('seen', 'readwrite')
        await Promise.all([...gone.map((id) => tx.store.delete(id)), tx.done])
      })
      .catch(() => undefined)
  }
}

let seen: Promise<StoredSeen> | null = null
export function seenStore(): Promise<StoredSeen> {
  seen ??= db()
    .then((d) => d.getAllKeys('seen'))
    .catch(() => [] as string[])
    .then((ids) => new StoredSeen(ids))
  return seen
}

export async function createPicker(subject: SubjectChoice): Promise<PhotoPicker> {
  const { sources, pexelsKey, matchScreen } = getSettings()
  const usePexels = sources.pexels && pexelsKey !== ''
  const matches = (p: Photo) => subject === 'mixed' || p.subject === subject
  const pack = await starterPhotos().catch(() => [])
  const mine = sources.uploads ? await uploadedPhotos().catch(() => []) : []
  const local = [...mine, ...(sources.starter ? pack : [])].filter(matches)
  const orientation = matchScreen ? (innerWidth > innerHeight ? 'landscape' : 'portrait') : undefined
  return new PhotoPicker({
    subject,
    local,
    // Never leave the user without photos: the pack steps in when nothing else is left, even if it is switched off.
    reserve: pack.filter(matches),
    seen: await seenStore(),
    ...(usePexels
      ? { pexels: (phrase, page, s) => searchPexels({ key: pexelsKey, phrase, page, subject: s, orientation }) }
      : {}),
  })
}
