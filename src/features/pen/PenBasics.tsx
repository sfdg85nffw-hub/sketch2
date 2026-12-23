import { useState } from 'react'
import { href, navigate } from '../../app/router'
import { ribbon } from '../../lib/pen/paint'
import { useSettings } from '../../lib/settings'
import { Button, Slider, Toggle } from '../../ui/controls'
import { PenSettings } from './PenSettings'
import { TREATMENTS } from '../../lib/pen/zones'
import { PatternChip } from './parts'

/** The nib is bent up by this much. Held at the same angle, the bend lies flat on the paper. */
const BEND = 45

export function lineWidth(angle: number, flipped: boolean, thin: number, thick: number): number {
  if (flipped) return thin
  const t = Math.min(1, Math.max(0, (angle - BEND) / (78 - BEND)))
  const steep = thin + (thick - thin) * 0.12
  return thick + (steep - thick) * (t * t * (3 - 2 * t)) ** 0.8
}

const GRIPS = [
  { name: 'Low', angle: 42, flipped: false, text: 'The bent part lies flat on the paper. Broad line, for blacks and shadow sides.' },
  { name: 'Steep', angle: 76, flipped: false, text: 'Only the tip touches. Thin line, for contours and hatching.' },
  { name: 'Flipped', angle: 62, flipped: true, text: 'Turn the pen over so the bend points down. The finest line, for eyelids and window bars.' },
]

