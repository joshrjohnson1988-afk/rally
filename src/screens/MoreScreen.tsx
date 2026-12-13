import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon.tsx'
import { useRally } from '../state/store.tsx'

const LINKS = [
  { to: '/plan', label: 'Meal plan', hint: 'The imported family week, plus an optional suggestion', icon: 'eat' },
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
      <header className="topbar">
        <div>
          <p className="brand">Rally</p>
          <h1>{data.profile.name}</h1>
          <p className="kicker">{data.program?.name ?? 'No challenge yet'}</p>
        </div>
      </header>
      <nav className="stack">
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
