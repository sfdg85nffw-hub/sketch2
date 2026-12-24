import { describe, expect, it } from 'vitest'
import { PexelsError, searchPexels, type PexelsPage } from '../src/lib/photos/pexels'
import { PHRASES } from '../src/lib/photos/phrases'
import { MemorySeen, PhotoPicker } from '../src/lib/photos/picker'
import type { Photo, PhotoSource } from '../src/lib/photos/types'
import type { Subject } from '../src/lib/settings'

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}
const photo = (id: string, subject: Subject, source: PhotoSource = 'starter'): Photo => ({
  id: `${source}:${id}`, source, subject, src: id, thumb: id, width: 1, height: 1, alt: id,
})
const pack = (n: number, subject: Subject, source: PhotoSource = 'starter') =>
  Array.from({ length: n }, (_, i) => photo(`${subject}-${i}`, subject, source))

describe('PhotoPicker', () => {
  it.each([1, 2, 3, 4, 5])('shows everything once before repeating (seed %i)', async (seed) => {
    const picker = new PhotoPicker({ subject: 'gesture', local: pack(12, 'gesture'), seen: new MemorySeen(), random: rng(seed) })
    for (let round = 0; round < 3; round++) {
      const ids = []
      for (let i = 0; i < 12 - (round ? 1 : 0); i++) ids.push((await picker.next())?.id)
      expect(new Set(ids).size).toBe(ids.length)
    }
  })

  it('never shows the same photo twice in a row when it starts over', async () => {
    const picker = new PhotoPicker({ subject: 'gesture', local: pack(3, 'gesture'), seen: new MemorySeen(), random: rng(9) })
    let last: string | undefined
    for (let i = 0; i < 60; i++) {
      const id = (await picker.next())?.id
      expect(id).not.toBe(last)
      last = id
    }
  })

  it('remembers what was seen in earlier sessions', async () => {
    const local = pack(5, 'portraits')
    const seen = new MemorySeen(local.slice(0, 4).map((p) => p.id))
    const picker = new PhotoPicker({ subject: 'portraits', local, seen, random: rng(3) })
    expect((await picker.next())?.id).toBe(local[4]?.id)
  })

  it('stays on the subject, and mixed covers all three', async () => {
    const local = [...pack(6, 'gesture'), ...pack(6, 'portraits'), ...pack(6, 'architecture')]
    const one = new PhotoPicker({ subject: 'architecture', local, seen: new MemorySeen(), random: rng(1) })
    for (let i = 0; i < 6; i++) expect((await one.next())?.subject).toBe('architecture')
    const mixed = new PhotoPicker({ subject: 'mixed', local, seen: new MemorySeen(), random: rng(1) })
    const all = []
    for (let i = 0; i < 18; i++) all.push(await mixed.next())
    expect(new Set(all.map((p) => p?.id)).size).toBe(18)
    expect(new Set(all.slice(0, 8).map((p) => p?.subject)).size).toBe(3)
  })

  it('goes through every Pexels page of every phrase before repeating', async () => {
    const phrases = { gesture: ['a', 'b'], portraits: [], architecture: [] }
    const pages: Record<string, number> = { a: 3, b: 1 }
    const asked: string[] = []
    const pexels = async (phrase: string, page: number, subject: Subject): Promise<PexelsPage> => {
      asked.push(`${phrase}${page}`)
      const total = pages[phrase] ?? 0
      return {
        totalPages: total,
        photos: page > total ? [] : [0, 1, 2].map((i) => photo(`${phrase}${page}-${i}`, subject, 'pexels')),
      }
    }
    const picker = new PhotoPicker({
      subject: 'gesture', local: pack(2, 'gesture'), pexels, phrases, seen: new MemorySeen(), random: rng(5), hourlyBudget: 1e6,
    })
    const ids = []
    for (let i = 0; i < 14; i++) ids.push((await picker.next())?.id)
    expect(new Set(ids).size).toBe(14)
    expect(await picker.next()).not.toBeNull()
    expect(new Set(asked).size).toBeGreaterThan(3)
  })

  it('falls back to local photos and reports it when Pexels fails', async () => {
    const picker = new PhotoPicker({
      subject: 'gesture', local: pack(4, 'gesture'), seen: new MemorySeen(), random: rng(2),
      pexels: async () => { throw new PexelsError('key') },
    })
    const ids = []
    for (let i = 0; i < 4; i++) ids.push((await picker.next())?.id)
    expect(new Set(ids).size).toBe(4)
    expect(picker.problem?.kind).toBe('key')
  })

  it('uses the reserve only when the chosen sources have nothing', async () => {
    let up = true
    const pexels = (_: string, page: number): Promise<PexelsPage> =>
      up ? Promise.resolve({ photos: [photo(`p${page}`, 'gesture', 'pexels')], totalPages: 8 }) : Promise.reject(new PexelsError('offline'))
    const options = { subject: 'gesture' as const, local: [], reserve: pack(4, 'gesture'), pexels, phrases: { gesture: ['one'], portraits: [], architecture: [] }, random: rng(2) }
    const picker = new PhotoPicker({ ...options, seen: new MemorySeen() })
    for (let i = 0; i < 20; i++) expect((await picker.next())?.source).toBe('pexels')
    up = false
    const cut = new PhotoPicker({ ...options, seen: new MemorySeen() })
    const ids = [await cut.next(), await cut.next(), await cut.next(), await cut.next()].map((p) => p?.id)
    expect(ids.every((i) => i?.startsWith('starter:'))).toBe(true)
    expect(new Set(ids).size).toBe(4)
    expect(cut.problem?.kind).toBe('offline')
  })

  it('stops searching at the hourly budget and uses pages it already has', async () => {
    let calls = 0
    const picker = new PhotoPicker({
      subject: 'gesture', local: [], seen: new MemorySeen(), random: rng(4), hourlyBudget: 3, now: () => 0,
      pexels: async (phrase, page, s) => {
        calls++
        return { totalPages: 50, photos: Array.from({ length: 40 }, (_, i) => photo(`${phrase}${page}-${i}`, s, 'pexels')) }
      },
    })
    const ids = []
    for (let i = 0; i < 60; i++) ids.push((await picker.next())?.id)
    expect(calls).toBe(3)
    expect(new Set(ids).size).toBe(60)
  })
})

