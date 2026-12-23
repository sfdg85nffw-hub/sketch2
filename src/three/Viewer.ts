import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

export interface ViewAngles {
  /** Degrees around the vertical. Positive turns the subject to the viewer's left. */
  around: number
  /** Degrees above eye level. Positive looks down on the subject. */
  above: number
}

/**
 * A Three.js stage that only renders when something changed, and that gives
 * everything back to the browser when its screen closes.
 */
export class Viewer {
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly renderer: THREE.WebGLRenderer
  readonly controls: OrbitControls
  /** Runs after each frame, for overlays that follow the 3D view. */
  afterRender: (() => void) | null = null
  /** Frames drawn, so tests can check that an idle view stays idle. */
  frames = 0
  private queued = 0
  private readonly observer: ResizeObserver
  private readonly distance: number
  private readonly width: number
  private flight: { from: THREE.Spherical; to: THREE.Spherical; start: number } | null = null

  constructor(
    readonly host: HTMLElement,
    options: { distance: number; fov?: number; /** Width of the subject, so it fits a narrow stage. */ width?: number },
  ) {
    this.distance = options.distance
    this.width = options.width ?? 2.35
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.scene.background = new THREE.Color(0x777777)
    this.camera = new THREE.PerspectiveCamera(options.fov ?? 24, 1, 0.1, 100)
    this.camera.position.set(0, 0, this.distance)
    const canvas = this.renderer.domElement
    canvas.className = 'fill'
    host.prepend(canvas)
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enablePan = false
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.12
    this.controls.minDistance = this.distance * 0.35
    this.controls.maxDistance = this.distance * 2
    this.controls.addEventListener('change', this.invalidate)
    this.controls.addEventListener('start', () => (this.flight = null))
    this.observer = new ResizeObserver(this.resize)
    this.observer.observe(host)
    this.resize()
  }

  private readonly resize = () => {
    const w = this.host.clientWidth
    const h = this.host.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    // On a tall narrow stage, widen the view so the subject still fits across.
    const tall = 2 * this.distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))
    this.camera.zoom = Math.min(1, ((w / h) * tall) / this.width)
    this.camera.updateProjectionMatrix()
    this.invalidate()
  }

  readonly invalidate = () => {
    if (!this.queued) this.queued = requestAnimationFrame(this.frame)
  }

  private readonly frame = (now: number) => {
    this.queued = 0
    if (this.flight) {
      const t = Math.min(1, (now - this.flight.start) / 420)
      const k = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2
      const { from, to } = this.flight
      const s = new THREE.Spherical(
        from.radius + (to.radius - from.radius) * k,
        from.phi + (to.phi - from.phi) * k,
        from.theta + (to.theta - from.theta) * k,
      )
      this.camera.position.setFromSpherical(s).add(this.controls.target)
      if (t >= 1) this.flight = null
      else this.invalidate()
    }
    // With damping, update() reports movement through 'change', which queues the next frame.
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
    this.frames++
    this.afterRender?.()
  }

  get angles(): ViewAngles {
    const s = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target))
    return { around: THREE.MathUtils.radToDeg(s.theta), above: 90 - THREE.MathUtils.radToDeg(s.phi) }
  }

  look(angles: ViewAngles, options: { glide?: boolean; resetZoom?: boolean } = {}): void {
    const from = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target))
    const to = new THREE.Spherical(
      options.resetZoom === false ? from.radius : this.distance,
      THREE.MathUtils.degToRad(THREE.MathUtils.clamp(90 - angles.above, 1, 179)),
      THREE.MathUtils.degToRad(angles.around),
    )
    // Turn the short way round.
    while (to.theta - from.theta > Math.PI) to.theta -= 2 * Math.PI
    while (to.theta - from.theta < -Math.PI) to.theta += 2 * Math.PI
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (options.glide === false || still) {
      this.flight = null
      this.camera.position.setFromSpherical(to).add(this.controls.target)
      this.camera.lookAt(this.controls.target)
    } else this.flight = { from, to, start: performance.now() }
    this.invalidate()
  }

  dispose(): void {
    cancelAnimationFrame(this.queued)
    this.queued = -1
    this.observer.disconnect()
    this.controls.dispose()
    disposeTree(this.scene)
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}

export function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as Partial<THREE.Mesh>
    m.geometry?.dispose()
    const list = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []
    for (const mat of list) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose()
      mat.dispose()
    }
    if (o instanceof THREE.DirectionalLight) o.dispose()
  })
}
