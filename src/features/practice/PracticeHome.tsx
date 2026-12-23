import { useEffect, useMemo, useState } from 'react'
import { href } from '../../app/router'
import { unlockChime } from '../../lib/chime'
import { lastSession, type SessionRecord } from '../../lib/db'
import { useLocalPhotos } from '../../lib/photos/library'
import type { Photo } from '../../lib/photos/types'
import { updatePractice, useSettings, type Minutes, type PoseCount, type SubjectChoice } from '../../lib/settings'
import { Button, Segmented, Toggle } from '../../ui/controls'

export const SUBJECT_NAMES: Record<SubjectChoice, string> = {
  gesture: 'Gesture',
  portraits: 'Portraits',
  architecture: 'Architecture',
  mixed: 'Mixed',
}
const SUBJECTS = Object.keys(SUBJECT_NAMES) as SubjectChoice[]
export const MINUTES: readonly Minutes[] = [1, 2, 3, 5]
const COUNTS: readonly { value: string; label: string; count: PoseCount }[] = [
  { value: '5', label: '5', count: 5 },
  { value: '10', label: '10', count: 10 },
  { value: '20', label: '20', count: 20 },
  { value: '30', label: '30', count: 30 },
  { value: 'endless', label: 'Until I stop', count: 'endless' },
]

function totalTime(minutes: number, count: PoseCount): string {
  if (count === 'endless') return `${minutes} min each, until you stop`
  const total = minutes * count
  const long = total >= 60 ? `${Math.floor(total / 60)} h${total % 60 ? ` ${total % 60} min` : ''}` : `${total} min`
  return `${count} poses of ${minutes} min, ${long} in all`
}

export function PracticeHome({ onStart }: { onStart: () => void }) {
  const settings = useSettings()
  const p = settings.practice
  const { photos, ready, error } = useLocalPhotos()
  const [last, setLast] = useState<SessionRecord | null>(null)
  useEffect(() => void lastSession().then(setLast), [])
  // A fresh sample picture for each subject on every visit.
  const samples = useMemo(() => {
    const pick = (s: string) => {
      const list = photos.filter((x) => x.source === 'starter' && x.subject === s)
      return list[Math.floor(Math.random() * list.length)]
    }
    return { gesture: pick('gesture'), portraits: pick('portraits'), architecture: pick('architecture') }
  }, [photos])
  const s = settings.sources
  const has = (source: Photo['source']) => photos.some((x) => x.source === source && (p.subject === 'mixed' || x.subject === p.subject))
  const from = [s.pexels && settings.pexelsKey && 'Pexels', s.uploads && has('uploads') && 'your photos', s.starter && has('starter') && 'the starter pack'].filter((x) => typeof x === 'string' && x !== '')
  // With every other source empty or off, the starter pack steps in.
  if (from.length === 0 && has('starter')) from.push('the starter pack')
  const empty = ready && from.length === 0

  return (
    <div className="page">
      <form
        className="inner"
        onSubmit={(e) => {
          e.preventDefault()
          unlockChime()
          onStart()
        }}
      >
        <header className="row spread">
          <h1>Timed practice</h1>
          {last && (
            <a className="btn ghost" href={href('practice/sheet', { session: last.id })}>
              Last contact sheet
            </a>
          )}
        </header>
        <fieldset className="subjects">
          <legend>Subject</legend>
          {SUBJECTS.map((key) => (
            <label key={key} className="subject">
              <input type="radio" name="subject" checked={p.subject === key} onChange={() => updatePractice({ subject: key })} />
              <span className="card">
                <span className={`pic${key === 'mixed' ? ' four' : ''}`}>
                  {key === 'mixed'
                    ? Object.values(samples).map((x) => x && <img key={x.id} src={x.thumb} alt="" />)
                    : samples[key] && <img src={samples[key].thumb} alt="" />}
                </span>
                <span className="name">{SUBJECT_NAMES[key]}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="home-cols">
          <div className="minutes">
            <Segmented
              legend="Minutes per pose"
              value={p.minutes}
              options={MINUTES.map((m) => ({ value: m, label: m }))}
              onChange={(minutes) => updatePractice({ minutes })}
            />
          </div>
          <Segmented
            legend="Number of poses"
            value={String(p.count)}
            options={COUNTS}
            onChange={(v) => updatePractice({ count: v === 'endless' ? v : Number(v) })}
          />
        </div>
        <section>
          <Toggle label="Soft chime" hint="Sounds 10 seconds before the end of a pose" checked={p.chime} onChange={(chime) => updatePractice({ chime })} />
          <Toggle label="5-second gap between poses" hint="Time to turn the page" checked={p.gap} onChange={(gap) => updatePractice({ gap })} />
        </section>
        {error && <p className="note strong">{error} Reload to try again.</p>}
        {empty ? (
          <section className="note strong stack">
            <p>
              <b>There are no {p.subject === 'mixed' ? '' : `${SUBJECT_NAMES[p.subject].toLowerCase()} `}photos to practice from yet.</b> Add some of your own, or a free Pexels key for endless variety.
            </p>
            <div className="row">
              <a className="btn primary" href={href('photos')}>Add photos</a>
              <a className="btn ghost" href={href('settings')}>Add a Pexels key</a>
            </div>
          </section>
        ) : (
          <>
            <p className="soft">
              {from.length > 0 && <>Photos come from {new Intl.ListFormat('en').format(from as string[])}. </>}
              <a href={href('settings')}>Change sources</a>
              {!settings.pexelsKey && ' or add a free Pexels key for endless variety.'}
            </p>
            <div className="startbar">
              <Button kind="primary" big icon="play" type="submit">
                Start
              </Button>
              <span className="soft">{totalTime(p.minutes, p.count)}</span>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
