export type Vec2 = readonly [number, number]
export type Vec3 = readonly [number, number, number]
/** Row-major 3×3. */
export type Mat3 = readonly [number, number, number, number, number, number, number, number, number]

export const RAD = Math.PI / 180
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2])
export const norm = (a: Vec3): Vec3 => scale(a, 1 / (len(a) || 1))
export const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
export const dist2 = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1])

export const apply = (m: Mat3, v: Vec3): Vec3 => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
]
export const transpose = (m: Mat3): Mat3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]
export const mul = (a: Mat3, b: Mat3): Mat3 => {
  const o: number[] = []
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      o.push((a[r * 3] as number) * (b[c] as number) + (a[r * 3 + 1] as number) * (b[c + 3] as number) + (a[r * 3 + 2] as number) * (b[c + 6] as number))
  return o as unknown as Mat3
}
const rotX = (t: number): Mat3 => [1, 0, 0, 0, Math.cos(t), -Math.sin(t), 0, Math.sin(t), Math.cos(t)]
const rotY = (t: number): Mat3 => [Math.cos(t), 0, Math.sin(t), 0, 1, 0, -Math.sin(t), 0, Math.cos(t)]
const rotZ = (t: number): Mat3 => [Math.cos(t), -Math.sin(t), 0, Math.sin(t), Math.cos(t), 0, 0, 0, 1]

/**
 * How a head is held, in degrees, always described from where the viewer sits.
 * x is right, y is up, z comes out of the picture toward the viewer.
 */
export interface Pose {
  /** Turn. Positive faces the viewer's right. */
  yaw: number
  /** Nod. Positive looks up. */
  pitch: number
  /** Lean. Positive leans the top of the head to the viewer's right. */
  roll: number
}

export const poseMatrix = (p: Pose): Mat3 => mul(rotZ(-p.roll * RAD), mul(rotX(-p.pitch * RAD), rotY(p.yaw * RAD)))

export function matrixPose(m: Mat3): Pose {
  return {
    yaw: Math.atan2(-m[6], m[8]) / RAD,
    pitch: -Math.asin(clamp(m[7], -1, 1)) / RAD,
    roll: Math.atan2(m[1], m[4]) / RAD,
  }
}

/** Nearest proper rotation to a matrix, by repeated averaging with its inverse transpose. */
export function orthonormalize(m: Mat3): Mat3 {
  let r = m
  for (let i = 0; i < 24; i++) {
    const [a, b, c, d, e, f, g, h, k] = r
    const det = a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g)
    if (Math.abs(det) < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1]
    const it = [e * k - f * h, f * g - d * k, d * h - e * g, c * h - b * k, a * k - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d]
    r = r.map((v, j) => (v + (it[j] as number) / det) / 2) as unknown as Mat3
  }
  return r
}

export interface Similarity {
  rotation: Mat3
  scale: number
  offset: Vec3
}

/** The rotation, uniform scale and shift that best carry `from` onto `to` (least squares). */
export function fitSimilarity(from: readonly Vec3[], to: readonly Vec3[], weights?: readonly number[]): Similarity {
  let w = 0
  let a: Vec3 = [0, 0, 0]
  let b: Vec3 = [0, 0, 0]
  from.forEach((p, i) => {
    const k = weights?.[i] ?? 1
    w += k
    a = add(a, scale(p, k))
    b = add(b, scale(to[i] as Vec3, k))
  })
  a = scale(a, 1 / w)
  b = scale(b, 1 / w)
  const h = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  let spread = 0
  from.forEach((p, i) => {
    const k = weights?.[i] ?? 1
    const u = sub(p, a)
    const v = sub(to[i] as Vec3, b)
    spread += k * dot(u, u)
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) h[r * 3 + c] = (h[r * 3 + c] as number) + k * (v[r] as number) * (u[c] as number)
  })
  const rotation = orthonormalize(h as unknown as Mat3)
  let s = 0
  from.forEach((p, i) => {
    s += (weights?.[i] ?? 1) * dot(apply(rotation, sub(p, a)), sub(to[i] as Vec3, b))
  })
  s /= spread || 1
  return { rotation, scale: s, offset: sub(b, scale(apply(rotation, a), s)) }
}
