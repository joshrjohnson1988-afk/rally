import type { Units } from '../domain/types.ts'
import { formatShortDate } from '../domain/dates.ts'
import { formatWeightValue } from '../domain/units.ts'

export function WeightChart({
  points,
  lines,
  units,
}: {
  points: { date: string; kg: number }[]
  lines: { label: string; kg: number }[]
  units: Units
}) {
  if (!points.length) {
    return <p className="muted">Log a weight and the trend will draw itself here.</p>
  }
  const values = [...points.map((point) => point.kg), ...lines.map((line) => line.kg)]
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const width = 320
  const height = 168
  const pad = 16
  const coords = points.map((point, index) => {
    const x = pad + (points.length === 1 ? (width - pad * 2) / 2 : (index / (points.length - 1)) * (width - pad * 2))
    const y = pad + (1 - (point.kg - min) / span) * (height - pad * 2)
    return { ...point, x, y }
  })
  const path = coords.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')
  const summary = coords.map((point) => `${point.date} ${formatWeightValue(point.kg, units)}`).join(', ')
  return (
    <div>
    <svg className="chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Weight trend. ${summary}`}>
      {lines.map((line) => {
        const y = pad + (1 - (line.kg - min) / span) * (height - pad * 2)
        return (
          <g key={line.label}>
            <line x1={pad} x2={width - pad} y1={y} y2={y} className="chart-goal" />
            <text x={width - pad} y={y - 4} textAnchor="end" className="chart-label">
              {line.label} {formatWeightValue(line.kg, units)}
            </text>
          </g>
        )
      })}
      {points.length > 1 ? <path d={path} className="chart-line" /> : null}
      {coords.map((point) => (
        <circle key={point.date} cx={point.x} cy={point.y} r="3.5" className="chart-dot">
          <title>{`${formatShortDate(point.date)}: ${formatWeightValue(point.kg, units)}`}</title>
        </circle>
      ))}
      <text x={pad} y={height - 2} className="chart-label">
        {formatShortDate(points[0]?.date ?? '')}
      </text>
      {points.length > 1 ? (
        <text x={width - pad} y={height - 2} textAnchor="end" className="chart-label">
          {formatShortDate(points.at(-1)?.date ?? '')}
        </text>
      ) : null}
    </svg>
    {points.length === 1 ? <p className="muted" data-testid="chart-hint">Log another weigh-in to see a trend.</p> : null}
    <table className="sr-only">
      <caption>Weight entries</caption>
      <thead><tr><th>Date</th><th>Weight</th></tr></thead>
      <tbody>
        {coords.map((point) => (
          <tr key={point.date}><td>{point.date}</td><td>{formatWeightValue(point.kg, units)}</td></tr>
        ))}
      </tbody>
    </table>
    </div>
  )
}
