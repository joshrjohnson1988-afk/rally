type IconName =
  | 'today'
  | 'eat'
  | 'move'
  | 'week'
  | 'more'
  | 'plus'
  | 'check'
  | 'drop'
  | 'flame'
  | 'moon'
  | 'bed'
  | 'scale'
  | 'chevron'
  | 'trash'
  | 'star'
  | 'close'
  | 'download'
  | 'upload'
  | 'swap'

const PATHS: Record<IconName, string> = {
  today: 'M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5Z',
  eat: 'M6 3v8a3 3 0 0 0 6 0V3M9 11v10M16 3c-2 3-2 6 0 8s2 5 0 8',
  move: 'M13 3a2 2 0 1 1-2 2M5 21l4-7 3 3 2-4 5 8',
  week: 'M5 5h14v14H5zM5 9h14M9 5v4M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5 9.5 17 19 7',
  drop: 'M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11Z',
  flame: 'M12 21c4 0 6-3 6-6.5C18 10 12 3 12 3S6 10 6 14.5C6 18 8 21 12 21Z',
  moon: 'M16 4a8 8 0 1 0 4 13 7 7 0 0 1-4-13Z',
  bed: 'M3 18V8M3 14h18v4M7 14V10h6a4 4 0 0 1 4 4',
  scale: 'M12 4v16M5 8h14l-2 8H7L5 8Z',
  chevron: 'M9 6l6 6-6 6',
  trash: 'M5 7h14M9 7V5h6v2M8 7l1 13h6l1-13',
  star: 'M12 3.5 14.2 9h5.6l-4.5 3.4 1.7 5.6L12 14.8 6.9 18l1.7-5.6L4.2 9h5.6L12 3.5Z',
  close: 'M6 6l12 12M18 6 6 18',
  download: 'M12 4v10m0 0 4-4m-4 4-4-4M5 19h14',
  upload: 'M12 16V6m0 0 4 4m-4-4-4 4M5 19h14',
  swap: 'M7 7h11l-3-3M17 17H6l3 3',
}

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
