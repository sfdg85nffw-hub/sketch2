import type { ReactNode } from 'react'

const paths = {
  practice: <><circle cx="12" cy="13" r="8" /><path d="M12 13V8.5M9.5 2.5h5M12 2.5V5" /></>,
  skull: <><path d="M12 3a8 8 0 0 0-8 8c0 3 1.4 4.6 3 5.6V20h10v-3.4c1.6-1 3-2.6 3-5.6a8 8 0 0 0-8-8Z" /><circle cx="8.8" cy="11.5" r="1.9" /><circle cx="15.2" cy="11.5" r="1.9" /><path d="m12 14.2-.9 1.8h1.8zM10.3 20v-1.8M13.7 20v-1.8" /></>,
  loomis: <><circle cx="11.5" cy="9.5" r="6.8" /><ellipse cx="14.8" cy="9.5" rx="2.7" ry="4.6" /><path d="M5 10.2c4 1.8 8 1.7 13-.5M6.3 14l1.9 6.8 5.3-1 3.2-6.6" /></>,
  forms: <><path d="M4 7.5 9 5l5 2.5v6L9 16l-5-2.5zM4 7.5 9 10l5-2.5M9 10v6" /><circle cx="16.5" cy="16" r="4.7" /><path d="M11.9 16.5c2.5 1.7 6.6 1.7 9.2 0" /></>,
  gesture: <><circle cx="14.5" cy="4.5" r="2.2" /><path d="M13.5 7c-3.5 4-1.5 6.5-3 9.5-.8 1.6-2.5 3-4.5 4M12 9c-2.5-.5-5 .2-7 2.3M12.8 8.8c2.4 1.8 4.3 2.2 6.7 1.7M11 15.2c2.6.6 4 2.5 4.3 5.8" /></>,
  color: <><path d="M12 3s6.5 7 6.5 11.3A6.4 6.4 0 0 1 12 21a6.4 6.4 0 0 1-6.5-6.7C5.5 10 12 3 12 3Z" /><path d="M12 8v13M12 12.5h6M12 17h5.6" /></>,
  pen: <><path d="M14 3.5 20.5 10l-7.8 7.8-5.3 2.7-3.9 0 0-3.9 2.7-5.3zM3.5 20.5l6.3-6.3" /><circle cx="10.7" cy="13.3" r="1.3" /></>,
  photos: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="10" r="1.6" /><path d="m4 18 5.5-5 3.5 3 3-2.5 4.5 4" /></>,
  settings: <><path d="M4 7h9M18 7h2M4 17h3M12 17h8" /><circle cx="15.5" cy="7" r="2.5" /><circle cx="9.5" cy="17" r="2.5" /></>,
  more: <><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></>,
  play: <path d="M7 4.5v15l12-7.5z" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="3" />,
  next: <path d="m6 5 9 7-9 7zM18.5 5v14" />,
  prev: <path d="m18 5-9 7 9 7zM5.5 5v14" />,
  left: <path d="m15 5-7 7 7 7" />,
  right: <path d="m9 5 7 7-7 7" />,
  flip: <path d="M12 3v18M9 7 3 17h6zM15 7l6 10h-6z" />,
  gray: <><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17Z" fill="currentColor" /></>,
  grid: <path d="M4 4h16v16H4zM9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16" />,
  close: <path d="m5 5 14 14M19 5 5 19" />,
  expand: <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" />,
  shrink: <path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5" />,
  draw: <path d="M4 20c2.5-6 4-8 6-8s1 5 3 5 3.5-5 7-13" />,
  undo: <path d="M8 5 4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11H8" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13" />,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></>,
  eyeoff: <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM4 4l16 16" />,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  unlock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 7.5-2" /></>,
  dice: <><rect x="4" y="4" width="16" height="16" rx="3" /><circle cx="9" cy="9" r="1.3" fill="currentColor" /><circle cx="15" cy="15" r="1.3" fill="currentColor" /><circle cx="15" cy="9" r="1.3" fill="currentColor" /><circle cx="9" cy="15" r="1.3" fill="currentColor" /></>,
  plus: <path d="M12 4v16M4 12h16" />,
  minus: <path d="M4 12h16" />,
  stop: <rect x="6" y="6" width="12" height="12" />,
  hand: <path d="M8 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5.5a1.5 1.5 0 0 1 3 0V14c0 4-2 7-6 7-3.5 0-4.7-2-7-6 0-1.5 2-2 4-.5" />,
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof paths

export function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  )
}
