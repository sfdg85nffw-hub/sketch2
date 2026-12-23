import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { href } from '../../app/router'
import { mistakeText } from '../../lib/color/confusion'
import { compareWith } from '../../lib/color/describe'
import { FAMILIES, nameColor, sentenceCase, type Family } from '../../lib/color/naming'
import { colorMap, familyShares, findColor, valueView, type Patch, type Pixels } from '../../lib/color/regions'
import { averageRgb, rgbToHex, type Rgb } from '../../lib/color/space'
import { clamp, type Vec2 } from '../../lib/math/vec'
import { imagePixels, makeCanvas } from '../../lib/photos/image'
import { usePhoto } from '../../lib/photos/usePhoto'
import { useSettings } from '../../lib/settings'
import { Button, Segmented, Slider, Toggle } from '../../ui/controls'
import { PhotoChooser } from '../../ui/PhotoChooser'
import { PhotoCredit } from '../../ui/PhotoCredit'
import { PhotoStage, type PhotoStageHandle, type StagePointer, type View } from '../../ui/PhotoStage'
import { Workspace } from '../../ui/Workspace'
import { Recipes } from './Recipes'
import { Swatch, ValueBar } from './parts'

type Mode = 'identify' | 'find' | 'map' | 'values'
const MODES: readonly { value: Mode; label: string }[] = [
  { value: 'identify', label: 'Identify' },
  { value: 'find', label: 'Find a color' },
  { value: 'map', label: 'Color map' },
  { value: 'values', label: 'Values' },
]
/** Loupe sizes in screen pixels. */
const SIZES = { small: 7, medium: 14, large: 28 } as const
type Size = keyof typeof SIZES

interface Picked {
  rgb: Rgb
  around: Rgb | null
}

