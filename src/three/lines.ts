import * as THREE from 'three'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import type { Vec3 } from '../lib/math/vec'

export interface LineLook {
  width: number
  /** Dash the parts behind the surface, or leave them out. */
  hidden: boolean
  /** Length of one dash, in scene units. */
  dash?: number
  opacity?: number
  /** On a light solid, the far side reads best as thin dark dashes with no edge. */
  hiddenInk?: 'white' | 'dark'
}

/**
 * White lines with a dark edge, lying on or around a solid. The same geometry is drawn twice:
 * solid where it passes the depth test, dashed where it fails.
 */
export function surfaceLines(polylines: readonly (readonly Vec3[])[], look: LineLook): THREE.Group {
  const group = new THREE.Group()
  const flat: number[] = []
  const at: number[] = []
  for (const line of polylines) {
    let run = 0
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i] as Vec3
      const b = line[i + 1] as Vec3
      flat.push(...a, ...b)
      const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
      at.push(run, run + d)
      run += d
    }
  }
  if (flat.length === 0) return group
  const geometry = new LineSegmentsGeometry()
  geometry.setPositions(flat)
  // Dashes run on along each whole line instead of restarting at every short segment.
  const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(at), 2, 1)
  geometry.setAttribute('instanceDistanceStart', new THREE.InterleavedBufferAttribute(buffer, 1, 0))
  geometry.setAttribute('instanceDistanceEnd', new THREE.InterleavedBufferAttribute(buffer, 1, 1))
  const add = (color: number, width: number, order: number, behind: boolean) => {
    const material = new LineMaterial({
      color,
      linewidth: width,
      transparent: true,
      opacity: (look.opacity ?? 1) * (behind ? 0.6 : 1),
      depthWrite: false,
      depthFunc: behind ? THREE.GreaterDepth : THREE.LessEqualDepth,
      dashed: behind,
      dashSize: look.dash ?? 0.05,
      gapSize: look.dash ?? 0.05,
    })
    const mesh = new LineSegments2(geometry, material)
    mesh.renderOrder = order
    group.add(mesh)
  }
  if (look.hidden && look.hiddenInk === 'dark') add(0x101010, look.width * 0.75, 2, true)
  else if (look.hidden) {
    add(0x101010, look.width + 1.2, 1, true)
    add(0xffffff, look.width * 0.7, 2, true)
  }
  add(0x101010, look.width + 2.4, 3, false)
  add(0xffffff, look.width, 4, false)
  return group
}
