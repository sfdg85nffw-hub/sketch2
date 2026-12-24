import type { Subject, SubjectChoice } from '../settings'
import { PexelsError, type PexelsPage } from './pexels'
import { PHRASES } from './phrases'
import type { Photo, PhotoSource } from './types'

export interface SeenStore {
  has(id: string): boolean
  add(id: string): void
  /** Forget these ids so they can come round again. */
  forget(ids: (id: string) => boolean): void
}

export class MemorySeen implements SeenStore {
  readonly ids: Set<string>
  constructor(ids: Iterable<string> = []) {
    this.ids = new Set(ids)
  }
  has(id: string) {
    return this.ids.has(id)
  }
  add(id: string) {
    this.ids.add(id)
  }
  forget(match: (id: string) => boolean) {
    for (const id of [...this.ids]) if (match(id)) this.ids.delete(id)
  }
}

export interface PickerOptions {
  subject: SubjectChoice
  /** Photos already on the device: uploads and the starter pack. */
  local: Photo[]
  /** Only used when the chosen sources have nothing to give, for example when Pexels can't be reached. */
  reserve?: Photo[]
  /** Leave out to not use Pexels. */
  pexels?: (phrase: string, page: number, subject: Subject) => Promise<PexelsPage>
  seen: SeenStore
  random?: () => number
  now?: () => number
  /** Searches per hour before falling back to pages already loaded. */
  hourlyBudget?: number
  phrases?: Record<Subject, readonly string[]>
}

const SUBJECTS: Subject[] = ['gesture', 'portraits', 'architecture']
const FIRST_PAGE_GUESS = 8

interface PhraseState {
  totalPages: number | null
  spent: Set<number>
}

/**
 * Hands out photos in random order and never repeats one until every photo
 * the chosen sources can offer has been seen.
 */
export class PhotoPicker {
  private readonly o: PickerOptions
  private readonly random: () => number
  private readonly now: () => number
  private readonly phrases = new Map<string, PhraseState>()
  private readonly loaded = new Map<Subject, Photo[]>()
  private requests: number[] = []
  private last: string | null = null
  /** The most recent Pexels problem, for the screen to report. */
  problem: PexelsError | null = null
  private pexelsOff = false
  private reserve: PhotoPicker | null = null

  constructor(options: PickerOptions) {
    this.o = options
    this.random = options.random ?? Math.random
    this.now = options.now ?? Date.now
  }

  private choose<T>(list: readonly T[]): T {
    return list[Math.min(list.length - 1, Math.floor(this.random() * list.length))] as T
  }

  async next(): Promise<Photo | null> {
    const wanted = this.o.subject === 'mixed' ? SUBJECTS : [this.o.subject]
    const photo = (await this.unseen(wanted)) ?? (await this.startOver(wanted))
    if (photo) {
      this.last = photo.id
      this.o.seen.add(photo.id)
      return photo
    }
    if (!this.o.reserve?.length) return null
    this.reserve ??= new PhotoPicker({ subject: this.o.subject, local: this.o.reserve, seen: this.o.seen, random: this.random })
    return this.reserve.next()
  }

  private async unseen(wanted: Subject[]): Promise<Photo | null> {
    // Subjects in random order; within one, sources in random order. The first with something new wins.
    for (const subject of this.shuffle(wanted)) {
      const sources: PhotoSource[] = []
      for (const s of ['uploads', 'starter'] as const) {
        if (this.o.local.some((p) => p.source === s && p.subject === subject)) sources.push(s)
      }
      // Pexels is far larger than the other two, so it gets most of the turns.
      if (this.o.pexels && !this.pexelsOff) sources.push('pexels')
      const order = this.shuffle(sources)
      if (sources.includes('pexels') && this.random() < 0.6) {
        order.splice(order.indexOf('pexels'), 1)
        order.unshift('pexels')
      }
      for (const source of order) {
        const photo =
          source === 'pexels'
            ? await this.fromPexels(subject)
            : this.pick(this.o.local.filter((p) => p.source === source && p.subject === subject))
        if (photo) return photo
      }
    }
    return null
  }

  private pick(pool: Photo[]): Photo | null {
    const fresh = pool.filter((p) => !this.o.seen.has(p.id))
    return fresh.length ? this.choose(fresh) : null
  }

  private shuffle<T>(list: readonly T[]): T[] {
    const a = [...list]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.min(i, Math.floor(this.random() * (i + 1)))
      ;[a[i], a[j]] = [a[j] as T, a[i] as T]
    }
    return a
  }

  private state(key: string): PhraseState {
    let s = this.phrases.get(key)
    if (!s) this.phrases.set(key, (s = { totalPages: null, spent: new Set() }))
    return s
  }

  private async fromPexels(subject: Subject): Promise<Photo | null> {
    const list = (this.o.phrases ?? PHRASES)[subject]
    for (;;) {
      const hourAgo = this.now() - 3_600_000
      this.requests = this.requests.filter((t) => t > hourAgo)
      if (this.requests.length >= (this.o.hourlyBudget ?? 150)) {
        return this.pick(this.loaded.get(subject) ?? [])
      }
      const open = list.filter((phrase) => {
        const s = this.state(`${subject}|${phrase}`)
        return s.totalPages === null || s.spent.size < s.totalPages
      })
      if (open.length === 0) return null
      const phrase = this.choose(open)
      const s = this.state(`${subject}|${phrase}`)
      const pages: number[] = []
      for (let i = 1; i <= (s.totalPages ?? FIRST_PAGE_GUESS); i++) if (!s.spent.has(i)) pages.push(i)
      if (pages.length === 0) {
        s.totalPages = s.spent.size
        continue
      }
      const page = this.choose(pages)
      let result: PexelsPage
      try {
        this.requests.push(this.now())
        result = await (this.o.pexels as NonNullable<PickerOptions['pexels']>)(phrase, page, subject)
        this.problem = null
      } catch (e) {
        this.problem = e instanceof PexelsError ? e : new PexelsError('server')
        if (this.problem.kind === 'key') this.pexelsOff = true
        return this.pick(this.loaded.get(subject) ?? [])
      }
      s.totalPages = result.totalPages
      this.loaded.set(subject, [...(this.loaded.get(subject) ?? []), ...result.photos])
      const photo = this.pick(result.photos)
      if (photo) return photo
      s.spent.add(page)
      for (const p of [...s.spent]) if (p > result.totalPages) s.spent.delete(p)
    }
  }

  /** Everything has been seen: forget it all, apart from the photo just shown. */
  private async startOver(wanted: Subject[]): Promise<Photo | null> {
    const pool = new Set(this.o.local.filter((p) => wanted.includes(p.subject)).map((p) => p.id))
    for (const s of wanted) for (const p of this.loaded.get(s) ?? []) pool.add(p.id)
    if (pool.size === 0) return null
    this.phrases.forEach((s) => s.spent.clear())
    this.o.seen.forget((id) => pool.has(id) && (id !== this.last || pool.size === 1))
    return this.unseen(wanted)
  }
}
