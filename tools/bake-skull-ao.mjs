// Makes public/models/skull-ao.bin: one byte per vertex of skull.glb, how open to the sky it is
// (255 = fully open). It keeps eye sockets and the nasal opening dark at any light angle.
// Order: meshes as they come in the scene graph, primitives in order, vertices in order.
import { writeFile } from 'node:fs/promises'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'

const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read('public/models/skull.glb')
const RES = 260
const parts = []
const world = (m, v, w) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12] * w, m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13] * w, m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14] * w]
const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
for (const node of doc.getRoot().listNodes()) {
  if (!node.getMesh()) continue
  const m = node.getWorldMatrix()
  for (const prim of node.getMesh().listPrimitives()) {
    const p = prim.getAttribute('POSITION'), n = prim.getAttribute('NORMAL'), pos = [], nor = []
    for (let i = 0; i < p.getCount(); i++) {
      const a = world(m, p.getElement(i, []), 1), b = world(m, n.getElement(i, []), 0)
      const l = Math.hypot(...b) || 1
      pos.push(a); nor.push(b.map((x) => x / l))
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], a[k]); hi[k] = Math.max(hi[k], a[k]) }
    }
    parts.push({ name: node.getName(), pos, nor, idx: prim.getIndices().getArray() })
  }
}
const h = (hi[1] - lo[1]) / RES
const N = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / h) + 5)
const cell = (p) => [0, 1, 2].map((k) => Math.floor((p[k] - lo[k]) / h) + 2)
const vox = new Uint8Array(N[0] * N[1] * N[2])
for (const { pos, idx } of parts)
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [pos[idx[t]], pos[idx[t + 1]], pos[idx[t + 2]]]
    const e = Math.max(...[[a, b], [b, c], [a, c]].map(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])))
    const n = Math.max(1, Math.ceil((e / h) * 1.5))
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const u = i / n, v = j / n, w = 1 - u - v
      const q = cell([0, 1, 2].map((k) => a[k] * w + b[k] * u + c[k] * v))
      vox[q[0] + N[0] * (q[1] + N[1] * q[2])] = 1
    }
  }
const dirs = Array.from({ length: 64 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 64, r = Math.sqrt(1 - y * y), a = i * 2.399963
  return [r * Math.cos(a), y, r * Math.sin(a)]
})
const out = []
for (const { pos, nor } of parts)
  pos.forEach((p, i) => {
    const n = nor[i]
    const o = p.map((v, k) => (v - lo[k]) / h + 2 + n[k] * 2.6)
    let open = 0, total = 0
    for (const d of dirs) {
      const c = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]
      if (c < 0.12) continue
      total += c
      let hit = false
      for (let s = 0; s < 90 && !hit; s++) {
        const x = Math.floor(o[0] + d[0] * s), y = Math.floor(o[1] + d[1] * s), z = Math.floor(o[2] + d[2] * s)
        if (x < 0 || y < 0 || z < 0 || x >= N[0] || y >= N[1] || z >= N[2]) break
        hit = vox[x + N[0] * (y + N[1] * z)] === 1
      }
      if (!hit) open += c
    }
    out.push(Math.round((open / (total || 1)) * 255))
  })
await writeFile('public/models/skull-ao.bin', Uint8Array.from(out))
console.log(out.length, 'vertices, mean', Math.round(out.reduce((a, b) => a + b, 0) / out.length))
