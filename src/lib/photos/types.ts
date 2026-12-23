import type { Subject } from '../settings'

export type PhotoSource = 'pexels' | 'uploads' | 'starter'

export interface PhotoCredit {
  /** Photographer or author as credited by the source. */
  name: string
  /** Page for this photo at its source. */
  url: string
  site: string
  license: string
}

export interface Photo {
  /** `source:key`, stable across sessions. */
  id: string
  source: PhotoSource
  subject: Subject
  src: string
  thumb: string
  width: number
  height: number
  alt: string
  credit?: PhotoCredit
}
