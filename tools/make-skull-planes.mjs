// Makes public/models/skull-planes.glb from skull.glb: the outer shell of the skull as large flat
// facets, for the "planes" view. Decimating the 50 bones directly tears them apart along the
// sutures, so this voxelizes them, closes the gaps, resurfaces the outside, and simplifies one
// half before mirroring it. Two meshes: "Cranium" and "Mandible", so the jaw can still be hidden.
//   node tools/make-skull-planes.mjs [cranium triangles] [jaw triangles]
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptSimplifier } from 'meshoptimizer'

const targetCranium = Number(process.argv[2] ?? 900)
const targetJaw = Number(process.argv[3] ?? 300)
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read('public/models/skull.glb')
await MeshoptSimplifier.ready

const JAW = /^(Mandible|.* lower .* tooth)$/
const tris = { cranium: [], jaw: [] }
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh()
  if (!mesh) continue
  const m = node.getWorldMatrix()
  const out = JAW.test(node.getName()) ? tris.jaw : tris.cranium
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION')
    const idx = prim.getIndices()
    const v = [0, 0, 0]
    for (let i = 0; i < idx.getCount(); i++) {
      pos.getElement(idx.getScalar(i), v)
      out.push(
        m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
        m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
        m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14],
      )
    }
  }
}
const lo = [Infinity, Infinity, Infinity]
const hi = [-Infinity, -Infinity, -Infinity]
for (const list of Object.values(tris))
  for (let i = 0; i < list.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], list[i])
    hi[i % 3] = Math.max(hi[i % 3], list[i])
  }
const cx = (lo[0] + hi[0]) / 2
console.log('bounds', lo, hi, 'mid x', cx)

const RES = 150
const h = (hi[1] - lo[1]) / RES
const PAD = 8
// An odd width centered on the mid-plane, so mirroring lines up exactly.
const halfX = Math.ceil((hi[0] - cx) / h) + PAD
const N = [halfX * 2 + 1, Math.ceil((hi[1] - lo[1]) / h) + 2 * PAD, Math.ceil((hi[2] - lo[2]) / h) + 2 * PAD]
const org = [cx - halfX * h, lo[1] - PAD * h, lo[2] - PAD * h]
const at = (x, y, z) => x + N[0] * (y + N[1] * z)
const size = N[0] * N[1] * N[2]

function morph(src, r, grow) {
  // Dilate (or erode) by a ball of radius r voxels.
  const off = []
  for (let z = -r; z <= r; z++) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y + z * z <= r * r + 0.5) off.push([x, y, z])
  const out = new Uint8Array(size).fill(grow ? 0 : 1)
  // The border is always empty, or eroding would leave a solid box around everything.
  if (!grow)
    for (let z = 0; z < N[2]; z++)
      for (let y = 0; y < N[1]; y++)
        for (let x = 0; x < N[0]; x++) if (Math.min(x, y, z, N[0] - 1 - x, N[1] - 1 - y, N[2] - 1 - z) < r) out[at(x, y, z)] = 0
  for (let z = r; z < N[2] - r; z++)
    for (let y = r; y < N[1] - r; y++)
      for (let x = r; x < N[0] - r; x++)
        if (src[at(x, y, z)] === (grow ? 1 : 0)) for (const o of off) out[at(x + o[0], y + o[1], z + o[2])] = grow ? 1 : 0
  return out
}

