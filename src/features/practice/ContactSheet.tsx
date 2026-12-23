import { useEffect, useState } from 'react'
import { href, useRoute } from '../../app/router'
import { db, lastSession, type SessionRecord } from '../../lib/db'
import { findPhoto } from '../../lib/photos/library'
import type { Photo } from '../../lib/photos/types'
import { Icon } from '../../ui/icons'
import { PhotoCredit } from '../../ui/PhotoCredit'
import { SUBJECT_NAMES } from './PracticeHome'

export const PHOTO_TOOLS = [
  { path: 'loomis', name: 'Loomis' },
  { path: 'gesture', name: 'Gesture' },
  { path: 'color', name: 'Color' },
  { path: 'pen', name: 'Pen' },
] as const

const spent = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}` : `${s} s`)

export function ContactSheet() {
  const id = useRoute().params.get('session')
  const [state, setState] = useState<{ record: SessionRecord; photos: (Photo | null)[] } | null | 'none'>(null)
  useEffect(() => {
    void (async () => {
      const record = (id ? await (await db()).get('sessions', id) : await lastSession()) ?? null
      if (!record) return setState('none')
      const photos = await Promise.all(record.poses.map((x) => findPhoto(x.photoId).catch(() => null)))
      setState({ record, photos })
    })().catch(() => setState('none'))
  }, [id])

  if (state === null) return <div className="stage-msg"><div className="spin" role="status" aria-label="Loading" /></div>
  if (state === 'none')
    return (
      <div className="page"><div className="inner">
        <h1>No session to show</h1>
        <p>Finish a timed practice and its photos will be collected here.</p>
        <p><a className="btn primary" href={href('practice')}>Go to practice</a></p>
      </div></div>
    )
  const { record, photos } = state
  const total = record.poses.reduce((n, x) => n + x.seconds, 0)
  return (
    <div className="page">
      <div className="inner">
        <header className="row spread">
          <div>
            <h1>Contact sheet</h1>
            <p className="soft num">
              {SUBJECT_NAMES[record.subject]}, {record.poses.length} {record.poses.length === 1 ? 'pose' : 'poses'}, {spent(total)} of drawing
            </p>
          </div>
          <a className="btn primary" href={href('practice')}>
            <Icon name="practice" /> Practice again
          </a>
        </header>
        <p>Take any photo further by opening it in one of the tools.</p>
        <ul className="photos large">
          {record.poses.map((pose, i) => {
            const photo = photos[i]
            return (
              <li key={`${pose.photoId}-${i}`}>
                <div className="tile">
                  {photo ? <img src={photo.thumb} alt={photo.alt} loading="lazy" crossOrigin={photo.source === 'pexels' ? 'anonymous' : undefined} /> : <p className="stage-msg small">This photo has been removed.</p>}
                </div>
                <p className="small num">
                  <b>{i + 1}</b> · {spent(pose.seconds)}
                </p>
                {photo && <PhotoCredit photo={photo} inline />}
                {photo && (
                  <div className="openin">
                    {PHOTO_TOOLS.map((t) => (
                      <a key={t.path} className="btn" href={href(t.path, { photo: photo.id })} aria-label={`Open photo ${i + 1} in ${t.name}`}>
                        {t.name}
                      </a>
                    ))}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
