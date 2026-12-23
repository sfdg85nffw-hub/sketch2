import { loadFit } from '../db'
import { findFace, findPose, headCrop } from '../detect/vision'
import { fitHead, startingFit, type HeadFit } from './fit'

export type HeadSource = 'found' | 'unsure' | 'manual' | 'none'
export interface HeadState {
  fit: HeadFit
  source: HeadSource
  doubts: string[]
  /** Whether a figure or a face was seen at all. */
  person: boolean
}

/** What the detectors said about each photo, so coming back to one is instant. */
const known = new Map<string, HeadState>()
export const detectedHead = (id: string) => known.get(id)

/** The user's own fit if there is one, otherwise the best automatic one. */
export async function findHead(id: string, img: HTMLImageElement): Promise<HeadState> {
  const saved = await loadFit<HeadFit>('loomis', id)
  if (saved) return { fit: saved, source: 'manual', doubts: [], person: true }
  const before = known.get(id)
  if (before) return before
  const [w, h] = [img.naturalWidth, img.naturalHeight]
  const pose = await findPose(img)
  const face = await findFace(img, pose ? headCrop(pose, w, h) : null)
  let s: HeadState
  if (face) {
    const f = fitHead(face, pose)
    const doubts = face.zoomed ? [...f.doubts, 'I had to search hard to find a face'] : f.doubts
    s = { fit: f, source: doubts.length ? 'unsure' : 'found', doubts, person: true }
  } else {
    const crop = pose && headCrop(pose, w, h)
    s = { fit: startingFit(w, h, crop ? { center: [crop.x + crop.w / 2, crop.y + crop.h * 0.42], radius: crop.w * 0.27 } : null), source: 'none', doubts: [], person: pose !== null }
  }
  known.set(id, s)
  return s
}
