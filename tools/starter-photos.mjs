// Builds the starter pack in public/starter/ from public-domain and CC0 photos on Wikimedia Commons.
//
//   1. STARTER_CONTACT="you@example.com" node tools/starter-photos.mjs --look
//      fetches everything in starter-candidates.json into .starter/ (git-ignored), to be looked at. It takes a few
//      minutes, and picks up where it stopped when run again.
//   2. Write the chosen ones in tools/starter-photos.json:
//      [{ "id", "subject", "title", "file": "File:….jpg", "crop"?: [left, top, width, height] as fractions }]
//   3. node tools/starter-photos.mjs
//      makes the photos, thumbnails and credits.json. It only goes online for a photo that is not in .starter/ yet.
//
// Wikimedia's robot policy (https://w.wiki/4wJS) asks scripts to say how their operator can be reached, and refuses
// those that don't. The address is sent to Wikimedia only and stored nowhere. The script asks for one thing at a
// time, waits when told to, and stops at once if the policy refuses it.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const OUT = 'public/starter'
const CACHE = '.starter'
const LONG = 1600
const FREE = /CC0|Public domain|^PD/i
const contact = process.env.STARTER_CONTACT
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const plain = (html = '') => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const readJson = (path, fallback) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback)
const writeJson = (path, data) => {
  writeFileSync(`${path}.part`, JSON.stringify(data, null, 2) + '\n')
  renameSync(`${path}.part`, path)
}
mkdirSync(OUT, { recursive: true })
mkdirSync(CACHE, { recursive: true })

/** curl, because it follows the system's proxy settings. */
async function get(url) {
  if (!contact) {
    console.error('Set STARTER_CONTACT to an email address or web page first. See the top of this file.')
    process.exit(1)
  }
  for (let i = 0; i < 6; i++) {
    const r = spawnSync('curl', ['-sSL', '--max-time', '90', '-A', `starter-pack-script/1.0 (${contact})`, '-w', '\n%{http_code} %header{retry-after}', url], { maxBuffer: 2e8 })
    const cut = r.stdout.lastIndexOf(10)
    const body = r.stdout.subarray(0, Math.max(0, cut))
    const [code, wait] = r.stdout.subarray(cut + 1).toString().split(' ')
    if (code === '200') return body
    if (/robot policy/i.test(body.toString())) {
      console.error('Wikimedia refused this script under its robot policy, https://w.wiki/4wJS. Stopped.')
      process.exit(2)
    }
    if (code !== '000' && code !== '429' && !code.startsWith('5')) throw new Error(`${code} for ${url}`)
    await sleep(Math.min(120, Number(wait) || 5) * 1000 + 1000)
  }
  throw new Error(`gave up on ${url}`)
}

/** What Commons knows about some files: named ones, or the next few in a category. */
async function describe(query) {
  const params = new URLSearchParams({ action: 'query', format: 'json', prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '1280', iiextmetadatafilter: 'LicenseShortName|Artist', ...query })
  const pages = Object.values(JSON.parse((await get(`https://commons.wikimedia.org/w/api.php?${params}`)).toString()).query?.pages ?? {})
  return pages.flatMap((p) => {
    const i = p.imageinfo?.[0]
    if (!i || !/jpeg|tiff/.test(i.mime)) return []
    const license = i.extmetadata.LicenseShortName?.value ?? ''
    return [{ file: p.title, width: i.width, height: i.height, thumb: i.thumburl, page: i.descriptionurl, author: plain(i.extmetadata.Artist?.value), license }]
  })
}

const index = readJson(`${CACHE}/index.json`, {})
const cached = (file) => `${CACHE}/${createHash('sha1').update(file).digest('hex').slice(0, 10)}.jpg`

