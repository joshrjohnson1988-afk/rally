import { useEffect } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Icon } from './components/Icon.tsx'
import { BottomNav } from './components/system.tsx'
import { BodyScreen } from './screens/BodyScreen.tsx'
import { EatScreen } from './screens/EatScreen.tsx'
import { GoalsScreen } from './screens/GoalsScreen.tsx'
import { ImportScreen } from './screens/ImportScreen.tsx'
import { MoreScreen } from './screens/MoreScreen.tsx'
import { MoveScreen } from './screens/MoveScreen.tsx'
import { OnboardingScreen } from './screens/OnboardingScreen.tsx'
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
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])
  return (
    <div className="app">
      {rally.celebration ? (
        <div className="toast" role="status">
          <Icon name="check" />
          <span>{rally.celebration.title}</span>
        </div>
      ) : null}
      <Routes>
        <Route path="/" element={<TodayScreen />} />
        <Route path="/eat" element={<EatScreen />} />
        <Route path="/move" element={<MoveScreen />} />
        <Route path="/week" element={<WeekScreen />} />
        <Route path="/plan" element={<PlanScreen />} />
        <Route path="/body" element={<BodyScreen />} />
        <Route path="/sleep" element={<SleepScreen />} />
        <Route path="/goals" element={<GoalsScreen />} />
        <Route path="/settings" element={<SettingsScreen />} />
        <Route path="/more" element={<MoreScreen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <BottomNav />
    </div>
  )
}
