/**
 * Face and pose landmarks, found on this device. The WASM and models ship with the app and
 * the photo never leaves it. Everything here is loaded the first time a photo tool needs it.
 */
import type { FaceLandmarker, NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision'
import wasmLoaderPath from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url'
import type { Vec2, Vec3 } from '../math/vec'
import { fitWithin, makeCanvas } from '../photos/image'

const files = { wasmLoaderPath, wasmBinaryPath }
const model = (name: string) => `${import.meta.env.BASE_URL}models/${name}`

let faces: Promise<FaceLandmarker> | null = null
let poses: Promise<PoseLandmarker> | null = null

function faceModel(): Promise<FaceLandmarker> {
  faces ??= import('@mediapipe/tasks-vision')
    .then(({ FaceLandmarker }) =>
      FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: model('face_landmarker.task'), delegate: 'CPU' },
        runningMode: 'IMAGE',
        numFaces: 4,
        minFaceDetectionConfidence: 0.35,
        minFacePresenceConfidence: 0.35,
        outputFacialTransformationMatrixes: true,
      }),
    )
    .catch((e: unknown) => {
      faces = null
      throw e
    })
  return faces
}

function poseModel(): Promise<PoseLandmarker> {
  poses ??= import('@mediapipe/tasks-vision')
    .then(({ PoseLandmarker }) =>
      PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: model('pose_landmarker.task'), delegate: 'CPU' },
        runningMode: 'IMAGE',
        numPoses: 3,
        minPoseDetectionConfidence: 0.3,
        minPosePresenceConfidence: 0.3,
        outputSegmentationMasks: true,
      }),
    )
    .catch((e: unknown) => {
      poses = null
      throw e
    })
  return poses
}

/**
 * MediaPipe writes its start-up messages ("INFO: Created TensorFlow Lite…") to console.error.
 * While it works, send those to console.debug and let real errors through.
 */
async function quietly<T>(work: () => Promise<T> | T): Promise<T> {
  const real = console.error
  console.error = (...args: unknown[]) => (/^(INFO|W\d{4}|I\d{4})/.test(String(args[0])) ? console.debug(...args) : real(...args))
  try {
    return await work()
  } finally {
    console.error = real
  }
}

export interface Crop {
  x: number
  y: number
  w: number
  h: number
}

export interface FoundFace {
  /** 478 points in image pixels: x right, y down, z toward the viewer. */
  points: Vec3[]
  /** Head rotation as MediaPipe's own solver sees it, row-major, x right, y up, z to the viewer. */
  matrix: number[] | null
  /** Only found by looking closely at part of the picture, so less sure. */
  zoomed: boolean
}

/** Cut out part of the picture and enlarge it: the detector misses faces that are small in the frame. */
function cut(img: HTMLImageElement, c: Crop, max: number): HTMLCanvasElement {
  const size = fitWithin(c.w, c.h, max)
  const k = Math.max(1, Math.min(4, 640 / Math.max(size.width, size.height)))
  // MediaPipe aborts while reading masks unless the width is a multiple of 4. Landmarks are
  // relative to the picture, so a stretch of a pixel or two changes nothing.
  const [canvas, ctx] = makeCanvas(Math.max(4, Math.round((size.width * k) / 4) * 4), Math.round(size.height * k))
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, c.x, c.y, c.w, c.h, 0, 0, canvas.width, canvas.height)
  return canvas
}

const boxSize = (p: readonly NormalizedLandmark[]) => {
  const xs = p.map((q) => q.x)
  const ys = p.map((q) => q.y)
  return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys))
}

/** Let the browser paint the "looking" message before a detector blocks the page. */
const breathe = () => new Promise<void>((r) => setTimeout(r, 30))

/** After a crash inside the WASM the model can't be used again, so the next photo starts a new one. */
export const findFace = (img: HTMLImageElement, hint?: Crop | null) =>
  quietly(() => lookForFace(img, hint)).catch((e: unknown) => {
    faces = null
    throw e
  })
/** Every figure in the photo, largest first. */
export const findPoses = (img: HTMLImageElement) =>
  quietly(() => lookForPoses(img)).catch((e: unknown) => {
    poses = null
    throw e
  })

export const findPose = async (img: HTMLImageElement): Promise<FoundPose | null> => (await findPoses(img))[0] ?? null