async function fetchPhoto(info) {
  if (!FREE.test(info.license)) throw new Error(`${info.file} is ${info.license || 'of unknown license'}: only CC0 and public domain are allowed`)
  if (info.width <= 960) throw new Error(`${info.file} is too small`)
  // Only sizes Wikimedia lists are served. The image server also answers on the older address.
  const url = info.thumb.replace('thumb.wikimedia.org', 'upload.wikimedia.org').replace(/\?.*/, '')
  const data = await get(info.width > 1280 ? url : url.replace('/commons/', '/commons/thumb/').replace(/\/thumb\/thumb\//, '/thumb/').replace(/([^/]+)$/, (name) => (/^\d+px-/.test(name) ? name.replace(/^\d+px-/, '960px-') : `${name}/960px-${name}`)))
  writeFileSync(cached(info.file), data)
  index[info.file] = info
  writeJson(`${CACHE}/index.json`, index)
  await sleep(1000)
}

async function look() {
  const wanted = readJson('tools/starter-candidates.json', [])
  const lists = readJson(`${CACHE}/lists.json`, {})
  const subjects = {}
  const infos = []
  const named = wanted.filter((c) => c.file)
  for (const c of named) subjects[c.file] = c.subject
  const missing = named.filter((c) => !existsSync(cached(c.file)))
  for (let i = 0; i < missing.length; i += 15) infos.push(...(await describe({ titles: missing.slice(i, i + 15).map((c) => c.file).join('|') })))
  for (const c of wanted.filter((x) => x.category)) {
    const key = `${c.category}/${c.from}`
    if (!lists[key]) {
      lists[key] = (await describe({ generator: 'categorymembers', gcmtitle: `Category:${c.category}`, gcmtype: 'file', gcmlimit: '30', gcmstartsortkeyprefix: c.from })).filter((x) => x.file.slice(5).toLowerCase().startsWith(c.from.toLowerCase()))
      writeJson(`${CACHE}/lists.json`, lists)
      await sleep(1000)
    }
    // Spread over the list, because neighbors are often shots of the same thing.
    const all = lists[key]
    const step = Math.max(1, all.length / c.take)
    for (let i = 0; i < Math.min(c.take, all.length); i++) {
      const x = all[Math.floor(i * step)]
      subjects[x.file] ??= c.subject
      if (!existsSync(cached(x.file))) infos.push(x)
    }
  }
  let n = 0
  for (const info of infos) {
    n++
    try {
      await fetchPhoto({ ...info, subject: subjects[info.file] })
      console.log(`${n} of ${infos.length}: ${info.file.slice(5, 80)}`)
    } catch (e) {
      console.log(`${n} of ${infos.length}: left out, ${e.message}`)
    }
  }
  console.log(`${Object.keys(index).length} photos are in ${CACHE}/, ready to be looked at.`)
}

async function build() {
  const list = readJson('tools/starter-photos.json', [])
  const credits = []
  for (const p of list) {
    if (!existsSync(cached(p.file)) || !index[p.file]) {
      const [info] = await describe({ titles: p.file })
      if (!info) throw new Error(`${p.file} was not found`)
      await fetchPhoto({ ...info, subject: p.subject })
    }
    const info = index[p.file]
    const upright = await sharp(cached(p.file)).rotate().toBuffer({ resolveWithObject: true })
    let img = sharp(upright.data)
    if (p.crop) {
      const [left, top, w, h] = p.crop
      const { width, height } = upright.info
      img = img.extract({ left: Math.round(left * width), top: Math.round(top * height), width: Math.round(w * width), height: Math.round(h * height) })
    }
    const full = await img.toColorspace('srgb').resize(LONG, LONG, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toBuffer({ resolveWithObject: true })
    writeFileSync(`${OUT}/${p.id}.jpg`, full.data)
    await sharp(full.data).resize(360, 360, { fit: 'inside' }).jpeg({ quality: 76, mozjpeg: true }).toFile(`${OUT}/${p.id}-small.jpg`)
    credits.push({ id: p.id, subject: p.subject, file: `${p.id}.jpg`, thumb: `${p.id}-small.jpg`, width: full.info.width, height: full.info.height, title: p.title, author: p.author ?? info.author, license: /CC0/.test(info.license) ? 'CC0' : 'Public domain', source: info.page, site: 'Wikimedia Commons', changes: p.crop ? 'Cropped and resized' : 'Resized' })
  }
  writeJson(`${OUT}/credits.json`, credits)
  console.log(`${credits.length} photos in ${OUT}/`)
}

await (process.argv.includes('--look') ? look() : build())
