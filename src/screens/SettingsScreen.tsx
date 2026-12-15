import { useState } from 'react'
import { ACTIVITY_LEVELS, suggestCalories } from '../domain/nutrition.ts'
import { weekdayLong } from '../domain/dates.ts'
import { formatWeight, mlToOz, ozToMl } from '../domain/units.ts'
import { averageCaptureCost, captureUrl, exchangePassphrase, formatSpendUsd, readUsage, revokeSessions } from '../capture/client.ts'
import { formatLocalDateTime } from '../domain/dates.ts'
import { Icon } from '../components/Icon.tsx'
import type { IconName } from '../components/Icon.tsx'
import type { UsageReport } from '../capture/client.ts'
import { backupSummary } from '../data/backup.ts'
import { Button, Field } from '../components/ui.tsx'
import { useRally } from '../state/store.tsx'
import { BUILD_SHA, checkForUpdate } from '../pwa/update.ts'

export function SettingsScreen() {
  const rally = useRally()
  const data = rally.bundle
  const [setupText, setSetupText] = useState('')
  const [recalc, setRecalc] = useState('')
  const [workerUrl, setWorkerUrl] = useState(captureUrl())
  const [passphrase, setPassphrase] = useState('')
  const [captureNote, setCaptureNote] = useState('')
  const [spent, setSpent] = useState('')
  const [usageError, setUsageError] = useState('')
  const [usage, setUsage] = useState<UsageReport | null>(null)
  const [updateNote, setUpdateNote] = useState('')
  if (!data) return null
  const units = data.profile.units
  const latest = data.weights.slice().sort((a, b) => b.date.localeCompare(a.date))[0]

  function recalculate() {
    const loss = data?.goals.find((goal) => goal.kind === 'weight' && goal.direction !== 'increase' && goal.target != null && goal.startValue != null)
    const suggestion = suggestCalories({
      sex: data!.profile.sex,
      age: data!.profile.age,
      weightKg: latest?.weightKg ?? 70,
      heightCm: data!.profile.heightCm,
      activity: data!.profile.activityLevel,
      weightGoal: loss?.target != null && loss.startValue != null && data?.program
        ? { direction: loss.direction, startKg: loss.startValue, targetKg: loss.target, weeks: loss.horizonWeeks ?? data.program.lengthWeeks }
        : undefined,
    })
    setRecalc(`${suggestion.suggested.toLocaleString()} — ${suggestion.rationale}`)
  }

  return (
    <main className="page" key={data.profile.id}>
      <header className="topbar"><h1>Settings</h1></header>
      <section className="card">
        <h2>Profile</h2>
        <Field label="Name"><input defaultValue={data.profile.name} onBlur={(event) => void rally.saveProfile({ name: event.target.value })} /></Field>
        <Field label="Age"><input inputMode="numeric" defaultValue={data.profile.age} onBlur={(event) => void rally.saveProfile({ age: Number(event.target.value) || data.profile.age })} /></Field>
        <Field label="Activity">
          <select defaultValue={data.profile.activityLevel} onChange={(event) => void rally.saveProfile({ activityLevel: event.target.value as typeof data.profile.activityLevel })}>
            {ACTIVITY_LEVELS.map((level) => <option key={level.id} value={level.id}>{level.label}</option>)}
          </select>
        </Field>
        <Field label="Diet tags" hint="Comma separated. gluten-free is supported in meal plans.">
          <input defaultValue={data.profile.dietaryNeeds.join(', ')} onBlur={(event) => void rally.saveProfile({ dietaryNeeds: event.target.value.split(',').map((item) => item.trim()).filter(Boolean) })} />
        </Field>
        <Field label="Allergies"><input defaultValue={data.profile.allergies} onBlur={(event) => void rally.saveProfile({ allergies: event.target.value })} /></Field>
        <Field label="Food preferences"><textarea defaultValue={data.profile.foodPreferences} onBlur={(event) => void rally.saveProfile({ foodPreferences: event.target.value })} /></Field>
      </section>
      <section className="card">
        <h2>Daily targets</h2>
        <Field label="Calories"><input inputMode="numeric" defaultValue={data.settings.calorieTarget} onBlur={(event) => void rally.saveSettings({ calorieTarget: Number(event.target.value) || data.settings.calorieTarget })} /></Field>
        <button type="button" className="text-btn" onClick={recalculate}>Recalculate from your stats</button>
        {recalc ? (
          <p className="muted">{recalc} <button type="button" className="text-btn" onClick={() => void rally.saveSettings({ calorieTarget: Number(recalc.replace(/,/g, '').split(' ')[0]) })}>Use it</button></p>
        ) : null}
        <div className="split">
          <Field label="Protein (g)"><input inputMode="numeric" defaultValue={data.settings.proteinTargetG} onBlur={(event) => void rally.saveSettings({ proteinTargetG: Number(event.target.value) })} /></Field>
          <Field label={units === 'us' ? 'Water (oz)' : 'Water (ml)'}>
            <input
              inputMode="numeric"
              defaultValue={units === 'us' ? Math.round(mlToOz(data.settings.waterTargetMl)) : Math.round(data.settings.waterTargetMl)}
              onBlur={(event) => void rally.saveSettings({ waterTargetMl: units === 'us' ? ozToMl(Number(event.target.value)) : Number(event.target.value) })}
            />
          </Field>
        </div>
        <div className="split">
          <Field label="Steps"><input inputMode="numeric" defaultValue={data.settings.stepsTarget} onBlur={(event) => void rally.saveSettings({ stepsTarget: Number(event.target.value) })} /></Field>
          <Field label="Bedtime"><input type="time" defaultValue={data.settings.bedtimeTarget} onBlur={(event) => void rally.saveSettings({ bedtimeTarget: event.target.value })} /></Field>
        </div>
        <Field label="Bedtime nights / week"><input inputMode="numeric" defaultValue={data.settings.bedtimeNightsTarget} onBlur={(event) => void rally.saveSettings({ bedtimeNightsTarget: Number(event.target.value) })} /></Field>
        <Field label="Night snack cutoff (hour, 0–23)" hint="Logs at or after this hour, on the same day, count as night snacks.">
          <input inputMode="numeric" defaultValue={data.settings.nightSnackHour} onBlur={(event) => void rally.saveSettings({ nightSnackHour: Number(event.target.value) })} />
        </Field>
        <label className="check">
          <input type="checkbox" defaultChecked={data.settings.strictSoda} onChange={(event) => void rally.saveSettings({ strictSoda: event.target.checked })} />
          Zero-sugar breaks the soda-free streak
        </label>
      </section>
      <section className="card">
        <h2>Week</h2>
        <Field label="Week starts">
          <select defaultValue={data.settings.weekStartsOn} onChange={(event) => void rally.saveSettings({ weekStartsOn: Number(event.target.value) })}>
            {[0, 1, 2, 3, 4, 5, 6].map((day) => <option key={day} value={day}>{weekdayLong(day)}</option>)}
          </select>
        </Field>
        <Field label="Check-in day">
          <select defaultValue={data.settings.checkInWeekday} onChange={(event) => void rally.saveSettings({ checkInWeekday: Number(event.target.value) })}>
            {[0, 1, 2, 3, 4, 5, 6].map((day) => <option key={day} value={day}>{weekdayLong(day)}</option>)}
          </select>
        </Field>
        <Field label="Appearance">
          <select defaultValue={data.settings.theme} onChange={(event) => void rally.saveSettings({ theme: event.target.value as typeof data.settings.theme })}>
            <option value="system">Match the phone</option>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </select>
        </Field>
        <Field label="Units">
          <select
            defaultValue={units}
            onChange={(event) => void rally.saveProfile({ units: event.target.value as typeof units })}
          >
            <option value="us">Pounds, ounces, inches</option>
            <option value="metric">Kilograms, milliliters, centimeters</option>
          </select>
        </Field>
      </section>
      <section className="card">
        <h2>Profiles</h2>
        {rally.profiles.map((profile) => (
          <button key={profile.id} type="button" className={profile.id === data.profile.id ? 'row as-button on' : 'row as-button'} onClick={() => void rally.switchProfile(profile.id)}>
            <strong>{profile.name}</strong>
          </button>
        ))}
        <Button tone="ghost" onClick={rally.startAnotherProfile}>Add a profile</Button>
      </section>
      <section className="card">
        <h2>Backup</h2>
        <p className="muted">Everything stays on this device. Export a JSON file before you clear the browser.</p>
        <div className="pair">
          <Button tone="soft" onClick={() => void rally.downloadBackup()}>Export</Button>
          <label className="btn btn-ghost">
            Import backup
            <input className="file" type="file" accept="application/json" onChange={(event) => {
              const file = event.target.files?.[0]
              if (!file) return
              void file.text().then((text) => rally.stageBackupText(text))
            }} />
          </label>
        </div>
        {rally.backupError ? <p className="error">{rally.backupError}</p> : null}
        {rally.backup ? (
          <ul data-testid="backup-summary">
            {Object.entries(rally.backup.summary ?? backupSummary(rally.backup)).map(([name, count]) => <li key={name}>{name}: {count} in this file</li>)}
          </ul>
        ) : null}
        {rally.restoreSummary ? (
          <ul data-testid="backup-verified">
            {Object.entries(rally.restoreSummary.before).map(([name, count]) => <li key={name}>{name}: {count} in the file, {rally.restoreSummary?.after[name] ?? 0} on this phone</li>)}
          </ul>
        ) : null}
        {rally.backup ? (
          <div className="pair">
            <Button onClick={() => void rally.applyBackup('merge')}>Merge</Button>
            <Button tone="danger" onClick={() => void rally.applyBackup('replace')}>Replace all</Button>
          </div>
        ) : null}
      </section>
      <section className="card">
        <h2>Paste setup code</h2>
        <p className="muted">Paste the code after #import=, the whole link, or setup JSON. You'll confirm before anything changes. Logs stay, and a meal plan replaces only that week.</p>
        <textarea data-testid="settings-setup-code" value={setupText} onChange={(event) => setSetupText(event.target.value)} placeholder="z.… or https://…/#import=…" />
        {rally.setupError ? <p className="error">{rally.setupError}</p> : null}
        <Button tone="soft" testId="settings-import-setup" onClick={() => rally.stageSetupText(setupText)}>Import</Button>
      </section>
      <section className="card">
        <h2>AI Capture</h2>
        <p className="muted">Your passphrase stays on the worker. This browser keeps an HttpOnly session cookie, not the passphrase.</p>
        <Field label="Worker URL">
          <input value={workerUrl} placeholder="https://rally-capture.example.workers.dev" onChange={(event) => setWorkerUrl(event.target.value)} onBlur={() => localStorage.setItem('rally-capture-url', workerUrl.trim())} />
        </Field>
        <Field label="Household passphrase">
          <input type="password" value={passphrase} onChange={(event) => setPassphrase(event.target.value)} autoComplete="current-password" />
        </Field>
        <div className="pair">
          <Button tone="soft" onClick={() => void exchangePassphrase(passphrase).then(() => { setPassphrase(''); setCaptureNote('Connected.') }).catch((error: Error) => setCaptureNote(error.message))}>Connect</Button>
          <Button tone="ghost" testId="read-usage" onClick={() => void readUsage().then((report) => { setUsage(report); setUsageError(''); setSpent(report ? '' : 'No usage yet.') }).catch((error: Error) => { setUsage(null); setSpent(''); setUsageError(error.message || 'Could not read usage.') })}>Usage</Button>
        </div>
        <div className="signout-row">
          <Button tone="danger" onClick={() => void revokeSessions().then(() => setCaptureNote('Signed out on every device. Connect again on this phone.'))}>Sign out all devices</Button>
        </div>
        {captureNote ? <p className={captureNote.includes("isn't set up") ? 'error' : 'muted'} data-testid="capture-note">{captureNote}</p> : null}
        {usageError ? <p className="error" data-testid="usage-error">{usageError}</p> : null}
        {spent ? <p className="muted" data-testid="usage-status">{spent}</p> : null}
        {usage ? <UsageDash usage={usage} /> : null}
      </section>
      <p className="fine" data-testid="app-version">Version {BUILD_SHA}</p>
      <Button tone="ghost" testId="check-update" onClick={() => void checkForUpdate().then((result) => setUpdateNote(result === 'current' ? 'You’re up to date.' : result === 'unavailable' ? 'Couldn’t reach the server.' : 'Updating…'))}>Check for update</Button>
      {updateNote ? <p className="muted">{updateNote}</p> : null}
      <p className="fine">Latest weight used for estimates: {latest ? formatWeight(latest.weightKg, units) : 'none yet'}.</p>
    </main>
  )
}

