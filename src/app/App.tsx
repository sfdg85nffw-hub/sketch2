import { Component, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Icon } from '../ui/icons'
import { Sheet } from '../ui/controls'
import { applyUpdate, useOffline } from '../lib/offline'
import { ImmersiveContext } from './immersive'
import { href, useRoute } from './router'
import { SCREENS } from './screens'

class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  override render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="page">
        <div className="inner">
          <h1>This screen stopped working</h1>
          <p>{this.state.error.message}</p>
          <p>Your photos and settings are safe. Reloading usually fixes it.</p>
          <p><button type="button" className="btn primary" onClick={() => location.reload()}>Reload</button></p>
        </div>
      </div>
    )
  }
}

export function App() {
  const route = useRoute()
  const [immersive, setImmersive] = useState(false)
  const [more, setMore] = useState(false)
  const { update } = useOffline()
  const [later, setLater] = useState(false)
  const screen = SCREENS.find((s) => s.path === route.path.split('/')[0]) ?? SCREENS[0]
  const hidden = SCREENS.filter((s) => !s.primary)
  const inMore = hidden.find((s) => s === screen)

  useEffect(() => {
    document.title = screen ? `${screen.name} · Sketchbook Side` : 'Sketchbook Side'
  }, [screen])

  if (!screen) return null
  const View = screen.view
  return (
    <ImmersiveContext value={setImmersive}>
      <div className={`app${immersive ? ' immersive' : ''}`}>
        <nav className="nav" aria-label="Tools">
          {SCREENS.map((s) => (
            <a key={s.path} href={href(s.path)} aria-current={s === screen ? 'page' : undefined} className={`${s.primary ? '' : 'wide-only'}${s.path === 'photos' ? ' last' : ''}`}>
              <Icon name={s.icon} />
              {s.name}
            </a>
          ))}
          <button type="button" className="narrow-only" aria-current={inMore ? 'page' : undefined} onClick={() => setMore(true)}>
            <Icon name={inMore?.icon ?? 'more'} />
            {inMore?.name ?? 'More'}
          </button>
        </nav>
        <main>
          <Guard key={screen.path}>
            <Suspense fallback={<div className="stage-msg"><div className="spin" role="status" aria-label="Loading" /></div>}>
              <View />
            </Suspense>
          </Guard>
        </main>
      </div>
      {update && !later && !immersive && (
        <div className="toast" role="status">
          <span>A new version is ready.</span>
          <button type="button" className="btn primary" onClick={applyUpdate}>Reload</button>
          <button type="button" className="btn" onClick={() => setLater(true)}>Later</button>
        </div>
      )}
      {more && (
        <Sheet title="More tools" onClose={() => setMore(false)}>
          <ul className="stack">
            {hidden.map((s) => (
              <li key={s.path}>
                <a className="btn more-item" href={href(s.path)} onClick={() => setMore(false)} aria-current={s === screen ? 'page' : undefined}>
                  <Icon name={s.icon} />
                  <span>
                    {s.name}
                    <span className="small soft">{s.about}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </ImmersiveContext>
  )
}
