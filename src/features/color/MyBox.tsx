import { useState } from 'react'
import { href } from '../../app/router'
import { placePans, whereIs } from '../../lib/color/box'
import { nameColor, sentenceCase } from '../../lib/color/naming'
import { PAINTS, paintOf } from '../../lib/color/paints'
import { hexToRgb } from '../../lib/color/space'
import { useCalibration } from '../../lib/color/useCalibration'
import { DEFAULT_BOX, updateSettings, useSettings, type Pan } from '../../lib/settings'
import { Button } from '../../ui/controls'
import { BoxDiagram, Swatch } from './parts'

/** Arrange the app's box like the real one. Everything elsewhere refers to pans by this number and place. */
export function MyBox() {
  const { box } = useSettings()
  const calibration = useCalibration()
  const [at, setAt] = useState(1)
  const pans = placePans(box)
  const pan = pans.find((p) => p.number === at) ?? pans[0]
  const save = (next: Pan[][]) => updateSettings({ box: next.filter((r) => r.length > 0) })
  const change = (c: Partial<Pan>) => pan && save(box.map((r, i) => (i === pan.row - 1 ? r.map((p, j) => (j === pan.column - 1 ? { ...p, ...c } : p)) : r)))

  const swap = (dr: number, dc: number) => {
    if (!pan) return
    const [r, c] = [pan.row - 1, pan.column - 1]
    const [r2, c2] = [r + dr, c + dc]
    const next = box.map((row) => [...row])
    const [a, b] = [next[r]?.[c], next[r2]?.[c2]]
    if (!a) return
    if (b) {
      ;(next[r] as Pan[])[c] = b
      ;(next[r2] as Pan[])[c2] = a
    } else if (dr && next[r2]) {
      // A shorter row next door: the pan moves to its end.
      ;(next[r] as Pan[]).splice(c, 1)
      ;(next[r2] as Pan[]).push(a)
    } else return
    const kept = next.filter((row) => row.length > 0)
    save(kept)
    setAt(placePans(kept).find((p) => kept[p.row - 1]?.[p.column - 1] === a)?.number ?? at)
  }
  const add = (row: number) => {
    const next = box.map((r, i) => (i === row ? [...r, { paint: 'empty', name: 'Empty' }] : [...r]))
    save(next)
    setAt(placePans(next).filter((p) => p.row === row + 1).at(-1)?.number ?? 1)
  }
  const pick = (key: string) => {
    if (key === 'own') return change({ paint: `own-${Date.now().toString(36)}`, name: 'My paint' })
    change({ paint: key, name: key === 'empty' ? 'Empty' : (paintOf(key)?.name ?? key) })
  }
  const paint = pan && paintOf(pan.paint)
  const hex = pan && (calibration?.paints[pan.paint]?.full ?? paint?.full)
  const doubled = pan && pan.paint !== 'empty' ? pans.filter((p) => p.paint === pan.paint && p.number !== pan.number) : []

  return (
    <div className="page">
      <div className="inner">
        <div className="row">
          <a className="btn" href={href('color')}>← Color</a>
          <a className="btn" href={href('color', { view: 'calibrate' })}>Calibrate my paints</a>
        </div>
        <section>
          <h1>My box</h1>
          <p>Hold your open box beside the screen and make this match it. Recipes name every pan by number, row and place, so you never need to know a pan by its color.</p>
          <BoxDiagram box={box} calibration={calibration} {...(pan ? { selected: pan.number } : {})} onPick={(p) => setAt(p.number)} />
          <div className="row">
            {box.map((r, i) => <Button key={i} icon="plus" disabled={r.length >= 12} onClick={() => add(i)}>Pan in row {i + 1}</Button>)}
            <Button icon="plus" disabled={box.length >= 6} onClick={() => { const next = [...box, [{ paint: 'empty', name: 'Empty' }]]; save(next); setAt(placePans(next).length) }}>Row</Button>
          </div>
        </section>
        {pan && (
          <section aria-label="Selected pan">
            <h2>Pan {pan.number}: {whereIs(pan)}</h2>
            <label className="stack">
              <b>Paint</b>
              <select className="input" value={pan.paint.startsWith('own-') ? 'own' : pan.paint} onChange={(e) => pick(e.target.value)}>
                {PAINTS.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
                <option value="own">Another paint</option>
                <option value="empty">Empty</option>
              </select>
            </label>
            {pan.paint !== 'empty' && (
              <label className="stack">
                <b>Name on my label</b>
                <input className="input" value={pan.name} maxLength={40} onChange={(e) => change({ name: e.target.value })} onBlur={() => !pan.name.trim() && change({ name: paint?.name ?? 'My paint' })} />
              </label>
            )}
            {hex && <Swatch color={nameColor(hexToRgb(hex))} note={calibration?.paints[pan.paint] ? 'measured from my swatch' : 'estimate'} />}
            {paint && <p className="soft">{paint.pigments}. {sentenceCase([paint.opaque ? 'opaque' : 'transparent', paint.staining && 'staining, hard to lift', paint.granulating && 'granulating'].filter(Boolean).join(', '))}.</p>}
            {pan.paint.startsWith('own-') && !hex && <p className="note strong"><b>No color yet.</b> The app doesn’t know this paint, so recipes leave it out until you calibrate it.</p>}
            {doubled.length > 0 && <p className="note strong"><b>Also in pan {doubled.map((p) => p.number).join(', ')}.</b> Change one of them if that isn’t right.</p>}
            <div className="row">
              <Button icon="left" disabled={pan.column === 1} onClick={() => swap(0, -1)}>Move left</Button>
              <Button icon="right" disabled={pan.column === box[pan.row - 1]?.length} onClick={() => swap(0, 1)}>Move right</Button>
              <Button disabled={pan.row === 1} onClick={() => swap(-1, 0)}>↑ Row up</Button>
              <Button disabled={pan.row === box.length} onClick={() => swap(1, 0)}>↓ Row down</Button>
              <Button icon="trash" disabled={pans.length === 1} onClick={() => { save(box.map((r, i) => (i === pan.row - 1 ? r.filter((_, j) => j !== pan.column - 1) : r))); setAt(Math.max(1, pan.number - 1)) }}>Remove pan</Button>
            </div>
          </section>
        )}
        <section>
          <div className="row"><Button icon="undo" onClick={() => { updateSettings({ box: DEFAULT_BOX }); setAt(1) }}>Back to the standard layout</Button></div>
        </section>
      </div>
    </div>
  )
}
