// Builds public/starter/ from the hand-picked list in tools/starter-photos.json:
//   [{ "id", "subject", "title", "file": "File:Name on Wikimedia Commons.jpg", "crop"?: [left, top, width, height] as fractions }]
// Skips photos that are already there.
//
// Wikimedia's robot policy (https://w.wiki/4wJS) asks scripts to say how their operator can be reached, and refuses
// those that don't. Set it yourself; it is sent to Wikimedia and stored nowhere:
//   STARTER_CONTACT="you@example.com" node tools/starter-photos.mjs
// The script goes slowly, waits when told to, and stops at once if the policy refuses it.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const OUT = 'public/starter'
const LONG = 1600
const contact = process.env.STARTER_CONTACT
if (!contact) {
  console.error('Set STARTER_CONTACT to an email address or web page first. See the top of this file.')
  process.exit(1)
}
const agent = `starter-pack-script/1.0 (${contact})`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
mkdirSync(OUT, { recursive: true })

/** curl, because it follows the system's proxy settings. */
async function get(url) {
  for (let i = 0; i < 6; i++) {
    const r = spawnSync('curl', ['-sSL', '--max-time', '90', '-A', agent, '-w', '\n%{http_code} %header{retry-after}', url], { maxBuffer: 2e8 })
    const cut = r.stdout.lastIndexOf(10)
    const [code, wait] = r.stdout.subarray(cut + 1).toString().split(' ')
    if (code === '200') return r.stdout.subarray(0, cut)
    if (/robot policy/i.test(r.stdout.subarray(0, cut).toString())) throw new Error('Wikimedia refused this script under its robot policy, https://w.wiki/4wJS. Not trying again.')
    if (!['429', '500', '502', '503', '504'].includes(code)) throw new Error(`${code} for ${url}`)
    await sleep(Math.min(120, Number(wait) || 5) * 1000 + 1000)
  }
  throw new Error(`gave up on ${url}`)
}

const plain = (html = '') => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const list = JSON.parse(readFileSync('tools/starter-photos.json', 'utf8'))
const credits = existsSync(`${OUT}/credits.json`) ? JSON.parse(readFileSync(`${OUT}/credits.json`, 'utf8')) : []

for (const p of list) {
  if (credits.some((c) => c.id === p.id && c.from === p.file) && existsSync(`${OUT}/${p.id}.jpg`)) continue
  const params = new URLSearchParams({ action: 'query', format: 'json', titles: p.file, prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '1920', iiextmetadatafilter: 'LicenseShortName|Artist' })
  const info = Object.values(JSON.parse((await get(`https://commons.wikimedia.org/w/api.php?${params}`)).toString()).query.pages)[0]?.imageinfo?.[0]
  if (!info) throw new Error(`${p.file} was not found`)
  const license = info.extmetadata.LicenseShortName?.value ?? ''
  if (!/CC0|Public domain|^PD/i.test(license)) throw new Error(`${p.file} is ${license || 'of unknown license'}: only CC0 and public domain are allowed`)
  // The image server also answers on the older address.
  const data = await get(info.thumburl.replace('thumb.wikimedia.org', 'upload.wikimedia.org').replace(/\?.*/, ''))
  let img = sharp(data).rotate()
  if (p.crop) {
    const { width, height } = await sharp(data).metadata()
    const [left, top, w, h] = p.crop
    img = img.extract({ left: Math.round(left * width), top: Math.round(top * height), width: Math.round(w * width), height: Math.round(h * height) })
  }
  const full = await img.resize(LONG, LONG, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toBuffer({ resolveWithObject: true })
  writeFileSync(`${OUT}/${p.id}.jpg`, full.data)
  await sharp(full.data).resize(360, 360, { fit: 'inside' }).jpeg({ quality: 76, mozjpeg: true }).toFile(`${OUT}/${p.id}-small.jpg`)
  const entry = { id: p.id, subject: p.subject, file: `${p.id}.jpg`, thumb: `${p.id}-small.jpg`, width: full.info.width, height: full.info.height, title: p.title, author: p.author ?? plain(info.extmetadata.Artist?.value), license: /CC0/.test(license) ? 'CC0' : 'Public domain', source: info.descriptionurl, site: 'Wikimedia Commons', from: p.file }
  const at = credits.findIndex((c) => c.id === p.id)
  if (at >= 0) credits[at] = entry
  else credits.push(entry)
  writeFileSync(`${OUT}/credits.json`, JSON.stringify(credits, null, 2) + '\n')
  console.log(p.id, full.info.width, full.info.height, license)
  await sleep(1500)
}
const order = list.map((p) => p.id)
writeFileSync(`${OUT}/credits.json`, JSON.stringify(credits.filter((c) => order.includes(c.id)).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)), null, 2) + '\n')
console.log(`${credits.length} photos`)
