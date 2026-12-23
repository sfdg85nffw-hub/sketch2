import type { Subject } from '../settings'
import type { Photo } from './types'

const PER_PAGE = 40
/** Pexels stops serving results past roughly this many. */
const MAX_RESULTS = 8000

export type PexelsFailure = 'key' | 'limit' | 'offline' | 'server'

export class PexelsError extends Error {
  constructor(readonly kind: PexelsFailure) {
    super(PEXELS_MESSAGES[kind])
  }
}

export const PEXELS_MESSAGES: Record<PexelsFailure, string> = {
  key: 'Pexels did not accept your key. Check it in Settings.',
  limit: 'The Pexels hourly limit is used up. It resets within an hour.',
  offline: 'Pexels can’t be reached. You may be offline.',
  server: 'Pexels had a problem answering.',
}

interface PexelsPhoto {
  id: number
  width: number
  height: number
  url: string
  alt: string | null
  photographer: string
  src: { original: string; large2x: string; large: string; medium: string }
}

export interface PexelsPage {
  photos: Photo[]
  totalPages: number
}

export interface PexelsQuery {
  key: string
  phrase: string
  page: number
  subject: Subject
  orientation?: 'landscape' | 'portrait' | undefined
}

export function toPhoto(p: PexelsPhoto, subject: Subject): Photo {
  // Ask the image server for a size that is sharp on a tablet without being the original.
  const src = `${p.src.original}?auto=compress&cs=tinysrgb&w=1800&h=1800&fit=max`
  return {
    id: `pexels:${p.id}`,
    source: 'pexels',
    subject,
    src,
    thumb: p.src.medium,
    width: p.width,
    height: p.height,
    alt: p.alt?.trim() || 'Photo from Pexels',
    credit: { name: p.photographer, url: p.url, site: 'Pexels', license: 'Pexels License' },
  }
}

export async function searchPexels(q: PexelsQuery, fetcher: typeof fetch = fetch): Promise<PexelsPage> {
  const params = new URLSearchParams({ query: q.phrase, page: String(q.page), per_page: String(PER_PAGE) })
  if (q.orientation) params.set('orientation', q.orientation)
  let res: Response
  try {
    res = await fetcher(`https://api.pexels.com/v1/search?${params}`, { headers: { Authorization: q.key } })
  } catch {
    throw new PexelsError('offline')
  }
  if (res.status === 401 || res.status === 403) throw new PexelsError('key')
  if (res.status === 429) throw new PexelsError('limit')
  if (!res.ok) throw new PexelsError('server')
  const body = (await res.json()) as { photos: PexelsPhoto[]; total_results: number }
  return {
    photos: body.photos.map((p) => toPhoto(p, q.subject)),
    totalPages: Math.max(1, Math.ceil(Math.min(body.total_results, MAX_RESULTS) / PER_PAGE)),
  }
}
