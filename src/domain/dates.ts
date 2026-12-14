const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m ?? 1) - 1, d ?? 1)
}

export function formatISODate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function todayIso(now = new Date()): string {
  return formatISODate(now)
}

export function addDays(iso: string, days: number): string {
  const date = parseISODate(iso)
  date.setDate(date.getDate() + days)
  return formatISODate(date)
}

export function daysBetween(from: string, to: string): number {
  const ms = parseISODate(to).getTime() - parseISODate(from).getTime()
  return Math.round(ms / 86_400_000)
}

export function weekdayIndex(iso: string): number {
  return parseISODate(iso).getDay()
}

export function weekdayShort(iso: string): string {
  return WEEKDAY_SHORT[weekdayIndex(iso)] ?? ''
}

export function weekdayLong(index: number): string {
  return WEEKDAY_LONG[((index % 7) + 7) % 7] ?? 'Monday'
}

/** Monday-start weeks use weekStartsOn = 1. Sunday-start uses 0. */
export function weekStart(iso: string, weekStartsOn: number): string {
  const delta = (weekdayIndex(iso) - weekStartsOn + 7) % 7
  return addDays(iso, -delta)
}

export function weekEnd(start: string): string {
  return addDays(start, 6)
}

export function weekDates(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export function eachDate(from: string, to: string): string[] {
  if (to < from) return []
  const out: string[] = []
  let cursor = from
  while (cursor <= to) {
    out.push(cursor)
    cursor = addDays(cursor, 1)
  }
  return out
}

export function programWeekIndex(programStart: string, date: string, weekStartsOn: number): number {
  const start = weekStart(programStart, weekStartsOn)
  const current = weekStart(date, weekStartsOn)
  return Math.floor(daysBetween(start, current) / 7) + 1
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  return formatISODate(parseISODate(value)) === value
}

export function isValidTime(value: string): boolean {
  const match = /^(\d{2}):(\d{2})$/.exec(value)
  if (!match) return false
  const h = Number(match[1])
  const m = Number(match[2])
  return h >= 0 && h <= 23 && m >= 0 && m <= 59
}

export function formatPrettyDate(iso: string): string {
  return parseISODate(iso).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  })
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Calendar date as "Dec 14, 2026", independent of the browser locale. */
export function formatFriendlyDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!match) return iso
  const month = MONTHS[Number(match[2]) - 1]
  if (!month) return iso
  return `${month} ${Number(match[3])}, ${match[1]}`
}

/** Local date and time for an ISO timestamp. The UTC clock in the string is not shown. */
export function formatLocalDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return formatFriendlyDate(iso)
  const month = MONTHS[date.getMonth()]
  if (!month) return formatFriendlyDate(iso)
  const hour = date.getHours()
  const suffix = hour >= 12 ? 'PM' : 'AM'
  const shown = hour % 12 || 12
  const minute = String(date.getMinutes()).padStart(2, '0')
  return `${month} ${date.getDate()}, ${date.getFullYear()} ${shown}:${minute} ${suffix}`
}

export function formatShortDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!match) return parseISODate(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const month = MONTHS[Number(match[2]) - 1]
  return month ? `${month} ${Number(match[3])}` : iso
}

export function formatTimeLabel(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(':')
  const h = Number(hRaw)
  const m = Number(mRaw)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm
  const suffix = h >= 12 ? 'PM' : 'AM'
  const hour = h % 12 || 12
  return `${hour}:${String(m).padStart(2, '0')} ${suffix}`
}

export function formatHourLabel(hour: number): string {
  const normalized = ((hour % 24) + 24) % 24
  return formatTimeLabel(`${String(normalized).padStart(2, '0')}:00`)
}

export function greetingForHour(hour: number): string {
  if (hour < 5) return 'Still up'
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  if (hour < 21) return 'Good evening'
  return 'Good night'
}

/** Breakfast before 10:30, lunch until 3:00, dinner from 4:30, and a snack in the gap. */
export function defaultMealForHour(hour: number, minute = 0): 'breakfast' | 'lunch' | 'dinner' | 'snack' {
  const mins = hour * 60 + minute
  if (mins < 10 * 60 + 30) return 'breakfast'
  if (mins < 15 * 60) return 'lunch'
  if (mins >= 16 * 60 + 30) return 'dinner'
  return 'snack'
}

/** Minutes from 4:00 AM, so a 12:30 AM bedtime sorts after 10:30 PM. */
export function bedtimeMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  let mins = (h ?? 0) * 60 + (m ?? 0)
  if (mins < 4 * 60) mins += 24 * 60
  return mins
}

export function isBedtimeHit(actual: string, target: string): boolean {
  return bedtimeMinutes(actual) <= bedtimeMinutes(target)
}

/**
 * The night that currently counts toward the streak.
 * Tonight is included once it is logged. Before 4 AM, "tonight" is still yesterday.
 */
export function bedtimeAnchor(now: Date, hasEntryForToday: boolean): string {
  const today = todayIso(now)
  if (now.getHours() < 4) return addDays(today, -1)
  if (hasEntryForToday) return today
  return addDays(today, -1)
}

export function defaultSleepDate(now = new Date()): string {
  const today = todayIso(now)
  return now.getHours() < 4 ? addDays(today, -1) : today
}
