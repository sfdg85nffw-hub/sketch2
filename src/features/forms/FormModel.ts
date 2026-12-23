import * as THREE from 'three'
import { formLines, type Form, type Part } from '../../lib/forms'
import type { Vec3 } from '../../lib/math/vec'
import { surfaceLines } from '../../three/lines'

const U = 96
const V = 72

function skin(p: Part): THREE.BufferGeometry {
  const pos: number[] = []
  const index: number[] = []
  const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => {
    const i = pos.length / 3
    pos.push(...a, ...b, ...c, ...d)
    index.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  if (p.faceted) {
    for (let k = 0; k < 4; k++) quad(p.point(k / 4, 0), p.point(k / 4, 1), p.point((k + 0.99999) / 4, 1), p.point((k + 0.99999) / 4, 0))
  } else {
    for (let v = 0; v <= V; v++) for (let u = 0; u < U; u++) pos.push(...p.point(u / U, p.loopsAlong && v === V ? 0 : v / V))
    const at = (u: number, v: number) => (p.loopsAlong ? v % V : v) * U + (u % U)
    for (let v = 0; v < V; v++) for (let u = 0; u < U; u++) index.push(at(u, v), at(u, v + 1), at(u + 1, v + 1), at(u, v), at(u + 1, v + 1), at(u + 1, v))
  }
  const cap = (t: number, flip: boolean) => {
    const n = p.faceted ? 4 : U
    const start = pos.length / 3
    const rim = Array.from({ length: n }, (_, i) => p.point(i / n, t))
    const c = rim.reduce<number[]>((a, q) => [(a[0] as number) + q[0] / n, (a[1] as number) + q[1] / n, (a[2] as number) + q[2] / n], [0, 0, 0])
    pos.push(...c)
    for (const q of rim) pos.push(...q)
    for (let i = 0; i < n; i++) {
      const a = start + 1 + i
      const b = start + 1 + ((i + 1) % n)
      index.push(start, ...(flip ? [b, a] : [a, b]))
    }
  }
  if (p.caps[0]) cap(0, false)
  if (p.caps[1]) cap(1, true)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

export interface LineChoice {
  wrapping: boolean
  running: boolean
  hidden: boolean
  axis: boolean
  spacing: number
}

export function buildForm(form: Form): THREE.Group {
  const group = new THREE.Group()
  const clay = new THREE.MeshStandardMaterial({ color: 0xb4b4b4, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2, side: THREE.DoubleSide })
  // The outline: the same shape a little larger, seen from inside, in near-black.
  const rim = new THREE.MeshBasicMaterial({ color: 0x101010, side: THREE.BackSide })
  rim.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * 0.013;').replace('#include <common>', '#include <common>\n')
  }
  for (const p of form.parts) {
    const g = skin(p)
    const mesh = new THREE.Mesh(g, clay)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    group.add(new THREE.Mesh(g, rim))
  }
  return group
}

export function buildFormLines(form: Form, choice: LineChoice): THREE.Group {
  const all = formLines(form, choice.spacing)
  const group = new THREE.Group()
  const thin = [...(choice.wrapping ? all.wrapping : []), ...(choice.running ? all.running : [])]
  group.add(surfaceLines(thin, { width: 1.8, hidden: choice.hidden, hiddenInk: 'dark' }))
  if (thin.length) group.add(surfaceLines(all.edges, { width: 2.6, hidden: choice.hidden, hiddenInk: 'dark' }))
  if (choice.axis) group.add(surfaceLines(all.axis, { width: 1.6, hidden: true, dash: 0.03 }))
  return group
}
