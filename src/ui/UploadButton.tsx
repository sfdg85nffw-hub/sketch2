import { useRef, useState } from 'react'
import { addUpload } from '../lib/photos/library'
import type { Photo } from '../lib/photos/types'
import type { Subject } from '../lib/settings'
import { Button } from './controls'

export const SUBJECT_OPTIONS: readonly { value: Subject; label: string }[] = [
  { value: 'gesture', label: 'Gesture' },
  { value: 'portraits', label: 'Portraits' },
  { value: 'architecture', label: 'Architecture' },
]

/** Phones offer both the camera and the photo library from this one button. */
export function UploadButton({ subject, onAdded, single }: { subject: Subject; onAdded?: (photo: Photo) => void; single?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string[]>([])
  return (
    <div className="stack">
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple={!single}
        hidden
        onChange={async (e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          setBusy(true)
          setFailed([])
          const bad: string[] = []
          let first: Photo | null = null
          for (const f of files) {
            try {
              const photo = await addUpload(f, subject)
              first ??= photo
            } catch {
              bad.push(f.name)
            }
          }
          setBusy(false)
          setFailed(bad)
          if (first) onAdded?.(first)
        }}
      />
      <div>
        <Button icon="plus" kind="primary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? 'Adding…' : single ? 'Take or add a photo' : 'Add photos'}
        </Button>
      </div>
      {failed.length > 0 && (
        <p className="note strong" role="alert">
          Couldn’t add {failed.join(', ')}. This browser can’t read that format, or its storage is full. Saving the photo as JPEG usually helps.
        </p>
      )}
    </div>
  )
}
