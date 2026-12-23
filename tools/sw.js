/* Offline support. `FILES` is filled in by tools/offline.ts at build time: path → [content hash, bytes]. */
const FILES = __FILES__
const CACHE = 'sketchbook-files'
/** Anything larger is fetched after the app is up, so a slow line never holds up the install. */
const HEAVY = 1_500_000

const base = new URL('./', self.location.href)
const keyOf = (path) => new URL(`${path}?v=${FILES[path][0]}`, base).href
const paths = Object.keys(FILES)

async function store(path) {
  const cache = await caches.open(CACHE)
  if (await cache.match(keyOf(path))) return
  const r = await fetch(new URL(path, base), { cache: 'no-cache' })
  if (!r.ok) throw new Error(`${path}: ${r.status}`)
  await cache.put(keyOf(path), r)
}

self.addEventListener('install', (e) => {
  e.waitUntil(Promise.all(paths.filter((p) => FILES[p][1] < HEAVY).map(store)))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const keep = new Set(paths.map(keyOf))
      const cache = await caches.open(CACHE)
      for (const r of await cache.keys()) if (!keep.has(r.url)) await cache.delete(r)
      await self.clients.claim()
    })(),
  )
})

async function count() {
  const cache = await caches.open(CACHE)
  const have = new Set((await cache.keys()).map((r) => r.url))
  return paths.filter((p) => have.has(keyOf(p))).length
}

async function tell(extra = {}) {
  const message = { type: 'offline', done: await count(), total: paths.length, ...extra }
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(message)
}

self.addEventListener('message', (e) => {
  if (e.data === 'update') void self.skipWaiting()
  if (e.data === 'fill')
    e.waitUntil(
      (async () => {
        await tell()
        for (const p of paths) {
          try {
            await store(p)
          } catch {
            await tell({ failed: true })
            return
          }
          if (FILES[p][1] >= HEAVY) await tell()
        }
        await tell()
      })(),
    )
})

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return
  let path = decodeURIComponent(url.pathname.slice(base.pathname.length))
  if (e.request.mode === 'navigate') path = 'index.html'
  if (!Object.hasOwn(FILES, path)) return
  e.respondWith(
    (async () => {
      const hit = await (await caches.open(CACHE)).match(keyOf(path))
      if (hit) return hit
      const r = await fetch(e.request)
      if (r.ok && r.status === 200) {
        const copy = r.clone()
        e.waitUntil(caches.open(CACHE).then((c) => c.put(keyOf(path), copy)).catch(() => undefined))
      }
      return r
    })(),
  )
})
