import type { ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { Icon } from './Icon.tsx'

function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx('card', className)}>{children}</section>
}

export function SectionHeader({ title, kicker, action }: { title: string; kicker?: string; action?: ReactNode }) {
  return (
    <header className="section-header row-head">
      <div>
        {kicker ? <p className="kicker">{kicker}</p> : null}
        <h2>{title}</h2>
      </div>
      {action}
    </header>
  )
}

export function StatTile({
  label,
  value,
  hint,
  tone,
}: {
  label: string
  value: string
  hint?: string
  tone?: 'lime' | 'water' | 'activity'
}) {
  return (
    <article className={cx('stat', 'stat-tile', tone && `tone-${tone}`)}>
      <span>{label}</span>
      <strong>{value}</strong>
      {hint ? <em>{hint}</em> : null}
    </article>
  )
}

export function ProgressBar({
  value,
  tone = 'lime',
  label,
}: {
  value: number
  tone?: 'lime' | 'water' | 'activity' | 'protein'
  label?: string
}) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100)
  return (
    <div
      className={cx('progress-bar', `tone-${tone}`)}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <span style={{ width: `${pct}%` }} />
    </div>
  )
}

export function ProgressRing({
  label,
  display,
  sub,
  value,
  max,
  tone = 'lime',
}: {
  label: string
  display: string
  sub: string
  value: number
  max: number
  tone?: 'lime' | 'protein' | 'water' | 'activity' | 'cal' | 'pro'
}) {
  const mapped = tone === 'cal' ? 'lime' : tone === 'pro' ? 'protein' : tone
  const pct = max <= 0 ? 0 : Math.max(0, Math.min(1, value / max))
  const radius = 36
  const circ = 2 * Math.PI * radius
  return (
    <div className={cx('ring', `ring-${mapped === 'lime' ? 'cal' : mapped === 'protein' ? 'pro' : 'water'}`)}>
      <svg viewBox="0 0 96 96" role="img" aria-label={`${label} ${display} of ${sub}`}>
        <circle className="ring-track" cx="48" cy="48" r={radius} />
        <circle
          className="ring-value"
          cx="48"
          cy="48"
          r={radius}
          strokeDasharray={`${circ * pct} ${circ}`}
          style={mapped === 'activity' ? { stroke: 'var(--activity)' } : undefined}
        />
      </svg>
      <div className="ring-copy">
        <strong>{display}</strong>
        <span>{sub}</span>
      </div>
      <em>{label}</em>
    </div>
  )
}

export function Chip({
  selected,
  children,
  onClick,
}: {
  selected?: boolean
  children: ReactNode
  onClick?: () => void
}) {
  return (
    <button type="button" className={selected ? 'chip on' : 'chip'} aria-pressed={selected} onClick={onClick}>
      {children}
    </button>
  )
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={value === option.value ? 'on' : ''}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty empty-state">
      <strong>{title}</strong>
      <p>{body}</p>
    </div>
  )
}

const NAV = [
  { to: '/', testId: 'tab-today', icon: 'today' as const, label: 'Today', match: (path: string) => path === '/' },
  { to: '/eat', testId: 'tab-eat', icon: 'eat' as const, label: 'Nutrition', match: (path: string) => path === '/eat' || path === '/nutrition' },
  { to: '/capture', testId: 'tab-capture', icon: 'camera' as const, label: 'Capture', match: (path: string) => path === '/capture', center: true },
  { to: '/move', testId: 'tab-move', icon: 'move' as const, label: 'Training', match: (path: string) => path === '/move' || path === '/training' },
  { to: '/progress', testId: 'tab-progress', icon: 'week' as const, label: 'Progress', match: (path: string) => path === '/progress' || path === '/body' || path === '/week' },
]

export function BottomNav() {
  const { pathname } = useLocation()
  return (
    <nav className="tabbar" aria-label="Primary">
      {NAV.map((item) => {
        const on = item.match(pathname)
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            data-testid={item.testId}
            className={[on ? 'active' : '', item.center ? 'tab-capture' : ''].filter(Boolean).join(' ')}
            aria-current={on ? 'page' : undefined}
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </NavLink>
        )
      })}
    </nav>
  )
}
