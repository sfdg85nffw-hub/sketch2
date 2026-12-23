import { useMemo } from 'react'
import { patternTile } from '../../lib/pen/paint'
import { treatmentOf, type Treatment } from '../../lib/pen/zones'

/** The pattern that stands for a treatment, as it looks in the plan. */
export function PatternChip({ treatment }: { treatment: Treatment }) {
  const url = useMemo(() => patternTile(treatment, 16)?.toDataURL(), [treatment])
  return <span className="pattern" role="img" aria-label={treatmentOf(treatment).name} style={{ backgroundImage: url ? `url(${url})` : undefined }} />
}
