import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { lbToKg } from '../domain/units.ts'
import { decodePayload, encodePayload, materializeSetup, parseSetup } from './setup.ts'

const example = JSON.parse(readFileSync(new URL('../../examples/josh-family-challenge.json', import.meta.url), 'utf8')) as unknown

describe('setup import', () => {
  it('accepts the documented example and computes targets from the profile', () => {
    const parsed = parseSetup(JSON.stringify(example))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const made = materializeSetup(parsed.value, { now: new Date(2026, 11, 13, 9, 0), id: sequence() })
    expect(made.profile.name).toBe('Josh')
    expect(made.profile.dietaryNeeds).toEqual(['gluten-free'])
    expect(made.profile.units).toBe('us')
    expect(made.settings.calorieTarget).toBe(1760)
    expect(made.settings.proteinTargetG).toBe(180)
    expect(made.settings.waterTargetMl).toBe(3500)
    expect(made.settings.bedtimeTarget).toBe('22:30')
    expect(made.settings.weekStartsOn).toBe(1)
    expect(made.settings.checkInWeekday).toBe(0)
    expect(made.program.lengthWeeks).toBe(8)
    expect(made.program.startDate).toBe('2026-12-14')
    expect(made.week.weekStart).toBe('2026-12-14')
    expect(made.weight.weightKg).toBeCloseTo(lbToKg(219), 4)
    const short = made.week.goals.find((goal) => goal.title === '8-week weight')
    const long = made.week.goals.find((goal) => goal.title === 'Long-term weight')
    expect(short?.target).toBeLessThan(long?.target ?? 0)
    expect(made.goals.find((goal) => goal.kind === 'no_soda')?.strict).toBe(false)
    expect(made.goals.find((goal) => goal.kind === 'custom')?.manual).toBe(true)
  })

  it('keeps an explicit calorie target and round-trips a link payload', () => {
    const parsed = parseSetup(JSON.stringify(example))
    if (!parsed.ok) throw new Error(parsed.error)
    parsed.value.settings = { ...parsed.value.settings, calorieTarget: 1900 }
    const made = materializeSetup(parsed.value, { now: new Date(2026, 11, 16, 9), id: sequence() })
    expect(made.settings.calorieTarget).toBe(1900)
    const encoded = encodePayload(parsed.value)
    const again = parseSetup(encoded)
    expect(again.ok).toBe(true)
    if (again.ok) expect(again.value.profile.name).toBe('Josh')
    expect(decodePayload(encoded)).toContain('Josh')
  })

  it('rejects a payload without a profile', () => {
    const result = parseSetup('{"version":1}')
    expect(result.ok).toBe(false)
  })
})

function sequence(): () => string {
  let n = 0
  return () => `setup-${n++}`
}
