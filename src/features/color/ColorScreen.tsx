import { useRoute } from '../../app/router'
import { ColorPhoto } from './ColorPhoto'
import { Calibrate } from './Calibrate'
import { MyBox } from './MyBox'

export default function ColorScreen() {
  const view = useRoute().params.get('view')
  if (view === 'box') return <MyBox />
  if (view === 'calibrate') return <Calibrate />
  return <ColorPhoto />
}
