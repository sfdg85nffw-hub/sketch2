import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { CANONICAL, IDEAL_HEAD, buildConstruction, shapeFrom } from '../../lib/loomis/construction'
import { poseMatrix, scale as scaleVec, type Vec3 } from '../../lib/math/vec'
import { surfaceLines } from '../../three/lines'
import { disposeTree } from '../../three/Viewer'

export type SkullView = 'bone' | 'clay' | 'values3' | 'values5' | 'planes' | 'contour'
export type ContourWay = 'around' | 'down' | 'both'

const JAW = /^(Mandible|.* lower .* tooth)$/

/** Bones worth naming to someone drawing, and roughly where to point on the viewer's right side, in ball units. */
const LABELS: { mesh: RegExp; text: string; near: Vec3; jaw?: boolean }[] = [
  { mesh: /^Frontal bone$/, text: 'Frontal (forehead)', near: [0.25, 0.45, 0.85] },
  { mesh: /parietal bone$/, text: 'Parietal', near: [0.7, 0.55, -0.3] },
  { mesh: /temporal bone$/, text: 'Temporal', near: [0.75, 0.05, -0.02] },
  { mesh: /^Occipital bone$/, text: 'Occipital', near: [0.3, -0.05, -0.92] },
  { mesh: /^Sphenoid bone$/, text: 'Sphenoid', near: [0.68, -0.05, 0.4] },
  { mesh: /zygomatic bone$/, text: 'Zygomatic (cheekbone)', near: [0.58, -0.42, 0.6] },
  { mesh: /maxilla$/, text: 'Maxilla (upper jaw)', near: [0.28, -0.62, 0.8] },
  { mesh: /nasal bone$/, text: 'Nasal', near: [0.05, -0.22, 1] },
  { mesh: /^Mandible$/, text: 'Mandible (lower jaw)', near: [0.42, -1.15, 0.5], jaw: true },
]

export interface BoneLabel {
  text: string
  /** One spot per side; the clearer one is used. */
  spots: { point: THREE.Vector3; normal: THREE.Vector3 }[]
  jaw: boolean
}

const VIEW_CODE: Record<SkullView, number> = { bone: 0, clay: 1, planes: 1, values3: 2, values5: 2, contour: 3 }

/**
 * The skull, scaled so that the fitted Loomis ball has radius 1 and sits at the origin.
 * One material draws every view, switched by uniforms, so changing view is instant.
 */
export class SkullModel {
  readonly root = new THREE.Group()
  readonly labels: BoneLabel[] = []
  private readonly real = new THREE.Group()
  private readonly planes = new THREE.Group()
  private readonly loomis = new THREE.Group()
  private readonly uniforms = {
    uView: { value: 0 },
    uLevels: { value: 3 },
    uSpacing: { value: 0.14 },
    uWay: { value: 0 },
  }

  static async load(): Promise<SkullModel> {
    const base = import.meta.env.BASE_URL
    const loader = new GLTFLoader()
    const [skull, planes, ao] = await Promise.all([
      loader.loadAsync(`${base}models/skull.glb`),
      loader.loadAsync(`${base}models/skull-planes.glb`),
      fetch(`${base}models/skull-ao.bin`).then((r) => {
        if (!r.ok) throw new Error('The skull could not be loaded.')
        return r.arrayBuffer()
      }),
    ])
    return new SkullModel(skull.scene, planes.scene, new Uint8Array(ao))
  }

