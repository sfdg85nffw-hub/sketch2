import { useState } from 'react'
import { applyUpdate, useOffline } from '../../lib/offline'
import { PexelsError, searchPexels } from '../../lib/photos/pexels'
import { updateSettings, useSettings, type VisionType } from '../../lib/settings'
import { Button, Segmented, Toggle } from '../../ui/controls'
import { href } from '../../app/router'
import { PenSettings } from '../pen/PenSettings'
import { Credits } from './Credits'

const VISION: readonly { value: VisionType; label: string }[] = [
  { value: 'unsure', label: 'Not sure' },
  { value: 'protan', label: 'Protan' },
  { value: 'deutan', label: 'Deutan' },
  { value: 'tritan', label: 'Tritan' },
]
const VISION_HINT: Record<VisionType, string> = {
  unsure: 'Color warnings check all three types and say which one each applies to.',
  protan: 'Reds look darker and are confused with browns, greens and black.',
  deutan: 'Reds, greens and browns of the same lightness are confused. The most common type.',
  tritan: 'Blues are confused with greens, and yellows with pinks and light grays.',
}

function PexelsKey() {
  const { pexelsKey } = useSettings()
  const [draft, setDraft] = useState(pexelsKey)
  const [state, setState] = useState<{ busy?: boolean; text?: string }>({})
  const save = async () => {
    const key = draft.trim()
    updateSettings({ pexelsKey: key })
    if (!key) return setState({ text: 'Key removed.' })
    setState({ busy: true })
    try {
      await searchPexels({ key, phrase: 'portrait', page: 1, subject: 'portraits' })
      setState({ text: '✓ The key works. Practice now draws on Pexels.' })
    } catch (e) {
      setState({ text: `✕ ${e instanceof PexelsError ? e.message : 'The key could not be checked.'} It has been saved.` })
    }
  }
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <label className="stack">
        <h3>Pexels key</h3>
        <span className="soft">
          Free from <a href="https://www.pexels.com/api/" target="_blank" rel="noreferrer">pexels.com/api</a>. It is kept on this device and only sent to Pexels.
        </span>
        <input className="input" type="password" autoComplete="off" spellCheck={false} value={draft} onChange={(e) => setDraft(e.target.value)} />
      </label>
      <div className="row">
        <Button kind="primary" type="submit" disabled={state.busy || (draft.trim() === pexelsKey && !pexelsKey)}>{state.busy ? 'Checking…' : 'Save and check'}</Button>
        <span role="status">{state.text}</span>
      </div>
    </form>
  )
}

function OfflineStatus() {
  const o = useOffline()
  const text = {
    off: 'Offline use starts with the built app. This is the development version.',
    insecure: 'This address isn’t secure (https), so the browser can’t keep the app for offline use or hold the screen awake. The README shows a simple way to open it over https.',
    unsupported: 'This browser can’t keep the app for offline use.',
    saving: `Saving the app for offline use: ${o.done} of ${o.total} files.`,
    ready: '✓ Everything is saved. The app works without a connection, except for new Pexels photos.',
    partial: `${o.done} of ${o.total} files are saved. The rest will follow when the connection is better.`,
  }[o.state]
  return (
    <section>
      <h2>Offline</h2>
      <p role="status">{text}</p>
      {(o.state === 'ready' || o.state === 'partial' || o.state === 'saving') && <p className="soft">To install it, use your browser’s menu: “Install app” or “Add to Home Screen”.</p>}
      {o.update && <div><Button kind="primary" onClick={applyUpdate}>Reload to update</Button></div>}
    </section>
  )
}

export default function SettingsScreen() {
  const s = useSettings()
  const source = (key: keyof typeof s.sources) => (on: boolean) => updateSettings({ sources: { ...s.sources, [key]: on } })
  return (
    <div className="page">
      <div className="inner">
        <h1>Settings</h1>
        <section>
          <h2>Color vision</h2>
          <Segmented two legend="My type" value={s.vision} options={VISION} onChange={(vision) => updateSettings({ vision })} />
          <p className="soft">{VISION_HINT[s.vision]}</p>
        </section>
        <section>
          <h2>Practice photos</h2>
          <PexelsKey />
          <Toggle label="Use Pexels" hint={s.pexelsKey ? undefined : 'Needs a key first'} checked={s.sources.pexels} onChange={source('pexels')} />
          <Toggle label="Use my photos" checked={s.sources.uploads} onChange={source('uploads')} />
          <Toggle label="Use the starter pack" checked={s.sources.starter} onChange={source('starter')} />
          <Toggle label="Prefer photos shaped like my screen" hint="Asks Pexels for upright photos on an upright screen, wide ones on a wide screen" checked={s.matchScreen} onChange={(matchScreen) => updateSettings({ matchScreen })} />
        </section>
        <section>
          <h2>Paint box</h2>
          <p className="soft">Recipes use the pans in your box, in your order. Measured swatches replace the starting estimates.</p>
          <div className="row">
            <a className="btn" href={href('color', { view: 'box' })}>My box</a>
            <a className="btn" href={href('color', { view: 'calibrate' })}>Calibrate my paints</a>
          </div>
        </section>
        <section>
          <h2>Fude pen</h2>
          <PenSettings />
          <p><a href={href('pen', { view: 'basics' })}>How to measure my nib</a></p>
        </section>
        <OfflineStatus />
        <Credits />
      </div>
    </div>
  )
}
