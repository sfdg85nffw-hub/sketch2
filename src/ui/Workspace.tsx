import { useState, type ReactNode } from 'react'
import { Button } from './controls'

/** The layout of every tool: the picture as large as possible, controls in a panel that can be put away. */
export function Workspace(props: { stage: ReactNode; panel: ReactNode; tools?: ReactNode; label: string }) {
  const [full, setFull] = useState(false)
  return (
    <div className={`work${full ? ' full' : ''}`}>
      <section className="stage" aria-label={`${props.label}: picture`}>
        {props.stage}
        <div className="stage-tools tr">
          {props.tools}
          <Button icon={full ? 'shrink' : 'expand'} label={full ? 'Show the controls' : 'Hide the controls'} aria-pressed={full} onClick={() => setFull(!full)} />
        </div>
      </section>
      <section className="panel" aria-label={`${props.label}: controls`}>
        {props.panel}
      </section>
    </div>
  )
}
