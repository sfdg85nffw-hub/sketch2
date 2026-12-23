import { navigate, useRoute } from '../../app/router'
import { Segmented } from '../../ui/controls'
import { LoomisLesson } from './LoomisLesson'
import { LoomisPhoto } from './LoomisPhoto'

export default function LoomisScreen() {
  const { path, params } = useRoute()
  const onPhoto = params.has('photo') || path === 'loomis/photo'
  const tabs = (
    <>
      <h1>Loomis head</h1>
      <Segmented legend="Mode" hideLegend value={onPhoto ? 'photo' : 'lesson'} options={[{ value: 'lesson', label: 'Lesson' }, { value: 'photo', label: 'On a photo' }]} onChange={(v) => navigate(v === 'photo' ? 'loomis/photo' : 'loomis')} />
    </>
  )
  return onPhoto ? <LoomisPhoto tabs={tabs} /> : <LoomisLesson tabs={tabs} />
}
