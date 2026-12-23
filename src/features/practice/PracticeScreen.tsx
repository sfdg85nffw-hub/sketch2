import { useState } from 'react'
import { navigate, useRoute } from '../../app/router'
import type { SessionRecord } from '../../lib/db'
import { ContactSheet } from './ContactSheet'
import { PracticeHome } from './PracticeHome'
import { PracticeSession } from './PracticeSession'

export default function PracticeScreen() {
  const route = useRoute()
  const [running, setRunning] = useState(false)
  const sub = route.path.split('/')[1]
  if (sub === 'sheet') return <ContactSheet />
  if (running) {
    return (
      <PracticeSession
        onDone={(record: SessionRecord | null) => {
          setRunning(false)
          if (record) navigate('practice/sheet', { session: record.id })
        }}
      />
    )
  }
  return <PracticeHome onStart={() => setRunning(true)} />
}
