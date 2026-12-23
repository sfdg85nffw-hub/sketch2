// Makes src/lib/loomis/canonical.json from MediaPipe's canonical face model (Apache 2.0):
// github.com/google-ai-edge/mediapipe/blob/master/mediapipe/modules/face_geometry/data/canonical_face_model.obj
// Coordinates become Loomis units: origin at the ball's center, 1 = the ball's radius,
// x to the viewer's right when the head faces them, y up, z toward the face.
import { readFile, writeFile } from 'node:fs/promises'

const v = (await readFile(process.argv[2], 'utf8'))
  .split('\n')
  .filter((l) => l.startsWith('v '))
  .map((l) => l.trim().split(/\s+/).slice(1, 4).map(Number))
const brow = (v[8][1] + v[9][1]) / 2
// Brow to chin is two thirds of the Loomis face; one third is 2/3 of the ball's radius.
const R = (brow - v[152][1]) * 0.75
const cz = v[9][2] - R
const points = v.map((p) => [p[0] / R, (p[1] - brow) / R, (p[2] - cz) / R].map((n) => Math.round(n * 1000) / 1000))
// Index of each landmark's mirror image.
const mirror = v.map((p) => {
  let best = 0, d = Infinity
  v.forEach((q, i) => {
    const e = (p[0] + q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2
    if (e < d) { d = e; best = i }
  })
  return best
})
await writeFile('src/lib/loomis/canonical.json', JSON.stringify({ points, mirror }))
console.log(points.length, 'points; mirror is its own inverse:', mirror.every((m, i) => mirror[m] === i))
