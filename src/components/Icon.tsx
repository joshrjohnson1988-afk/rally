import {
  ArrowLeftRight,
  BedDouble,
  Beef,
  Wheat,
  CalendarDays,
  Camera,
  Check,
  ChevronRight,
  Download,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  House,
  Image,
  Mic,
  Moon,
  Plus,
  Scale,
  ScanBarcode,
  Star,
  Tag,
  Trash2,
  Type,
  Upload,
  UserRound,
  Utensils,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type IconName =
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
  | 'camera'
  | 'library'
  | 'label'
  | 'barcode'
  | 'voice'
  | 'text'
  | 'user'
  | 'steps'
  | 'beef'
  | 'wheat'

const ICONS: Record<IconName, LucideIcon> = {
  today: House,
  eat: Utensils,
  move: Dumbbell,
  week: CalendarDays,
  more: UserRound,
  plus: Plus,
  check: Check,
  drop: Droplets,
  flame: Flame,
  moon: Moon,
  bed: BedDouble,
  scale: Scale,
  chevron: ChevronRight,
  trash: Trash2,
  star: Star,
  close: X,
  download: Download,
  upload: Upload,
  swap: ArrowLeftRight,
  camera: Camera,
  library: Image,
  label: Tag,
  barcode: ScanBarcode,
  voice: Mic,
  text: Type,
  user: UserRound,
  steps: Footprints,
  beef: Beef,
  wheat: Wheat,
}

export function Icon({ name, size = 22, filled = false }: { name: IconName; size?: number; filled?: boolean }) {
  const Glyph = ICONS[name]
  return <Glyph className="icon" size={size} strokeWidth={1.8} aria-hidden fill={filled ? 'currentColor' : 'none'} />
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <span className="wordmark-mark" aria-hidden>
        <Dumbbell size={16} strokeWidth={2.2} />
      </span>
      <span className="brand">Rally</span>
    </span>
  )
}
