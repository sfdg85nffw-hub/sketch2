import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Icon, type IconName } from './icons'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { icon?: IconName; label?: string; kind?: 'primary' | 'ghost'; big?: boolean }

/** With `label` and no children it is an icon button whose name is still announced and shown on hover. */
export function Button({ icon, label, kind, big, children, className = '', ...rest }: ButtonProps) {
  const cls = ['btn', kind, big && 'big', !children && 'icon', className].filter(Boolean).join(' ')
  return (
    <button type="button" className={cls} aria-label={label} title={label} {...rest}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  )
}

export function Segmented<T extends string | number>(props: {
  legend: string
  hideLegend?: boolean
  value: T
  options: readonly { value: T; label: ReactNode }[]
  onChange: (value: T) => void
  /** Two per row, for four longish options on a phone. */
  two?: boolean
}) {
  const name = useId()
  return (
    <fieldset className={props.two ? 'seg two' : 'seg'}>
      <legend className={props.hideLegend ? 'sr-only' : undefined}>{props.legend}</legend>
      <div className="options">
        {props.options.map((o) => (
          <label key={String(o.value)}>
            <input type="radio" name={name} checked={o.value === props.value} onChange={() => props.onChange(o.value)} />
            <span className="face">{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Toggle(props: { label: string; hint?: ReactNode; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <label className="toggle">
      <input type="checkbox" role="switch" checked={props.checked} disabled={props.disabled} onChange={(e) => props.onChange(e.target.checked)} />
      <span className="track" aria-hidden="true" />
      <span>
        {props.label}
        {props.hint && <span className="hint">{props.hint}</span>}
      </span>
    </label>
  )
}

export function Slider(props: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  show?: (v: number) => string
  onChange: (v: number) => void
}) {
  const text = props.show ? props.show(props.value) : String(props.value)
  return (
    <label className="slider">
      <span className="top">
        <b>{props.label}</b>
        <span className="num">{text}</span>
      </span>
      <input type="range" min={props.min} max={props.max} step={props.step ?? 1} value={props.value} aria-valuetext={text} onChange={(e) => props.onChange(Number(e.target.value))} />
    </label>
  )
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close()
      }}
    >
      <header>
        <h2>{title}</h2>
        <Button icon="close" label="Close" kind="ghost" onClick={() => ref.current?.close()} />
      </header>
      <div className="body">{children}</div>
    </dialog>
  )
}

export function Stepper(props: { step: number; titles: readonly string[]; onStep: (n: number) => void }) {
  const { step, titles, onStep } = props
  return (
    <div className="stack">
      <div className="stepper">
        <Button icon="left" label="Back one step" onClick={() => onStep(step - 1)} disabled={step <= 0} />
        <div className="where" aria-live="polite">
          <span className="small soft num">
            Step {step + 1} of {titles.length}
          </span>
          <b>{titles[step]}</b>
        </div>
        <Button icon="right" kind="primary" label="Next step" onClick={() => onStep(step + 1)} disabled={step >= titles.length - 1} />
      </div>
      <div className="dots" role="group" aria-label="Go to a step">
        {titles.map((t, i) => (
          <button key={t} type="button" title={t} aria-label={`Step ${i + 1}: ${t}`} aria-current={i === step ? 'step' : undefined} className={i < step ? 'past' : ''} onClick={() => onStep(i)}>
            {i + 1}
          </button>
        ))}
      </div>
    </div>
  )
}