  private constructor(skull: THREE.Object3D, planes: THREE.Object3D, ao: Uint8Array) {
    skull.updateMatrixWorld(true)
    const fit = fitBall(skull)
    const place = new THREE.Matrix4()
      .makeScale(1 / fit.radius, 1 / fit.radius, 1 / fit.radius)
      .multiply(new THREE.Matrix4().makeTranslation(-fit.center.x, -fit.center.y, -fit.center.z))

    const material = this.makeMaterial(false)
    let offset = 0
    skull.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const src = o.geometry as THREE.BufferGeometry
      const geometry = floatGeometry(src)
      const count = src.getAttribute('position').count
      geometry.setAttribute('aOpen', new THREE.BufferAttribute(ao.slice(offset, offset + count), 1, true))
      offset += count
      geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(place, o.matrixWorld))
      const mesh = new THREE.Mesh(geometry, material)
      mesh.name = boneName(o)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.userData.jaw = JAW.test(mesh.name)
      this.real.add(mesh)
    })
    if (offset !== ao.length) console.error(`Skull shading data does not match the model (${offset} vs ${ao.length}).`)

    const flat = this.makeMaterial(true)
    planes.updateMatrixWorld(true)
    planes.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const geometry = floatGeometry(o.geometry as THREE.BufferGeometry)
      geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(place, o.matrixWorld))
      const mesh = new THREE.Mesh(geometry, flat)
      mesh.name = boneName(o)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.userData.jaw = mesh.name === 'Mandible'
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 7), new THREE.LineBasicMaterial({ color: 0x1c1c1c, transparent: true, opacity: 0.35 }))
      mesh.add(edges)
      this.planes.add(mesh)
    })
    this.planes.visible = false
    disposeTree(skull)
    disposeTree(planes)

    this.findLabels()
    this.buildLoomis(fit.chin)
    this.loomis.visible = false
    this.root.add(this.real, this.planes, this.loomis)
  }

  private makeMaterial(flat: boolean): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0, flatShading: flat, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide })
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${flat ? '' : 'attribute float aOpen;'}\nvarying float vOpen;\nvarying vec3 vObj;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvOpen = ${flat ? '1.0' : 'aOpen'};\nvObj = position;`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${SHADER_HEAD}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\nif (uView == 0) diffuseColor.rgb = boneColor(vObj, vOpen);\nelse if (uView == 1) diffuseColor.rgb = vec3(0.62);\nelse diffuseColor.rgb = vec3(0.8);`)
        .replace('#include <aomap_fragment>', `float open = mix(0.12, 1.0, smoothstep(0.02, 0.62, vOpen));\nreflectedLight.indirectDiffuse *= open;\nreflectedLight.directDiffuse *= mix(0.45, 1.0, smoothstep(0.0, 0.3, vOpen));\nreflectedLight.directSpecular *= open;`)
        .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${SHADER_TAIL}`)
    }
    m.customProgramCacheKey = () => `skull-${flat}`
    return m
  }

  /** The outward-facing vertex of each named bone nearest to its target, on both sides. */
  private findLabels(): void {
    const v = new THREE.Vector3()
    const n = new THREE.Vector3()
    for (const l of LABELS) {
      const spots: BoneLabel['spots'] = []
      for (const x of [1, -1]) {
        const target = new THREE.Vector3(l.near[0] * x, l.near[1], l.near[2])
        const spot = { point: new THREE.Vector3(), normal: new THREE.Vector3() }
        let best = Infinity
        for (const mesh of this.real.children as THREE.Mesh[]) {
          if (!l.mesh.test(mesh.name)) continue
          const p = mesh.geometry.getAttribute('position')
          const m = mesh.geometry.getAttribute('normal')
          const open = mesh.geometry.getAttribute('aOpen')
          for (let i = 0; i < p.count; i++) {
            const d = v.fromBufferAttribute(p, i).distanceTo(target)
            if (d >= best || open.getX(i) < 0.4 || n.fromBufferAttribute(m, i).dot(target) <= 0.2) continue
            best = d
            spot.point.copy(v)
            spot.normal.copy(n)
          }
        }
        if (best < Infinity) spots.push(spot)
      }
      if (spots.length) this.labels.push({ text: l.text, spots, jaw: l.jaw === true })
    }
  }

  /** The same construction as the lesson, with its chin moved to where this skull's chin is. */
  private buildLoomis(chin: number): void {
    const k = chin / IDEAL_HEAD.chin
    const points = (IDEAL_HEAD.points ?? CANONICAL).map((p): Vec3 => (p[1] < 0 ? [p[0], p[1] * k, p[2]] : p))
    const c = buildConstruction(shapeFrom(points, IDEAL_HEAD.side))
    const wanted = new Set(['brow', 'brow-back', 'center', 'center-back', 'hairline', 'nose-line', 'chin-line', 'center-face', 'jaw-l', 'jaw-r', 'side-oval-l', 'side-oval-r', 'cross-down-l', 'cross-down-r', 'cross-along-l', 'cross-along-r'])
    const lift = 1.004
    const lines = c.strokes.filter((s) => wanted.has(s.id)).map((s) => s.points.map((p) => scaleVec(p, lift)))
    // Two more circles so the ball reads as a ball from every side.
    const circle = (f: (t: number) => Vec3) => Array.from({ length: 73 }, (_, i) => f((i / 72) * 2 * Math.PI))
    lines.push(circle((t) => [Math.cos(t), Math.sin(t), 0]).filter((p) => Math.abs(p[0]) <= c.shape.side && p[1] > 0))
    lines.push(circle((t) => [-Math.cos(t), -Math.sin(t), 0]).filter((p) => Math.abs(p[0]) <= c.shape.side && p[1] < 0))
    this.loomis.add(surfaceLines(lines, { width: 2.4, hidden: true, dash: 0.035 }))
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.13, depthWrite: false }),
    )
    this.loomis.add(ball)
  }

  setView(view: SkullView): void {
    this.planes.visible = view === 'planes'
    this.real.visible = view !== 'planes'
    this.uniforms.uView.value = VIEW_CODE[view]
    this.uniforms.uLevels.value = view === 'values5' ? 5 : 3
  }

  setContour(way: ContourWay, spacing: number): void {
    this.uniforms.uWay.value = way === 'around' ? 0 : way === 'down' ? 1 : 2
    this.uniforms.uSpacing.value = spacing
  }

  setJaw(visible: boolean): void {
    for (const m of [...this.real.children, ...this.planes.children]) if (m.userData.jaw) m.visible = visible
  }

  setLoomis(visible: boolean): void {
    this.loomis.visible = visible
  }

  /** Whether something lies between this spot and the camera, tested on the light facet model. */
  covered(point: THREE.Vector3, camera: THREE.Camera): boolean {
    const dir = camera.position.clone().sub(point)
    const far = dir.length()
    dir.normalize()
    const ray = new THREE.Raycaster(point.clone().addScaledVector(dir, 0.16), dir, 0, far)
    const shown = this.planes.children.filter((m) => m.visible)
    shown.forEach((m) => m.updateWorldMatrix(true, false))
    return ray.intersectObjects(shown, false).length > 0
  }
}

/** Mesh names lose spaces in Three.js; the original is kept in userData. */
function boneName(o: THREE.Object3D): string {
  const name = (o.userData.name ?? o.parent?.userData.name ?? o.name) as string
  return name.replaceAll('_', ' ')
}

/** Undo integer quantization, so matrices can be applied without rounding. */
function floatGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  for (const name of ['position', 'normal'] as const) {
    const a = src.getAttribute(name)
    const out = new Float32Array(a.count * 3)
    for (let i = 0; i < a.count; i++) out.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3)
    g.setAttribute(name, new THREE.BufferAttribute(out, 3))
  }
  if (src.index) g.setIndex(src.index.clone())
  return g
}

/** The Loomis ball for this skull: brow to back of the head across, centered at brow height. */
function fitBall(skull: THREE.Object3D): { center: THREE.Vector3; radius: number; chin: number } {
  const v = new THREE.Vector3()
  const front = new THREE.Vector3(0, 0, -Infinity)
  let back = Infinity
  let top = -Infinity
  let chin = Infinity
  const x = { lo: Infinity, hi: -Infinity }
  skull.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const name = boneName(o)
    const p = o.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)
      if (name === 'Frontal bone' && v.z > front.z) front.copy(v)
      if (name === 'Occipital bone') back = Math.min(back, v.z)
      if (/parietal/.test(name)) {
        top = Math.max(top, v.y)
        x.lo = Math.min(x.lo, v.x)
        x.hi = Math.max(x.hi, v.x)
      }
      if (name === 'Mandible') chin = Math.min(chin, v.y)
    }
  })
  // Halfway between what the depth and the height above the brow each ask for.
  const radius = ((front.z - back) / 2 + (top - front.y)) / 2
  const center = new THREE.Vector3((x.lo + x.hi) / 2, top - radius, (front.z + back) / 2)
  return { center, radius, chin: (chin - center.y) / radius }
}

export const PRESET_LIGHTS = {
  rembrandt: { name: 'Rembrandt', dir: poseDir(-48, 42) },
  side: { name: 'Side', dir: poseDir(-88, 8) },
  top: { name: 'Top', dir: poseDir(-20, 82) },
  under: { name: 'Under', dir: poseDir(-12, -58) },
  flat: { name: 'Flat', dir: poseDir(0, 14) },
} as const
export type LightName = keyof typeof PRESET_LIGHTS

function poseDir(yaw: number, pitch: number): Vec3 {
  const m = poseMatrix({ yaw, pitch, roll: 0 })
  return [m[2], m[5], m[8]]
}

const SHADER_HEAD = /* glsl */ `
uniform int uView;
uniform float uLevels;
uniform float uSpacing;
uniform int uWay;
varying float vOpen;
varying vec3 vObj;

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise3(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
vec3 boneColor(vec3 p, float open) {
  float large = noise3(p * 3.1) * 0.6 + noise3(p * 7.3) * 0.4;
  float fine = noise3(p * 42.0) * 0.5 + noise3(p * 90.0) * 0.5;
  vec3 pale = vec3(0.80, 0.72, 0.58);
  vec3 warm = vec3(0.64, 0.52, 0.36);
  vec3 c = mix(pale, warm, smoothstep(0.35, 0.8, large) * 0.55);
  c *= 0.93 + 0.12 * fine;
  return mix(c * vec3(0.52, 0.42, 0.32), c, smoothstep(0.05, 0.5, open));
}
float band(float v) {
  float w = fwidth(v);
  float d = abs(fract(v - 0.5) - 0.5) / max(w, 1e-5);
  return 1.0 - smoothstep(0.9, 1.9, d);
}
`

/** Runs on linear color, before output conversion. */
const SHADER_TAIL = /* glsl */ `
if (uView == 2) {
  float y = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float l = y > 0.008856 ? 1.16 * pow(y, 1.0 / 3.0) - 0.16 : 9.033 * y;
  float k = clamp((l - 0.28) / (1.04 - 0.28), 0.0, 0.9999);
  float s = floor(k * uLevels) / (uLevels - 1.0);
  float shown = mix(0.13, 0.95, s);
  float back = shown > 0.08 ? pow((shown + 0.16) / 1.16, 3.0) : shown / 9.033;
  gl_FragColor.rgb = vec3(back);
} else if (uView == 3) {
  float line = 0.0;
  // Slices tilt back a little, like contour lines drawn round a head.
  if (uWay != 1) line = max(line, band((vObj.y + vObj.z * 0.12) / uSpacing));
  if (uWay != 0) line = max(line, band(vObj.x / uSpacing));
  gl_FragColor.rgb = mix(mix(gl_FragColor.rgb, vec3(0.62), 0.45), vec3(0.008), line);
}
`
