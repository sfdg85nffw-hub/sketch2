import { createContext, use, useEffect } from 'react'

export const ImmersiveContext = createContext<(on: boolean) => void>(() => undefined)

/** Hide the navigation while a pose is on screen. */
export function useImmersive(on: boolean): void {
  const set = use(ImmersiveContext)
  useEffect(() => {
    set(on)
    return () => set(false)
  }, [on, set])
}