function shell(list, close, target, blur) {
  const vox = new Uint8Array(size)
  for (let t = 0; t < list.length; t += 9) {
    const a = list.slice(t, t + 3), b = list.slice(t + 3, t + 6), c = list.slice(t + 6, t + 9)
    const edge = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]))
    const n = Math.max(1, Math.ceil((edge / h) * 2))
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const u = i / n, v = j / n, w = 1 - u - v
        const p = [0, 1, 2].map((k) => Math.round((a[k] * w + b[k] * u + c[k] * v - org[k]) / h))
        vox[at(...p)] = 1
        vox[at(N[0] - 1 - p[0], p[1], p[2])] = 1
      }
  }
  const grown = morph(vox, close, true)
  // Flood the outside; whatever it can't reach is solid.
  const outside = new Uint8Array(size)
  const stack = [0]
  outside[0] = 1
  const step = [1, -1, N[0], -N[0], N[0] * N[1], -N[0] * N[1]]
  while (stack.length) {
    const i = stack.pop()
    for (const d of step) {
      const j = i + d
      if (j >= 0 && j < size && !outside[j] && !grown[j]) {
        outside[j] = 1
        stack.push(j)
      }
    }
  }
  const solid = new Uint8Array(size)
  for (let i = 0; i < size; i++) solid[i] = outside[i] ? 0 : 1
  const eroded = morph(solid, close, false)
  let f = Float32Array.from(eroded)
  for (let pass = 0; pass < blur; pass++)
    for (const d of [1, N[0], N[0] * N[1]]) {
      const g = new Float32Array(size)
      for (let i = d; i < size - d; i++) g[i] = 0.25 * f[i - d] + 0.5 * f[i] + 0.25 * f[i + d]
      f = g
    }

  // Surface nets on the +X half.
  const id = new Map()
  const pos = []
  const index = []
  const cell = (x, y, z) => {
    const key = at(x, y, z)
    if (id.has(key)) return id.get(key)
    let s = [0, 0, 0], n = 0
    for (let e = 0; e < 12; e++) {
      const axis = e >> 2, u = (axis + 1) % 3, v = (axis + 2) % 3
      const p = [0, 0, 0]
      p[u] = e & 1
      p[v] = (e >> 1) & 1
      const q = [...p]
      q[axis] = 1
      const fa = f[at(x + p[0], y + p[1], z + p[2])] - 0.5
      const fb = f[at(x + q[0], y + q[1], z + q[2])] - 0.5
      if (fa > 0 !== fb > 0) {
        const t = fa / (fa - fb)
        for (let k = 0; k < 3; k++) s[k] += p[k] + (q[k] - p[k]) * t
        n++
      }
    }
    const i = pos.length / 3
    const px = x + s[0] / n - halfX
    pos.push(px, y + s[1] / n, z + s[2] / n)
    id.set(key, i)
    return i
  }
  for (let z = 1; z < N[2] - 1; z++)
    for (let y = 1; y < N[1] - 1; y++)
      for (let x = halfX; x < N[0] - 1; x++) {
        const a = f[at(x, y, z)] > 0.5
        for (let axis = 0; axis < 3; axis++) {
          const d = [0, 0, 0]
          d[axis] = 1
          const b = f[at(x + d[0], y + d[1], z + d[2])] > 0.5
          if (a === b) continue
          const u = (axis + 1) % 3, v = (axis + 2) % 3
          const c = (du, dv) => {
            const p = [x, y, z]
            p[u] -= du
            p[v] -= dv
            return cell(...p)
          }
          const q = [c(1, 1), c(0, 1), c(0, 0), c(1, 0)]
          if (a) index.push(q[0], q[1], q[2], q[0], q[2], q[3])
          else index.push(q[0], q[2], q[1], q[0], q[3], q[2])
        }
      }
  // Vertices that belong to the cell just left of the mid-plane are pulled onto it.
  for (let i = 0; i < pos.length; i += 3) if (pos[i] < 0) pos[i] = 0
  const clean = []
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]]
    if (pos[a * 3] === 0 && pos[b * 3] === 0 && pos[c * 3] === 0) continue
    clean.push(a, b, c)
  }
  const positions = Float32Array.from(pos)
  const [simple, err] = MeshoptSimplifier.simplify(Uint32Array.from(clean), positions, 3, Math.round((target / 2) * 3), 1, [])
  console.log('from', clean.length / 3, 'to', simple.length / 3, 'per half, error', err.toFixed(4))
  // Flat shading: every facet owns its three corners. Then mirror.
  const flat = []
  for (let i = 0; i < simple.length; i += 3) {
    const v = [0, 1, 2].map((k) => {
      const j = simple[i + k] * 3
      return [positions[j] * h, org[1] + positions[j + 1] * h, org[2] + positions[j + 2] * h]
    })
    for (const p of v) flat.push(cx + p[0], p[1], p[2])
    for (const p of [v[0], v[2], v[1]]) flat.push(cx - p[0], p[1], p[2])
  }
  return Float32Array.from(flat)
}

const out = new Document()
const buffer = out.createBuffer()
const scene = out.createScene('Skull planes')
const add = (name, data) => {
  const normals = new Float32Array(data.length)
  for (let i = 0; i < data.length; i += 9) {
    const u = [0, 1, 2].map((k) => data[i + 3 + k] - data[i + k])
    const v = [0, 1, 2].map((k) => data[i + 6 + k] - data[i + k])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const l = Math.hypot(...n) || 1
    for (let k = 0; k < 9; k++) normals[i + k] = n[k % 3] / l
  }
  const prim = out
    .createPrimitive()
    .setAttribute('POSITION', out.createAccessor().setType('VEC3').setArray(data).setBuffer(buffer))
    .setAttribute('NORMAL', out.createAccessor().setType('VEC3').setArray(normals).setBuffer(buffer))
  scene.addChild(out.createNode(name).setMesh(out.createMesh(name).addPrimitive(prim)))
  console.log(name, data.length / 9, 'triangles')
}
add('Cranium', shell(tris.cranium, 2, targetCranium, 2))
add('Mandible', shell(tris.jaw, 2, targetJaw, 1))
await new NodeIO().write('public/models/skull-planes.glb', out)
