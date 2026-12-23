import { useEffect, useState } from 'react'
import { navigate, useRoute } from '../../app/router'
import { loadImage } from './image'
import { findPhoto } from './library'
import type { Photo } from './types'

export interface OpenPhoto {
  photo: Photo | null
  img: HTMLImageElement | null
  loading: boolean
  error: string | null
  open: (photo: Photo) => void
  close: () => void
}

/** The photo named in the address bar, loaded and ready for its pixels to be read. */
export function usePhoto(tool: string): OpenPhoto {
  const id = useRoute().params.get('photo')
  const [state, setState] = useState<{ id: string | null; photo: Photo | null; img: HTMLImageElement | null; error: string | null }>({ id: null, photo: null, img: null, error: null })
  useEffect(() => {
    if (!id) return
    let live = true
    void (async () => {
      const photo = await findPhoto(id).catch(() => null)
      if (!live) return
      if (!photo) return setState({ id, photo: null, img: null, error: 'This photo is no longer on this device.' })
      try {
        const img = await loadImage(photo.src)
        if (live) setState({ id, photo, img, error: null })
      } catch (e) {
        if (live) setState({ id, photo, img: null, error: e instanceof Error ? e.message : 'This photo could not be loaded.' })
      }
    })()
    return () => {
      live = false
    }
  }, [id])
  const current = id !== null && state.id === id
  return {
    photo: current ? state.photo : null,
    img: current ? state.img : null,
    loading: id !== null && !current,
    error: current ? state.error : null,
    open: (p) => navigate(tool, { photo: p.id }),
    close: () => navigate(tool),
  }
}
