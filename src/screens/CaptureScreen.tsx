import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon.tsx'
import type { IconName } from '../components/Icon.tsx'

const AI_OPTIONS: { icon: IconName; label: string; detail: string }[] = [
  { icon: 'camera', label: 'Camera', detail: 'Photo of a meal' },
  { icon: 'library', label: 'Photo library', detail: 'A picture already on this phone' },
  { icon: 'upload', label: 'Screenshot', detail: 'A saved screen capture' },
  { icon: 'label', label: 'Nutrition label', detail: 'Package label' },
  { icon: 'barcode', label: 'Barcode', detail: 'Packaged food' },
  { icon: 'voice', label: 'Voice', detail: 'Say what you ate or did' },
  { icon: 'text', label: 'Text', detail: 'Describe it in a sentence' },
]

const MANUAL: { to: string; icon: IconName; label: string; detail: string }[] = [
  { to: '/eat', icon: 'eat', label: 'Log food or a drink', detail: 'Search, favorites, and manual entry' },
  { to: '/move', icon: 'move', label: 'Log a workout', detail: 'Walk, gym, and the other types' },
  { to: '/body', icon: 'scale', label: 'Log weight', detail: 'Body check-in' },
  { to: '/plan', icon: 'week', label: 'Meal plan', detail: 'Imported meals and suggestions' },
  { to: '/settings', icon: 'download', label: 'Paste a setup code', detail: 'Import goals without a link' },
]

export function CaptureScreen() {
  return (
    <main className="page capture-page">
      <header className="topbar">
        <div>
          <h1>Capture</h1>
          <p className="kicker">AI logging is not available yet</p>
        </div>
      </header>
      <section className="hero-card">
        <h2>Needs the backend</h2>
        <p className="muted">These inputs will classify a photo, label, barcode, or note once a server exists. Nothing here sends data or invents a result.</p>
        <div>
          {AI_OPTIONS.map((option) => (
            <div key={option.label} className="capture-option is-off" aria-disabled="true">
              <span className="action-copy">
                <Icon name={option.icon} />
                <span><strong>{option.label}</strong><small className="muted">{option.detail}</small></span>
              </span>
              <em className="pill">Unavailable</em>
            </div>
          ))}
        </div>
      </section>
      <section className="hero-card">
        <h2>Log it yourself</h2>
        <nav>
          {MANUAL.map((item) => (
            <Link key={item.to} to={item.to} className="action-row">
              <span className="action-copy">
                <Icon name={item.icon} />
                <span><strong>{item.label}</strong><small className="muted">{item.detail}</small></span>
              </span>
              <Icon name="chevron" size={18} />
            </Link>
          ))}
        </nav>
      </section>
    </main>
  )
}
