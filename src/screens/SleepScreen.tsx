import { useState } from 'react'
import { Icon } from '../components/Icon.tsx'
import { Button, Field } from '../components/ui.tsx'
import { defaultSleepDate, formatTimeLabel, isBedtimeHit, weekDates, weekStart, weekdayShort } from '../domain/dates.ts'
import { activeTargets } from '../domain/goals.ts'
import { useRally } from '../state/store.tsx'

export function SleepScreen() {
  const rally = useRally()
  const data = rally.bundle
  const [date, setDate] = useState(defaultSleepDate())
  const [bedtime, setBedtime] = useState('22:15')
  const [wake, setWake] = useState('06:30')
  if (!data) return null
  const targets = activeTargets(data.settings, data.goals)
  const start = weekStart(date, data.settings.weekStartsOn)
  const nights = data.sleep.slice().sort((a, b) => b.date.localeCompare(a.date))

  return (
    <main className="page">
      <header className="topbar"><h1>Sleep</h1></header>
      <p className="lede">In bed by {formatTimeLabel(targets.bedtime)}, {targets.bedtimeNights} nights a week.</p>
      <div className="dots-row">
        {weekDates(start).map((day) => {
          const entry = data.sleep.find((item) => item.date === day)
          const hit = entry ? isBedtimeHit(entry.bedtime, targets.bedtime) : null
          return (
            <div key={day} className={hit == null ? 'day-dot' : hit ? 'day-dot on' : 'day-dot miss'}>
              <span>{weekdayShort(day).slice(0, 1)}</span>
              <i />
            </div>
          )
        })}
      </div>
      <form className="card" onSubmit={(event) => { event.preventDefault(); void rally.saveSleep({ date, bedtime, wakeTime: wake || undefined }) }}>
        <Field label="Night of"><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></Field>
        <div className="split">
          <Field label="Bedtime"><input type="time" data-testid="bedtime" value={bedtime} onChange={(event) => setBedtime(event.target.value)} /></Field>
          <Field label="Wake"><input type="time" value={wake} onChange={(event) => setWake(event.target.value)} /></Field>
        </div>
        <Button testId="save-sleep" type="submit">Save night</Button>
      </form>
      <section className="stack">
        {nights.map((night) => {
          const hit = isBedtimeHit(night.bedtime, targets.bedtime)
          return (
            <article key={night.id} className="row">
              <div>
                <strong>{night.date}</strong>
                <p>{formatTimeLabel(night.bedtime)}{night.wakeTime ? ` → ${formatTimeLabel(night.wakeTime)}` : ''} · {hit ? 'on time' : 'late'}</p>
              </div>
              <button type="button" className="icon-btn" aria-label="Remove night" onClick={() => void rally.removeSleep(night.id)}><Icon name="trash" /></button>
            </article>
          )
        })}
      </section>
    </main>
  )
}