const CATEGORY_ICON: Record<string, IconName> = { photo: 'camera', text: 'text', voice: 'voice', barcode: 'barcode' }

function UsageDash({ usage }: { usage: UsageReport }) {
  const remaining = usage.remainingUsd ?? Math.max(0, usage.capUsd - usage.spentUsd)
  const captures = usage.captures ?? 0
  const average = averageCaptureCost(usage.spentUsd, captures)
  const width = Math.min(100, usage.capUsd > 0 ? (usage.spentUsd / usage.capUsd) * 100 : 0)
  return (
    <div data-testid="ai-usage" className="usage-dash">
      <p className="kicker">Estimate only, not the Google invoice.</p>
      <p>{formatSpendUsd(usage.spentUsd)} of ${usage.capUsd.toFixed(0)}</p>
      <div className="meter" data-testid="spend-bar" aria-hidden="true"><span style={{ width: `${width}%` }} /></div>
      <div className="usage-stats">
        <span>Remaining ${remaining.toFixed(2)}</span>
        <span>{captures} captures this month</span>
        <span>{average == null ? 'No average yet' : `Avg $${average.toFixed(4)}`}</span>
      </div>
      <ul className="usage-recent">
        {(usage.recent ?? []).map((row) => {
          const category = row.category ?? (row.note === 'photo' || row.note === 'text' || row.note === 'voice' || row.note === 'barcode' ? row.note : 'text')
          return (
            <li key={`${row.at}-${category}`}>
              <Icon name={CATEGORY_ICON[category] ?? 'text'} size={16} />
              <span>{category}</span>
              <span className="muted">{formatUsageWhen(row.at)}</span>
              <strong>${row.usd.toFixed(4)}</strong>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function formatUsageWhen(iso: string): string {
  return formatLocalDateTime(iso)
}