export function ColorPhoto() {
  const p = usePhoto('color')
  const { photo, img } = p
  const { vision } = useSettings()
  const [choosing, setChoosing] = useState(false)
  const [mode, setMode] = useState<Mode>('identify')
  const [size, setSize] = useState<Size>('medium')
  const [spot, setSpot] = useState<Vec2 | null>(null)
  const [picked, setPicked] = useState<Picked | null>(null)
  /** The color recipes are worked out for: follows the loupe once it rests. */
  const [settled, setSettled] = useState<Rgb | null>(null)
  const [dragging, setDragging] = useState(false)
  const [family, setFamily] = useState<Family | null>(null)
  const [count, setCount] = useState(6)
  const [region, setRegion] = useState<number | null>(null)
  const [outlines, setOutlines] = useState(false)
  const [steps, setSteps] = useState<0 | 3 | 5>(0)
  const stage = useRef<PhotoStageHandle>(null)

  const px = useMemo(() => (img ? imagePixels(img, 1600) : null), [img])
  const small = useMemo(() => (img ? imagePixels(img, 900) : null), [img])
  const k = px && img ? px.width / img.naturalWidth : 1

  const shares = useMemo(() => (small && mode === 'find' ? familyShares(small) : null), [small, mode])
  const map = useMemo(() => (small && mode === 'map' ? colorMap(small, count) : null), [small, mode, count])
  const found = useMemo(() => (small && mode === 'find' && family ? findColor(small, family) : null), [small, mode, family])
  const values = useMemo(() => (small && mode === 'values' ? valueView(small, steps || null) : null), [small, mode, steps])
  const layers = useMemo(() => {
    if (!small) return null
    if (found) return { base: findLayer(small, found.mask), mask: maskLayer(found.mask, found.width, found.height), edges: edgeLayer(found.mask, found.width, found.height) }
    if (map) return { base: flatLayer(map.labels, map.width, map.height, map.regions.map((r) => r.color.rgb)), mask: null, edges: edgeLayer(map.labels, map.width, map.height) }
    if (values) return { base: grayLayer(values.gray, values.width, values.height), mask: null, edges: null }
    return null
  }, [small, found, map, values])

  const read = useCallback(
    (at: Vec2, scale: number) => {
      if (!px) return
      const r = Math.max(1, (SIZES[size] / scale) * k)
      const rgb = averageRgb(px.data, px.width, px.height, at[0] * k, at[1] * k, r)
      if (!rgb) return
      setPicked({ rgb, around: averageRgb(px.data, px.width, px.height, at[0] * k, at[1] * k, r * 5, r * 1.8) })
    },
    [px, k, size],
  )
  // Start in the middle, so the screen already shows what it does.
  useEffect(() => {
    if (!img) return
    setSpot([img.naturalWidth / 2, img.naturalHeight / 2])
    setRegion(null)
    setFamily(null)
  }, [img])
  useEffect(() => {
    if (!spot || region !== null) return
    const v = stage.current?.view()
    read(spot, v?.scale ?? 1)
  }, [spot, read, region])
  useEffect(() => {
    const t = setTimeout(() => setSettled(picked?.rgb ?? null), dragging ? 220 : 30)
    return () => clearTimeout(t)
  }, [picked, dragging])

  const named = picked && nameColor(picked.rgb)
  const against = picked?.around ? compareWith(picked.rgb, picked.around) : null
  const warning = useMemo(() => (picked && !dragging ? mistakeText(picked.rgb, vision) : null), [picked, vision, dragging])

  const chooseRegion = (n: number | null) => {
    setRegion(n)
    const r = map?.regions[(n ?? 0) - 1]
    if (n !== null && r) setPicked({ rgb: r.color.rgb, around: null })
  }

  const base = (ctx: CanvasRenderingContext2D, v: View) => {
    if (!img) return
    const [w, h] = [img.naturalWidth * v.scale, img.naturalHeight * v.scale]
    if (layers && !(mode === 'map' && outlines)) ctx.drawImage(layers.base, v.x, v.y, w, h)
    else ctx.drawImage(img, v.x, v.y, w, h)
  }
  const paint = (ctx: CanvasRenderingContext2D, v: View) => {
    if (!img) return
    const [w, h] = [img.naturalWidth * v.scale, img.naturalHeight * v.scale]
    const at = (q: readonly [number, number], from: Pixels | { width: number }): Vec2 => [v.x + ((q[0] + 0.5) / from.width) * w, v.y + ((q[1] + 0.5) / from.width) * w]
    if (found && layers?.mask && found.spots.length) {
      hatch(ctx, layers.mask, v, w, h)
      if (layers.edges) ctx.drawImage(layers.edges, v.x, v.y, w, h)
      found.spots.slice(0, 5).forEach((s, i) => numberTag(ctx, at(s.at, found), String(i + 1)))
    }
    if (map && layers?.edges) {
      ctx.drawImage(layers.edges, v.x, v.y, w, h)
      for (const r of map.regions) for (const s of labelSpots(r.spots, map.width * map.height)) numberTag(ctx, at(s.at, map), String(r.number), r.number === region)
    }
    if (values) for (const s of values.spots) if ((s.room / values.width) * w > 13) numberTag(ctx, at(s.at, values), String(s.value))
    if (spot && region === null && (mode === 'identify' || dragging)) loupe(ctx, v, img, v.toScreen(spot), SIZES[size], dragging, named ? `${sentenceCase(named.name)}, value ${named.value}` : '')
  }

  const move = (e: StagePointer) => {
    if (!img) return
    const q: Vec2 = [clamp(e.image[0], 0, img.naturalWidth - 1), clamp(e.image[1], 0, img.naturalHeight - 1)]
    if (map) {
      const [x, y] = [Math.floor((q[0] / img.naturalWidth) * map.width), Math.floor((q[1] / img.naturalHeight) * map.height)]
      chooseRegion((map.labels[y * map.width + x] ?? 0) + 1)
      return
    }
    setRegion(null)
    setSpot(q)
  }

  return (
    <>
      <Workspace
        label="Color"
        stage={
          <>
            {img && (
              <PhotoStage
                handle={stage}
                image={img}
                label={`${photo?.alt ?? 'Photo'}. ${named ? `Picked: ${named.name}, value ${named.value}.` : ''}`}
                base={base}
                paint={paint}
                cursor="crosshair"
                onDown={(e) => {
                  setDragging(true)
                  move(e)
                  return true
                }}
                onMove={move}
                onUp={() => setDragging(false)}
              />
            )}
            {!photo && !p.loading && (
              <div className="stage-msg">
                {p.error && <p className="badge">{p.error}</p>}
                <p>Load a photo to name its colors and mix them from your box.</p>
                <Button kind="primary" icon="photos" onClick={() => setChoosing(true)}>Choose a photo</Button>
              </div>
            )}
            {photo && p.error && <div className="stage-msg"><p className="badge">{p.error}</p></div>}
            {p.loading && <div className="stage-msg"><span className="badge"><span className="spin" /> Loading…</span></div>}
            {photo && <div className="stage-tools tl"><Button icon="photos" onClick={() => setChoosing(true)}>Photo</Button></div>}
            {photo && <PhotoCredit photo={photo} />}
          </>
        }
        panel={
          <>
            <h1>Color</h1>
            {!photo && <p>Tap anywhere in a photo to hear what color it is, how light it is from 1 (black) to 10 (white), what you might mistake it for, and how to mix it.</p>}
            {img && (
              <>
                <Segmented two legend="View" hideLegend value={mode} options={MODES} onChange={(m) => { setMode(m); setRegion(null) }} />
                {mode === 'find' && shares && (
                  <section className="stack">
                    <h2>Find a color</h2>
                    <div className="families">
                      {FAMILIES.map((f) => {
                        const s = shares.find((x) => x.family === f)?.share ?? 0
                        return (
                          <button type="button" key={f} className="btn" aria-pressed={family === f} onClick={() => setFamily(family === f ? null : f)}>
                            {sentenceCase(f)} <span className="soft small">{s < 0.002 ? 'none' : s < 0.01 ? 'under 1%' : `${Math.round(s * 100)}%`}</span>
                          </button>
                        )
                      })}
                    </div>
                    {family && found && (
                      <p className="note strong" aria-live="polite">
                        {found.spots.length === 0 ? (
                          <><b>Nothing {family} here.</b> The whole photo is shown in gray.</>
                        ) : (
                          <><b>{sentenceCase(family)} is hatched</b> and the rest is gray. {found.spots.length === 1 ? 'It is in one place' : `Numbers mark the ${Math.min(5, found.spots.length)} largest places`}, about {percent(found.share)} of the photo.</>
                        )}
                      </p>
                    )}
                    {!family && <p className="soft">Pick a color. Everything of that color gets a hatched highlight, and the rest turns gray.</p>}
                  </section>
                )}
                {mode === 'map' && map && (
                  <section className="stack">
                    <h2>Color map</h2>
                    <Slider label="Number of colors" min={5} max={8} value={count} onChange={(n) => { setCount(n); setRegion(null) }} />
                    <Toggle label="Outlines over the photo" checked={outlines} onChange={setOutlines} />
                    <ul className="regions">
                      {map.regions.map((r) => (
                        <li key={r.number}>
                          <button type="button" aria-pressed={region === r.number} onClick={() => chooseRegion(region === r.number ? null : r.number)}>
                            <span className="n">{r.number}</span>
                            <Swatch color={r.color} note={percent(r.share)} />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <p className="small soft">Numbered from lightest to darkest. Tap one to see how to mix it.</p>
                  </section>
                )}
                {mode === 'values' && (
                  <section className="stack">
                    <h2>Values only</h2>
                    <Segmented legend="Values" hideLegend value={steps} options={[{ value: 0, label: 'All' }, { value: 5, label: '5 steps' }, { value: 3, label: '3 steps' }]} onChange={setSteps} />
                    <p className="soft">{steps ? 'Each flat shape carries its value from 1 (black) to 10 (white).' : 'Color is gone and lightness is left: judge shapes of light and dark.'}</p>
                  </section>
                )}
                {named && picked && (
                  <section className="stack" aria-live="polite" aria-label="This color">
                    <div className="named">
                      <span className="chip" style={{ background: rgbToHex(picked.rgb) }} aria-hidden="true" />
                      <div>
                        <p className="name">{sentenceCase(named.name)}</p>
                        <p>Value <b>{named.value}</b> of 10{region !== null ? ` · region ${region}` : ''}</p>
                      </div>
                    </div>
                    <ValueBar value={named.value} />
                    {against && region === null && <p>{against.text}</p>}
                    {warning && <p className="note strong"><b>! </b>{warning}</p>}
                    {mode === 'identify' && (
                      <Segmented legend="Area to average" value={size} options={[{ value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium' }, { value: 'large', label: 'Large' }]} onChange={setSize} />
                    )}
                  </section>
                )}
                {settled && <Recipes rgb={settled} />}
              </>
            )}
            <div className="row">
              <a className="btn" href={href('color', { view: 'box' })}>My box</a>
              <a className="btn" href={href('color', { view: 'calibrate' })}>Calibrate my paints</a>
            </div>
          </>
        }
      />
      {choosing && <PhotoChooser subject="portraits" onPick={p.open} onClose={() => setChoosing(false)} />}
    </>
  )
}

const percent = (s: number) => (s < 0.01 ? 'under 1%' : `${Math.round(s * 100)}%`)
const labelSpots = (spots: readonly Patch[], total: number) => spots.filter((s, i) => i === 0 || s.area > total * 0.015).slice(0, 4)

// ---------- Layers, drawn once at reduced size ----------

function layer(width: number, height: number, fill: (d: Uint8ClampedArray) => void): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(width, height)
  const image = ctx.createImageData(width, height)
  fill(image.data)
  ctx.putImageData(image, 0, 0)
  return c
}

const grayOf = (d: Uint8ClampedArray, i: number) => 0.2126 * (d[i] as number) + 0.7152 * (d[i + 1] as number) + 0.0722 * (d[i + 2] as number)

function findLayer(px: Pixels, mask: Uint8Array) {
  return layer(px.width, px.height, (o) => {
    for (let i = 0; i < mask.length; i++) {
      const j = i * 4
      // Squeezed toward mid-gray, so the found color stands out by contrast as well as by hatching.
      const g = 60 + grayOf(px.data, j) * 0.5
      o[j] = mask[i] ? (px.data[j] as number) : g
      o[j + 1] = mask[i] ? (px.data[j + 1] as number) : g
      o[j + 2] = mask[i] ? (px.data[j + 2] as number) : g
      o[j + 3] = 255
    }
  })
}
const maskLayer = (mask: Uint8Array, w: number, h: number) => layer(w, h, (o) => mask.forEach((m, i) => (o[i * 4 + 3] = m ? 255 : 0)))
const grayLayer = (g: Uint8ClampedArray, w: number, h: number) => layer(w, h, (o) => g.forEach((v, i) => o.set([v, v, v, 255], i * 4)))
const flatLayer = (labels: Uint8Array, w: number, h: number, colors: readonly Rgb[]) => layer(w, h, (o) => labels.forEach((l, i) => o.set([...(colors[l] ?? [128, 128, 128]), 255], i * 4)))

/** Borders between labels: a white line with a dark one beside it, visible on anything. */
function edgeLayer(labels: Uint8Array, w: number, h: number) {
  return layer(w, h, (o) => {
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x
        const l = labels[i]
        if (labels[i + 1] !== l || labels[i + w] !== l) {
          o.set([255, 255, 255, 235], i * 4)
          for (const n of [i - 1, i - w]) if (!o[n * 4 + 3]) o.set([16, 16, 16, 220], n * 4)
        }
      }
  })
}

/** Diagonal strokes over the found color, white edged with black so they show on any color. */
function hatch(ctx: CanvasRenderingContext2D, mask: HTMLCanvasElement, v: View, w: number, h: number) {
  const dpr = Math.min(devicePixelRatio, 2)
  const [c, g] = makeCanvas(Math.round(v.width * dpr), Math.round(v.height * dpr))
  g.scale(dpr, dpr)
  for (const [color, width] of [['rgba(16,16,16,0.85)', 3.4], ['#ffffff', 1.5]] as const) {
    g.strokeStyle = color
    g.lineWidth = width
    g.beginPath()
    for (let x = -v.height; x < v.width; x += 11) {
      g.moveTo(x, v.height)
      g.lineTo(x + v.height, 0)
    }
    g.stroke()
  }
  g.globalCompositeOperation = 'destination-in'
  g.drawImage(mask, v.x, v.y, w, h)
  ctx.drawImage(c, 0, 0, v.width, v.height)
}

function numberTag(ctx: CanvasRenderingContext2D, [x, y]: Vec2, text: string, on = false) {
  ctx.save()
  ctx.beginPath()
  ctx.arc(x, y, on ? 16 : 12.5, 0, Math.PI * 2)
  ctx.fillStyle = on ? '#101010' : '#ffffff'
  ctx.strokeStyle = on ? '#ffffff' : '#101010'
  ctx.lineWidth = on ? 3 : 2
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = on ? '#ffffff' : '#101010'
  ctx.font = `700 ${on ? 17 : 14}px 'Atkinson Hyperlegible Next Variable', system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, y + 1)
  ctx.restore()
}

/** The sampled area, and while dragging a magnifier clear of the finger with the answer written on it. */
function loupe(ctx: CanvasRenderingContext2D, v: View, img: HTMLImageElement, [x, y]: Vec2, r: number, lens: boolean, text: string) {
  ctx.save()
  const ring = (cx: number, cy: number, radius: number, width: number) => {
    for (const [color, w] of [['#101010', width + 3], ['#ffffff', width]] as const) {
      ctx.strokeStyle = color
      ctx.lineWidth = w
      ctx.beginPath()
      ctx.arc(cx, cy, radius, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
  ring(x, y, r + 2, 2)
  if (lens) {
    const R = 56
    const zoom = 3
    const cx = clamp(x, R + 6, v.width - R - 6)
    const cy = y - R - 64 > 6 ? y - R - 50 : y + R + 60
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, R, 0, Math.PI * 2)
    ctx.clip()
    ctx.fillStyle = '#777'
    ctx.fill()
    const s = v.scale * zoom
    const [ix, iy] = v.toImage([x, y])
    ctx.drawImage(img, cx - ix * s, cy - iy * s, img.naturalWidth * s, img.naturalHeight * s)
    ctx.restore()
    ring(cx, cy, R, 3)
    ring(cx, cy, r * zoom > R - 6 ? R - 8 : r * zoom, 1.4)
    ctx.font = "600 14px 'Atkinson Hyperlegible Next Variable', system-ui, sans-serif"
    const w = ctx.measureText(text).width + 16
    const tx = clamp(cx - w / 2, 4, v.width - w - 4)
    const ty = cy < y ? cy - R - 30 : cy + R + 6
    ctx.fillStyle = 'rgba(16,16,16,0.92)'
    ctx.beginPath()
    ctx.roundRect(tx, clamp(ty, 4, v.height - 28), w, 25, 5)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, tx + 8, clamp(ty, 4, v.height - 28) + 13)
  }
  ctx.restore()
}
