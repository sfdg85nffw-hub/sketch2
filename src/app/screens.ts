import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import type { IconName } from '../ui/icons'

export interface Screen {
  path: string
  /** Short name for the navigation. */
  name: string
  icon: IconName
  /** One line for the "More" sheet. */
  about: string
  /** Shown in the bottom bar on a phone. The rest sit behind "More". */
  primary: boolean
  view: LazyExoticComponent<ComponentType>
}

export const SCREENS: Screen[] = [
  { path: 'practice', name: 'Practice', icon: 'practice', about: 'Timed poses from real photos', primary: true, view: lazy(() => import('../features/practice/PracticeScreen')) },
  { path: 'skull', name: 'Skull', icon: 'skull', about: 'A 3D skull to light and turn', primary: false, view: lazy(() => import('../features/skull/SkullScreen')) },
  { path: 'loomis', name: 'Loomis', icon: 'loomis', about: 'Build a head step by step, or over a photo', primary: true, view: lazy(() => import('../features/loomis/LoomisScreen')) },
  { path: 'gesture', name: 'Gesture', icon: 'gesture', about: 'A figure one flowing line at a time', primary: true, view: lazy(() => import('../features/gesture/GestureScreen')) },
  { path: 'color', name: 'Color', icon: 'color', about: 'Name colors, find them and mix them from your box', primary: true, view: lazy(() => import('../features/color/ColorScreen')) },
  { path: 'forms', name: 'Forms', icon: 'forms', about: 'Contour lines on simple 3D forms', primary: false, view: lazy(() => import('../features/forms/FormsScreen')) },
  { path: 'pen', name: 'Pen', icon: 'pen', about: 'Plan hatching and washes for the fude pen', primary: false, view: lazy(() => import('../features/pen/PenScreen')) },
  { path: 'photos', name: 'Photos', icon: 'photos', about: 'Your uploads and the starter pack', primary: false, view: lazy(() => import('../features/photos/PhotosScreen')) },
  { path: 'settings', name: 'Settings', icon: 'settings', about: 'Color vision, Pexels key, paint box, pen, credits', primary: false, view: lazy(() => import('../features/settings/SettingsScreen')) },
]
