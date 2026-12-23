import { useState } from 'react'
import { href } from '../../app/router'
import { deleteUpload, setUploadSubject, useLocalPhotos } from '../../lib/photos/library'
import type { Photo } from '../../lib/photos/types'
import type { Subject } from '../../lib/settings'
import { Button, Segmented, Sheet } from '../../ui/controls'
import { PhotoCredit } from '../../ui/PhotoCredit'
import { SUBJECT_OPTIONS, UploadButton } from '../../ui/UploadButton'
import { PHOTO_TOOLS } from '../practice/ContactSheet'

export default function PhotosScreen() {
  const { photos, ready, error } = useLocalPhotos()
  const [subject, setSubject] = useState<Subject>('portraits')
  const [open, setOpen] = useState<string | null>(null)
  const mine = photos.filter((p) => p.source === 'uploads')
  const pack = photos.filter((p) => p.source === 'starter')
  const shown = photos.find((p) => p.id === open)
  return (
    <div className="page">
      <div className="inner">
        <h1>Photos</h1>
        <section>
          <h2>My photos</h2>
          <p className="soft">They stay on this device and are never sent anywhere. Say what they show, so timed practice knows when to use them.</p>
          <Segmented legend="The photos I’m adding show" value={subject} options={SUBJECT_OPTIONS} onChange={setSubject} />
          <UploadButton subject={subject} />
          {ready && mine.length === 0 && <p>You haven’t added any photos yet.</p>}
          <Tiles photos={mine} onOpen={setOpen} />
        </section>
        {(pack.length > 0 || error) && (
          <section>
            <h2>Starter pack</h2>
            <p className="soft">Public domain and CC0 photos that come with the app, so it works with no key and no connection.</p>
            {error && <p className="note strong">{error}</p>}
            {SUBJECT_OPTIONS.map((s) => [s, pack.filter((p) => p.subject === s.value)] as const).filter(([, list]) => list.length > 0).map(([s, list]) => (
              <div key={s.value} className="stack">
                <h3>{s.label}</h3>
                <Tiles photos={list} onOpen={setOpen} />
              </div>
            ))}
          </section>
        )}
      </div>
      {shown && <PhotoSheet photo={shown} onClose={() => setOpen(null)} />}
    </div>
  )
}

function Tiles({ photos, onOpen }: { photos: Photo[]; onOpen: (id: string) => void }) {
  return (
    <ul className="photos">
      {photos.map((p) => (
        <li key={p.id}>
          <button type="button" className="tile" onClick={() => onOpen(p.id)}>
            <img src={p.thumb} alt={p.alt} loading="lazy" />
          </button>
        </li>
      ))}
    </ul>
  )
}

function PhotoSheet({ photo, onClose }: { photo: Photo; onClose: () => void }) {
  const [sure, setSure] = useState(false)
  return (
    <Sheet title={photo.alt} onClose={onClose}>
      <img src={photo.src} alt={photo.alt} style={{ maxHeight: '46dvh', maxWidth: '100%', margin: '0 auto', borderRadius: 8 }} />
      <PhotoCredit photo={photo} inline />
      <div className="stack">
        <h3>Open in</h3>
        <div className="row">
          {PHOTO_TOOLS.map((t) => (
            <a key={t.path} className="btn" href={href(t.path, { photo: photo.id })}>{t.name}</a>
          ))}
        </div>
      </div>
      {photo.source === 'uploads' && (
        <>
          <Segmented legend="This photo shows" value={photo.subject} options={SUBJECT_OPTIONS} onChange={(s) => void setUploadSubject(photo, s)} />
          {sure ? (
            <div className="row">
              <span>Delete this photo from the app?</span>
              <Button kind="primary" onClick={() => void deleteUpload(photo).then(onClose)}>Delete</Button>
              <Button kind="ghost" onClick={() => setSure(false)}>Keep</Button>
            </div>
          ) : (
            <div><Button kind="ghost" icon="trash" onClick={() => setSure(true)}>Delete photo</Button></div>
          )}
        </>
      )}
    </Sheet>
  )
}
