import type { Photo } from '../lib/photos/types'

export function PhotoCredit({ photo, inline }: { photo: Photo; inline?: boolean }) {
  const c = photo.credit
  if (!c) return null
  return (
    <p className={inline ? 'small soft' : 'credit'}>
      Photo: {c.name} ·{' '}
      <a href={c.url} target="_blank" rel="noreferrer">
        {c.site}
      </a>
      {photo.source === 'starter' && ` · ${c.license}`}
    </p>
  )
}
