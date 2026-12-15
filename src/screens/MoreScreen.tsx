import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon.tsx'
import { Card, SectionHeader } from '../components/system.tsx'
import { useRally } from '../state/store.tsx'

const LINKS = [
  { to: '/plan', label: 'Meal plan', hint: 'The imported family week, plus an optional suggestion', icon: 'eat' },
  { to: '/memory', label: 'Memory', hint: 'Usual portions and saved foods for this profile', icon: 'star' },
  { to: '/body', label: 'Body', hint: 'Check-in, photos, and targets', icon: 'scale' },
  { to: '/sleep', label: 'Sleep', hint: 'Bedtime against your target', icon: 'bed' },
  { to: '/goals', label: 'Goals', hint: 'The challenge and overall progress', icon: 'check' },
  { to: '/settings', label: 'Settings', hint: 'Targets, backup, profiles', icon: 'more' },
] as const

export function MoreScreen() {
  const rally = useRally()
  const data = rally.bundle
  if (!data) return null
  return (
    <main className="page">
      <SectionHeader title={data.profile.name} kicker={data.program?.name ?? 'No challenge yet'} />
      <nav className="stack">
        {LINKS.map((link) => (
          <Card key={link.to} className="compact">
            <Link to={link.to} className="row link-row">
              <Icon name={link.icon} />
              <div><strong>{link.label}</strong><p>{link.hint}</p></div>
            </Link>
          </Card>
        ))}
      </nav>
    </main>
  )
}
