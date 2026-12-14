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
  tone?: 'lime' | 'water' | 'activity' | 'protein' | 'fat'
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
  hero = false,
}: {
  label: string
  display: string
  sub: string
  value: number
  max: number
  tone?: 'lime' | 'protein' | 'water' | 'activity' | 'cal' | 'pro'
  hero?: boolean
}) {
  const mapped = tone === 'cal' ? 'lime' : tone === 'pro' ? 'protein' : tone
  const pct = max <= 0 ? 0 : Math.max(0, Math.min(1, value / max))
  const radius = hero ? 58 : 36
  const box = hero ? 150 : 96
  const circ = 2 * Math.PI * radius
  const stroke = hero ? 'url(#ring-lime)' : mapped === 'activity' ? 'var(--activity)' : undefined
  return (
    <div className={cx('ring', hero && 'ring-hero', `ring-${mapped === 'lime' ? 'cal' : mapped === 'protein' ? 'pro' : 'water'}`)}>
      <svg viewBox={`0 0 ${box} ${box}`} role="img" aria-label={`${label} ${display} of ${sub}`}>
        {hero ? (
          <defs>
            <linearGradient id="ring-lime" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#eaff8a" />
              <stop offset="100%" stopColor="#8fd10a" />
            </linearGradient>
          </defs>
        ) : null}
        <circle className="ring-track" cx={box / 2} cy={box / 2} r={radius} strokeWidth={hero ? 12 : 8} />
        <circle
          className="ring-value"
          cx={box / 2}
          cy={box / 2}
          r={radius}
          strokeWidth={hero ? 12 : 8}
          stroke={stroke}
          strokeDasharray={`${circ * pct} ${circ}`}
        />
      </svg>
      <div className="ring-copy">
        {hero ? <span className="ring-flame"><Icon name="flame" size={16} /></span> : null}
        <strong>{display}</strong>
        <span>{sub}</span>
      </div>
      {hero ? null : <em>{label}</em>}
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
