import { useState } from 'react'
import { createPicker, rememberRemote, useLocalPhotos } from '../lib/photos/library'
import type { Photo } from '../lib/photos/types'
import type { Subject } from '../lib/settings'
import { Button, Segmented, Sheet } from './controls'
import { SUBJECT_OPTIONS, UploadButton } from './UploadButton'

/** Pick a photo for a tool: a new one, one of mine, or one from the starter pack. */
export function PhotoChooser({ subject, onPick, onClose }: { subject: Subject; onPick: (p: Photo) => void; onClose: () => void }) {
  const { photos } = useLocalPhotos()
  const [show, setShow] = useState<Subject>(subject)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const mine = photos.filter((p) => p.source === 'uploads')
  const pack = photos.filter((p) => p.source === 'starter' && p.subject === show)
  const pick = (p: Photo) => {
    onPick(p)
    onClose()
  }
  const random = async () => {
    setBusy(true)
    setNote(null)
    try {
      const picker = await createPicker(show)
      const p = await picker.next()
      if (!p) return setNote(picker.problem?.message ?? 'No photo could be found.')
      if (p.source === 'pexels') await rememberRemote(p)
      pick(p)
    } catch {
      setNote('No photo could be found.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet title="Choose a photo" onClose={onClose}>
      <div className="row">
        <UploadButton subject={subject} single onAdded={pick} />
        <Button icon="dice" disabled={busy} onClick={() => void random()}>{busy ? 'Finding one…' : 'Surprise me'}</Button>
      </div>
      {note && <p className="note strong" role="alert">{note}</p>}
      {mine.length > 0 && (
        <section className="stack">
          <h3>My photos</h3>
          <Grid photos={mine} onPick={pick} />
        </section>
      )}
      {photos.some((p) => p.source === 'starter') && (
        <section className="stack">
          <h3>Starter pack</h3>
          <Segmented legend="Subject" hideLegend value={show} options={SUBJECT_OPTIONS} onChange={setShow} />
          <Grid photos={pack} onPick={pick} />
        </section>
      )}
    </Sheet>
  )
}

function Grid({ photos, onPick }: { photos: Photo[]; onPick: (p: Photo) => void }) {
  return (
    <ul className="photos">
      {photos.map((p) => (
        <li key={p.id}>
          <button type="button" className="tile" onClick={() => onPick(p)}>
            <img src={p.thumb} alt={p.alt} loading="lazy" />
          </button>
        </li>
      ))}
    </ul>
  )
}
