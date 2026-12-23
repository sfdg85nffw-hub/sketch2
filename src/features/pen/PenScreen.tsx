import { useRoute } from '../../app/router'
import { PenBasics } from './PenBasics'
import { PenPhoto } from './PenPhoto'

export default function PenScreen() {
  return useRoute().params.get('view') === 'basics' ? <PenBasics /> : <PenPhoto />
}
