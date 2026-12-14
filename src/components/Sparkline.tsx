import { formatShortDate } from '../domain/dates.ts'
import { formatWeight } from '../domain/units.ts'
import type { Units } from '../domain/types.ts'

export function Sparkline({ points, units }: { points: { date: string; kg: number }[]; units: Units }) {
  if (points.length < 2) return null
  const min = Math.min(...points.map((point) => point.kg))
  const max = Math.max(...points.map((point) => point.kg))
  const span = max - min || 1
  const width = 280
  const height = 64
  const coords = points.map((point, index) => {
    const x = (index / (points.length - 1)) * width
    const y = 8 + (1 - (point.kg - min) / span) * (height - 16)
    return { ...point, x, y }
  })
  const line = coords.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')
  const area = `${line} L ${width} ${height} L 0 ${height} Z`
  return (
    <div>
    <svg className="spark" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={points.map((point) => `${point.date} ${formatWeight(point.kg, units)}`).join(', ')}>
      <defs>
        <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--lime)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--lime)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#spark-fill)" stroke="none" />
      <path d={line} fill="none" stroke="var(--lime)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {coords.map((point) => (
        <circle key={point.date} cx={point.x} cy={point.y} r="3.5" fill="var(--lime)">
          <title>{formatShortDate(point.date)} {formatWeight(point.kg, units)}</title>
        </circle>
      ))}
    </svg>
    <table className="sr-only">
      <caption>Weigh-ins</caption>
      <thead><tr><th>Date</th><th>Weight</th></tr></thead>
      <tbody>
        {points.map((point) => (
          <tr key={point.date}><td>{point.date}</td><td>{formatWeight(point.kg, units)}</td></tr>
        ))}
      </tbody>
    </table>
    </div>
  )
}
