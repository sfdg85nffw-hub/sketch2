// Builds the starter pack in public/starter/ from the hand-picked list in tools/starter-photos.json:
//   { id, subject, title, author, page, image, rights, site, crop?: [left, top, width, height] as fractions }
// Originals are kept in .starter/ (git-ignored), so a second run needs no connection.
//
// Sources: Smithsonian Open Access (CC0, on Amazon's public data service) and the Library of Congress, whose catalog
// states the rights for every photo. Neither needs a key. The Library asks for a slow pace: one photo at a time.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const OUT = 'public/starter'
const CACHE = '.starter'
const LONG = 1600
// The Library of Congress wording for photos such as the Carol M. Highsmith Archive, which she gave to the public domain.
const LICENSES = { CC0: 'CC0', 'No known restrictions on publication.': 'Public domain' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
for (const d of [OUT, CACHE]) mkdirSync(d, { recursive: true })

const list = JSON.parse(readFileSync('tools/starter-photos.json', 'utf8'))
const credits = []
for (const p of list) {
  const license = LICENSES[p.rights]
  if (!license) throw new Error(`${p.id}: "${p.rights}" is not CC0 or public domain`)
  const file = `${CACHE}/${createHash('sha1').update(p.image).digest('hex').slice(0, 12)}.jpg`
  if (!existsSync(file)) {
    // curl, because it follows the system's proxy settings.
    const r = spawnSync('curl', ['-sSfL', '--max-time', '120', '--retry', '2', p.image], { maxBuffer: 2e8 })
    if (r.status !== 0) throw new Error(`${p.id}: ${r.stderr.toString().trim()}`)
    writeFileSync(file, r.stdout)
    await sleep(1000)
  }
  const upright = await sharp(file).rotate().toBuffer({ resolveWithObject: true })
  let img = sharp(upright.data)
  if (p.crop) {
    const [left, top, w, h] = p.crop
    const { width, height } = upright.info
    img = img.extract({ left: Math.round(left * width), top: Math.round(top * height), width: Math.round(w * width), height: Math.round(h * height) })
  }
  const full = await img.toColorspace('srgb').resize(LONG, LONG, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toBuffer({ resolveWithObject: true })
  writeFileSync(`${OUT}/${p.id}.jpg`, full.data)
  await sharp(full.data).resize(360, 360, { fit: 'inside' }).jpeg({ quality: 76, mozjpeg: true }).toFile(`${OUT}/${p.id}-small.jpg`)
  credits.push({
    id: p.id,
    subject: p.subject,
    file: `${p.id}.jpg`,
    thumb: `${p.id}-small.jpg`,
    width: full.info.width,
    height: full.info.height,
    title: p.title,
    author: p.author,
    license,
    rights: p.rights,
    source: p.page,
    site: p.site,
    changes: p.crop ? 'Cropped and resized' : 'Resized',
  })
}
writeFileSync(`${OUT}/credits.json`, JSON.stringify(credits, null, 2) + '\n')
console.log(`${credits.length} photos in ${OUT}/`)