export function PenBasics() {
  const { pen } = useSettings()
  const [angle, setAngle] = useState(58)
  const [flipped, setFlipped] = useState(false)
  const width = lineWidth(angle, flipped, pen.thin, pen.thick)
  return (
    <div className="page">
      <div className="inner">
        <div className="row">
          <a className="btn" href={href('pen')}>← Pen</a>
        </div>
        <h1>How the bent nib works</h1>
        <p>A fude nib is bent up near its tip. How much of the bend touches the paper sets the width of the line, so you change width by tilting the pen, not by pressing.</p>
        <section className="nibs">
          {GRIPS.map((g) => (
            <figure key={g.name} className="nib">
              <Nib angle={g.angle} flipped={g.flipped} width={lineWidth(g.angle, g.flipped, pen.thin, pen.thick)} />
              <figcaption>
                <b>{g.name}: {g.angle}° to the paper</b>
                <span className="num"> · {lineWidth(g.angle, g.flipped, pen.thin, pen.thick).toFixed(1)} mm</span>
                <p>{g.text}</p>
              </figcaption>
            </figure>
          ))}
        </section>
        <section className="home-cols">
          <div className="stack">
            <h2>Try the angle</h2>
            <Nib angle={angle} flipped={flipped} width={width} big />
            <Slider label="Pen to paper" min={35} max={80} value={angle} show={(v) => `${v}°`} onChange={setAngle} />
            <Toggle label="Pen flipped over" checked={flipped} onChange={setFlipped} />
            <p aria-live="polite">Your nib draws about <b className="num">{width.toFixed(1)} mm</b> here.</p>
          </div>
          <div className="stack">
            <h2>My nib</h2>
            <p>Draw one line with the pen low and one with it flipped, then measure both. The preview uses these widths.</p>
            <PenSettings />
          </div>
        </section>
        <section>
          <h2>The five treatments</h2>
          <ul className="treatments">
            {TREATMENTS.map((t) => (
              <li key={t.key}>
                <PatternChip treatment={t.key} />
                <span><b>{t.name}.</b> {t.how}</span>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2>One stroke, three widths</h2>
          <Changing thin={pen.thin} thick={pen.thick} />
          <p>Start steep, lower the pen as you pull, then lift. Practice this along the edge of a sleeve or a roof: broad on the shadow side, thin where the light hits.</p>
        </section>
        <div><Button kind="primary" onClick={() => navigate('pen')}>Plan a photo</Button></div>
      </div>
    </div>
  )
}

const rad = Math.PI / 180

/** Seen from the side: the pen comes down from the right, its bent tip on the paper, with the line it leaves below. */
function Nib({ angle, flipped, width, big }: { angle: number; flipped: boolean; width: number; big?: boolean }) {
  const [W, H] = [300, 210]
  const ground = 140
  // Angle of the bent part above the paper. Normally it lies back toward flat; flipped it digs in.
  const tip = flipped ? Math.min(100, angle + BEND * 0.7) : Math.max(0, angle - BEND)
  const lift = !flipped && angle < BEND ? (BEND - angle) * 0.25 : 0
  const at: [number, number] = [92, ground]
  const bend: [number, number] = [at[0] + Math.cos(tip * rad) * 30, at[1] - Math.sin(tip * rad) * 30 - lift * 0.2]
  const dir: [number, number] = [Math.cos(angle * rad), -Math.sin(angle * rad)]
  const side: [number, number] = [-dir[1], dir[0]]
  const p = (d: number, s: number): string => `${(bend[0] + dir[0] * d + side[0] * s).toFixed(1)},${(bend[1] + dir[1] * d + side[1] * s).toFixed(1)}`
  const contact = Math.max(2, Math.cos(tip * rad) ** 6 * 30)
  const mark = Math.max(1.4, width * 5)
  const arc = 46
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={big ? 'nib-art big' : 'nib-art'} role="img" aria-label={`Pen at ${angle} degrees${flipped ? ', flipped over' : ''}, drawing a ${width.toFixed(1)} millimeter line`}>
      <rect width={W} height={H} fill="#e9e9e9" />
      <rect y={ground} width={W} height={H - ground} fill="#ffffff" />
      <path d={`M0 ${ground}H${W}`} stroke="#141414" strokeWidth="1.5" />
      <polygon points={[p(26, -9), p(150, -13), p(150, 13), p(26, 9)].join(' ')} fill="#4a4a4a" stroke="#141414" strokeWidth="2" strokeLinejoin="round" />
      <polygon points={[p(0, -3.5), p(28, -8), p(28, 8), p(0, 3.5)].join(' ')} fill="#cfcfcf" stroke="#141414" strokeWidth="2" strokeLinejoin="round" />
      <path d={`M${bend[0].toFixed(1)} ${bend[1].toFixed(1)}L${at[0]} ${at[1] - 1}`} stroke="#141414" strokeWidth="9" strokeLinecap="round" />
      <path d={`M${bend[0].toFixed(1)} ${bend[1].toFixed(1)}L${at[0]} ${at[1] - 1}`} stroke="#cfcfcf" strokeWidth="5" strokeLinecap="round" />
      <path d={`M${at[0] - 2} ${ground + 4}h${contact.toFixed(1)}`} stroke="#141414" strokeWidth="5" />
      <text x={at[0] - 2} y={ground + 24} fontSize="13" fill="#141414">touches here</text>
      <path d={`M${at[0] + 30 + arc} ${ground}A${arc} ${arc} 0 0 0 ${(at[0] + 30 + Math.cos(angle * rad) * arc).toFixed(1)} ${(ground - Math.sin(angle * rad) * arc).toFixed(1)}`} fill="none" stroke="#141414" strokeWidth="1.5" strokeDasharray="4 3" />
      <text x={at[0] + 36 + arc} y={ground - 10} fontSize="15" fontWeight="700" fill="#141414">{angle}°</text>
      <path d={`M24 ${H - 22}C90 ${H - 32} 190 ${H - 10} 276 ${H - 22}`} fill="none" stroke="#141414" strokeWidth={mark} strokeLinecap="round" />
    </svg>
  )
}

function Changing({ thin, thick }: { thin: number; thick: number }) {
  const n = 80
  const line = {
    points: Array.from({ length: n }, (_, i): [number, number] => [20 + (i / (n - 1)) * 560, 45 + Math.sin((i / (n - 1)) * Math.PI * 2) * 22]),
    widths: Array.from({ length: n }, (_, i) => (thin + (thick - thin) * Math.sin((Math.PI * i) / (n - 1)) ** 2) * 6),
  }
  return (
    <canvas
      width={1200}
      height={180}
      className="stroke-demo"
      role="img"
      aria-label="A stroke that starts thin, swells in the middle and ends thin"
      ref={(c) => {
        const ctx = c?.getContext('2d')
        if (!c || !ctx) return
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, 1200, 180)
        ctx.fillStyle = '#141414'
        ribbon(ctx, line, 2)
      }}
    />
  )
}
