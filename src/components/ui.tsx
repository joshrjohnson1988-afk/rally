import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { daysBetween, formatShortDate, todayIso } from '../domain/dates.ts'
import type { GoalStatus } from '../domain/goals.ts'
import { Icon } from './Icon.tsx'

function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

export function Button({
  children,
  onClick,
  type = 'button',
  tone = 'primary',
  disabled,
  testId,
}: {
  children: ReactNode
  onClick?: () => void
  type?: 'button' | 'submit'
  tone?: 'primary' | 'ghost' | 'danger' | 'soft'
  disabled?: boolean
  testId?: string
}) {
  return (
    <button type={type} className={cx('btn', `btn-${tone}`)} onClick={onClick} disabled={disabled} data-testid={testId}>
      {children}
    </button>
  )
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string
  children: ReactNode
  hint?: string
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint ? <small>{hint}</small> : null}
    </label>
  )
}

export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="sheet-root">
      <button type="button" className="backdrop" aria-label="Close" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <header className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </div>
  )
}

export function Ring({
  label,
  display,
  sub,
  value,
  max,
  tone,
}: {
  label: string
  display: string
  sub: string
  value: number
  max: number
  tone: 'cal' | 'pro' | 'water'
}) {
  const pct = max <= 0 ? 0 : Math.max(0, Math.min(1, value / max))
  const radius = 36
  const circ = 2 * Math.PI * radius
  return (
    <div className={cx('ring', `ring-${tone}`)}>
      <svg viewBox="0 0 96 96" role="img" aria-label={`${label} ${display} of ${sub}`}>
        <circle className="ring-track" cx="48" cy="48" r={radius} />
        <circle
          className="ring-value"
          cx="48"
          cy="48"
          r={radius}
          strokeDasharray={`${circ * pct} ${circ}`}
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

export function Meter({ value, status }: { value: number; status?: GoalStatus }) {
  return (
    <div className={cx('meter', status && `is-${status}`)} aria-hidden="true">
      <span style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` }} />
    </div>
  )
}

export function StatusPill({ status }: { status: GoalStatus | 'locked-hit' | 'locked-miss' }) {
  const label =
    status === 'hit' || status === 'locked-hit'
      ? 'Hit'
      : status === 'on_track'
        ? 'On track'
        : status === 'behind'
          ? 'Behind'
          : status === 'miss' || status === 'locked-miss'
            ? 'Miss'
            : 'Open'
  const tone = status === 'locked-hit' ? 'hit' : status === 'locked-miss' ? 'miss' : status
  return <span className={cx('pill', `is-${tone}`)}>{label}</span>
}

export function DateStepper({ date, onShift }: { date: string; onShift: (days: number) => void }) {
  const today = todayIso()
  return (
    <div className="date-step">
      <button type="button" className="icon-btn flip" onClick={() => onShift(-1)} aria-label="Previous day">
        <Icon name="chevron" />
      </button>
      <div>
        <strong>{date === today ? 'Today' : formatShortDate(date)}</strong>
        {date !== today ? <button type="button" className="text-btn" onClick={() => onShift(daysBetween(date, today))}>Back to today</button> : null}
      </div>
      <button type="button" className="icon-btn" onClick={() => onShift(1)} aria-label="Next day" disabled={date >= today}>
        <Icon name="chevron" />
      </button>
    </div>
  )
}

export function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      <p>{body}</p>
    </div>
  )
}
