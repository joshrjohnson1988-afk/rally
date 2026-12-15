import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { daysBetween, formatShortDate, todayIso } from '../domain/dates.ts'
import type { GoalStatus } from '../domain/goals.ts'
import { EmptyState, ProgressRing } from './system.tsx'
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
  return createPortal(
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
    </div>,
    document.body,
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
  return <ProgressRing label={label} display={display} sub={sub} value={value} max={max} tone={tone} />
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
  return <EmptyState title={title} body={body} />
}
