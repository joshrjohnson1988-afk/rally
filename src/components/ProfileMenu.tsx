import { Link } from 'react-router-dom'
import { Icon } from './Icon.tsx'
import type { IconName } from './Icon.tsx'
import { Sheet } from './ui.tsx'

const LINKS: { to: string; label: string; hint: string; icon: IconName }[] = [
  { to: '/settings', label: 'Settings', hint: 'Targets, backup, theme, profiles, setup code', icon: 'more' },
  { to: '/plan', label: 'Meal plan', hint: 'Imported week and suggestions', icon: 'eat' },
  { to: '/memory', label: 'Memory', hint: 'Usual portions and saved foods for this profile', icon: 'star' },
  { to: '/goals', label: 'Goals', hint: 'Challenge and overall progress', icon: 'check' },
  { to: '/sleep', label: 'Sleep', hint: 'Bedtime against the saved target', icon: 'bed' },
  { to: '/body', label: 'Body', hint: 'Check-in, photos, and targets', icon: 'scale' },
  { to: '/week', label: 'Week', hint: 'Weekly stats and check-in', icon: 'week' },
]

export function ProfileMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} title="Profile" onClose={onClose}>
      <nav className="menu-list" aria-label="Profile and settings">
        {LINKS.map((link) => (
          <Link key={link.to} to={link.to} onClick={onClose}>
            <Icon name={link.icon} />
            <span>{link.label}<small className="muted" style={{ display: 'block', fontWeight: 450 }}>{link.hint}</small></span>
          </Link>
        ))}
      </nav>
    </Sheet>
  )
}

export function ProfileMenuPage() {
  return (
    <main className="page">
      <header className="topbar"><h1>More</h1></header>
      <nav className="menu-list" aria-label="More">
        {LINKS.map((link) => (
          <Link key={link.to} to={link.to} className="row link-row">
            <Icon name={link.icon} />
            <div><strong>{link.label}</strong><p>{link.hint}</p></div>
          </Link>
        ))}
      </nav>
    </main>
  )
}
