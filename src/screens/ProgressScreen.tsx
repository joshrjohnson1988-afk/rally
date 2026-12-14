import { Link } from 'react-router-dom'
import { buildToday } from '../domain/today.ts'
import { formatWeight } from '../domain/units.ts'
import { useRally } from '../state/store.tsx'
import { Sparkline } from '../components/Sparkline.tsx'

export function ProgressScreen() {
  const rally = useRally()
  const data = rally.bundle
  if (!data) return null
  const today = buildToday(data, rally.viewDate)
  const units = data.profile.units
  return (
    <main className="page">
      <header className="topbar"><h1>Progress</h1></header>
      <section className="hero-card">
        <h2>Weight</h2>
        {today.weight.points.length < 2 ? (
          <p className="muted">Log at least two weigh-ins to see a trend. One reading is not a trend.</p>
        ) : (
          <>
            <p><strong>{today.weight.currentKg != null ? formatWeight(today.weight.currentKg, units) : '—'}</strong></p>
            <Sparkline points={today.weight.points} units={units} />
          </>
        )}
      </section>
      <nav className="menu-list">
        <Link to="/body" className="row link-row"><div><strong>Body</strong><p>Check-in, measurements, and photos</p></div></Link>
        <Link to="/week" className="row link-row"><div><strong>Week</strong><p>This week’s stats and check-in</p></div></Link>
      </nav>
    </main>
  )
}