async function lookForFace(img: HTMLImageElement, hint?: Crop | null): Promise<FoundFace | null> {
  const lm = await faceModel()
  await breathe()
  const W = img.naturalWidth
  const H = img.naturalHeight
  const crops: Crop[] = [{ x: 0, y: 0, w: W, h: H }]
  if (hint) crops.push(hint)
  // Then overlapping tiles, larger ones first.
  for (const f of [0.6, 0.38]) {
    const side = Math.min(Math.max(W, H) * f, Math.min(W, H))
    const nx = Math.ceil((W - side) / (side * 0.5)) + 1
    const ny = Math.ceil((H - side) / (side * 0.5)) + 1
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) crops.push({ x: nx > 1 ? ((W - side) * i) / (nx - 1) : (W - side) / 2, y: ny > 1 ? ((H - side) * j) / (ny - 1) : (H - side) / 2, w: side, h: side })
  }
  for (const [n, c] of crops.entries()) {
    const canvas = cut(img, c, 1024)
    const result = lm.detect(canvas)
    let best = -1
    result.faceLandmarks.forEach((f, i) => {
      if (best < 0 || boxSize(f) > boxSize(result.faceLandmarks[best] as NormalizedLandmark[])) best = i
    })
    const face = result.faceLandmarks[best]
    if (!face) continue
    const m = result.facialTransformationMatrixes[best]?.data
    return {
      points: face.map((p): Vec3 => [c.x + p.x * c.w, c.y + p.y * c.h, -p.z * c.w]),
      // Column-major 4×4 to row-major 3×3.
      matrix: m ? [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]].map(Number) : null,
      zoomed: n > (hint ? 1 : 0),
    }
  }
  return null
}

export interface FoundPose {
  /** 33 points in image pixels: x right, y down, z toward the viewer. */
  points: Vec3[]
  /** 0 to 1: how sure the detector is that each point is visible. */
  seen: number[]
  /** The same points in meters around the hips: x right, y up, z toward the viewer. */
  world: Vec3[]
  /** How much of each pixel belongs to the figure, 0 to 1. */
  mask: { data: Float32Array; width: number; height: number } | null
  /** Pixel size of the photo the points belong to. */
  size: Vec2
}

async function lookForPoses(img: HTMLImageElement): Promise<FoundPose[]> {
  const lm = await poseModel()
  await breathe()
  const W = img.naturalWidth
  const H = img.naturalHeight
  const canvas = cut(img, { x: 0, y: 0, w: W, h: H }, 1024)
  const result = lm.detect(canvas)
  const found = result.landmarks.flatMap((p, i): FoundPose[] => {
    const w = result.worldLandmarks[i]
    const mask = result.segmentationMasks?.[i]
    if (!w) return []
    return [
      {
        points: p.map((q): Vec3 => [q.x * W, q.y * H, -q.z * W]),
        seen: p.map((q) => q.visibility ?? 0),
        world: w.map((q): Vec3 => [q.x, -q.y, -q.z]),
        mask: mask ? { data: mask.getAsFloat32Array().slice(), width: mask.width, height: mask.height } : null,
        size: [W, H],
      },
    ]
  })
  result.segmentationMasks?.forEach((m) => m.close())
  const area = (p: FoundPose) => boxSize(p.points.map(([x, y]) => ({ x, y }) as NormalizedLandmark))
  return found.sort((a, b) => area(b) - area(a))
}

/** A square around the head of a detected figure, for a second look at the face. */
export function headCrop(p: FoundPose, W: number, H: number): Crop | null {
  if ((p.seen[0] ?? 0) < 0.4) return null
  const [nose, a, b, l, r] = [p.points[0], p.points[7], p.points[8], p.points[11], p.points[12]] as [Vec3, Vec3, Vec3, Vec3, Vec3]
  const span = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]) * 2.6, Math.hypot(l[0] - r[0], l[1] - r[1]) * 1.1, Math.hypot(nose[0] - (l[0] + r[0]) / 2, nose[1] - (l[1] + r[1]) / 2) * 1.7)
  const side = Math.min(span, W, H)
  return { x: Math.min(W - side, Math.max(0, nose[0] - side / 2)), y: Math.min(H - side, Math.max(0, nose[1] - side / 2)), w: side, h: side }
}
