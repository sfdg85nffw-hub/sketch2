import { useEffect, useState } from 'react'

export type WakeState = 'off' | 'on' | 'unavailable'

/** Keep the screen awake while `active`. Needs HTTPS or localhost; without it, says so. */
export function useWakeLock(active: boolean): WakeState {
  const [state, setState] = useState<WakeState>('off')
  useEffect(() => {
    if (!active) return
    if (!('wakeLock' in navigator)) {
      setState('unavailable')
      return
    }
    let lock: WakeLockSentinel | null = null
    let live = true
    const take = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const got = await navigator.wakeLock.request('screen')
        if (!live) return void got.release()
        lock = got
        setState('on')
      } catch {
        if (live) setState('unavailable')
      }
    }
    // The browser drops the lock whenever the tab is hidden, so take it again on return.
    const onVisible = () => void take()
    document.addEventListener('visibilitychange', onVisible)
    void take()
    return () => {
      live = false
      document.removeEventListener('visibilitychange', onVisible)
      void lock?.release().catch(() => undefined)
      setState('off')
    }
  }, [active])
  return state
}
