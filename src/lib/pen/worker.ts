import type { Pixels } from '../color/regions'
import type { HeadFit } from '../loomis/fit'
import type { Subject } from '../settings'
import { Engine, type Request, type Result } from './engine'

export type ToWorker = { type: 'photo'; px: Pixels; fit: HeadFit | null; person: boolean; subject: Subject | null } | { type: 'plan'; id: number; request: Request }
export type FromWorker = { id: number; result: Result }

let engine: Engine | null = null
self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data
  if (m.type === 'photo') engine = new Engine(m.px, m.fit, m.person, m.subject)
  else if (engine) self.postMessage({ id: m.id, result: engine.plan(m.request) } satisfies FromWorker)
}