describe('Pexels', () => {
  it('has about 25 varied phrases per subject', () => {
    for (const list of Object.values(PHRASES)) {
      expect(list.length).toBeGreaterThanOrEqual(25)
      expect(new Set(list).size).toBe(list.length)
    }
  })

  it('sends the key in the Authorization header and reads the credit', async () => {
    let url = ''
    let auth: string | null = null
    const fake = (async (u: string, init?: RequestInit) => {
      url = u
      auth = new Headers(init?.headers).get('Authorization')
      return new Response(JSON.stringify({
        total_results: 95,
        photos: [{ id: 7, width: 10, height: 20, url: 'https://www.pexels.com/photo/7/', alt: '', photographer: 'Ana', src: { original: 'https://images.pexels.com/photos/7/a.jpeg', large2x: '', large: '', medium: 'm' } }],
      }))
    }) as typeof fetch
    const page = await searchPexels({ key: 'k', phrase: 'old man', page: 2, subject: 'portraits', orientation: 'portrait' }, fake)
    expect(auth).toBe('k')
    expect(url).toContain('query=old+man')
    expect(url).toContain('orientation=portrait')
    expect(page.totalPages).toBe(3)
    expect(page.photos[0]?.credit).toMatchObject({ name: 'Ana', site: 'Pexels', url: 'https://www.pexels.com/photo/7/' })
  })

  it.each([[401, 'key'], [429, 'limit'], [500, 'server']] as const)('explains status %i', async (status, kind) => {
    const fake = (async () => new Response('', { status })) as typeof fetch
    await expect(searchPexels({ key: 'k', phrase: 'x', page: 1, subject: 'gesture' }, fake)).rejects.toMatchObject({ kind })
  })
})
