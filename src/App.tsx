import { useEffect, useState } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Icon } from './components/Icon.tsx'
import { ProfileMenu, ProfileMenuPage } from './components/ProfileMenu.tsx'
import { BottomNav } from './components/system.tsx'
import { BodyScreen } from './screens/BodyScreen.tsx'
import { EatScreen } from './screens/EatScreen.tsx'
import { GoalsScreen } from './screens/GoalsScreen.tsx'
import { ImportScreen } from './screens/ImportScreen.tsx'
import { CaptureScreen } from './screens/CaptureScreen.tsx'
import { ProgressScreen } from './screens/ProgressScreen.tsx'
import { MemoryScreen } from './screens/MemoryScreen.tsx'
import { MoveScreen } from './screens/MoveScreen.tsx'
import { OnboardingScreen, RestoreDone } from './screens/OnboardingScreen.tsx'
import { PlanScreen } from './screens/PlanScreen.tsx'
import { SettingsScreen } from './screens/SettingsScreen.tsx'
import { SleepScreen } from './screens/SleepScreen.tsx'
import { TodayScreen } from './screens/TodayScreen.tsx'
import { WeekScreen } from './screens/WeekScreen.tsx'
import { useRally } from './state/store.tsx'

export default function App() {
  const rally = useRally()
  if (!rally.ready) {
    return (
      <main className="page splash">
        <p className="brand">Rally</p>
      </main>
    )
  }
  if (rally.storageError && rally.db.profiles.length === 0 && !rally.bundle) {
    return (
      <main className="page onboard">
        <p className="brand">Rally</p>
        <h1>Storage is blocked</h1>
        <p>{rally.storageError}</p>
      </main>
    )
  }
  if (rally.restoreHold && rally.restoreSummary) return <RestoreDone />
  if (rally.pending) return <ImportScreen />
  if (!rally.bundle) return <OnboardingScreen />
  return (
    <HashRouter>
      <Shell />
    </HashRouter>
  )
}

function Shell() {
  const rally = useRally()
  const location = useLocation()
  const [menu, setMenu] = useState(false)
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])
  return (
    <div className="app">
      <button type="button" className="icon-btn avatar-btn" data-testid="open-menu" aria-label="Profile and settings" onClick={() => setMenu(true)}>
        <Icon name="user" />
      </button>
      <ProfileMenu open={menu} onClose={() => setMenu(false)} />
      {rally.celebration ? (
        <div className="toast" role="status">
          <Icon name="check" />
          <span>{rally.celebration.title}</span>
        </div>
      ) : null}
      <Routes>
        <Route path="/" element={<TodayScreen />} />
        <Route path="/eat" element={<EatScreen />} />
        <Route path="/nutrition" element={<Navigate to="/eat" replace />} />
        <Route path="/capture" element={<CaptureScreen />} />
        <Route path="/move" element={<MoveScreen />} />
        <Route path="/training" element={<Navigate to="/move" replace />} />
        <Route path="/progress" element={<ProgressScreen />} />
        <Route path="/week" element={<WeekScreen />} />
        <Route path="/plan" element={<PlanScreen />} />
        <Route path="/memory" element={<MemoryScreen />} />
        <Route path="/body" element={<BodyScreen />} />
        <Route path="/sleep" element={<SleepScreen />} />
        <Route path="/goals" element={<GoalsScreen />} />
        <Route path="/settings" element={<SettingsScreen />} />
        <Route path="/more" element={<ProfileMenuPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <BottomNav />
    </div>
  )
}
