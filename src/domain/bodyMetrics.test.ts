import { describe, expect, it } from 'vitest'
import { inToCm, lbToKg } from './units.ts'
import { bodyMassIndex, navyBodyFatPercent, targetsDiffer, targetsFromMeasurement } from './bodyMetrics.ts'

describe('navy body fat', () => {
  it('matches the male circumference formula', () => {
    const height = 70
    const waist = 40
    const neck = 16
    const denominator = 1.0324 - 0.19077 * Math.log10(waist - neck) + 0.15456 * Math.log10(height)
    const expected = Math.round((495 / denominator - 450) * 10) / 10
    expect(navyBodyFatPercent({
      sex: 'male',
      heightCm: inToCm(height),
      waistCm: inToCm(waist),
      neckCm: inToCm(neck),
    })).toBe(expected)
  })

  it('requires hips for women and ignores a negative circumference', () => {
    expect(navyBodyFatPercent({
      sex: 'female',
      heightCm: inToCm(64),
      waistCm: inToCm(32),
      neckCm: inToCm(13),
    })).toBeNull()
    const hips = 38
    const waist = 32
    const neck = 13
    const height = 64
    const denominator = 1.29579 - 0.35004 * Math.log10(waist + hips - neck) + 0.221 * Math.log10(height)
    const expected = Math.round((495 / denominator - 450) * 10) / 10
    expect(navyBodyFatPercent({
      sex: 'female',
      heightCm: inToCm(height),
      waistCm: inToCm(waist),
      neckCm: inToCm(neck),
      hipsCm: inToCm(hips),
    })).toBe(expected)
    expect(navyBodyFatPercent({
      sex: 'male',
      heightCm: 180,
      waistCm: 30,
      neckCm: 40,
    })).toBeNull()
  })
})

describe('targets from a measurement', () => {
  it('caps loss at 1.5 lb per week and stays above the floor', () => {
    const aggressive = targetsFromMeasurement({
      sex: 'male',
      age: 38,
      heightCm: 177.8,
      weightKg: lbToKg(219),
      activity: 'light',
      goalWeightKg: lbToKg(190),
      direction: 'decrease',
      weeks: 4,
    })
    expect(aggressive.weeklyLossLb).toBe(1.5)
    expect(aggressive.tdee - aggressive.calorieTarget).toBeLessThanOrEqual(760)
    expect(aggressive.rationale).toContain('1.5 lb')

    const tiny = targetsFromMeasurement({
      sex: 'male',
      age: 70,
      heightCm: 160,
      weightKg: 60,
      activity: 'sedentary',
      goalWeightKg: 50,
      direction: 'decrease',
      weeks: 4,
    })
    expect(tiny.calorieTarget).toBeGreaterThanOrEqual(1500)
    expect(tiny.atFloor).toBe(true)
  })

  it('sets protein from goal weight at 0.9 g per lb', () => {
    const targets = targetsFromMeasurement({
      sex: 'male',
      age: 38,
      heightCm: 177.8,
      weightKg: lbToKg(219),
      activity: 'light',
      goalWeightKg: lbToKg(190),
      direction: 'decrease',
      weeks: 30,
    })
    expect(targets.proteinTarget).toBe(170)
    expect(bodyMassIndex(lbToKg(219), 177.8)).toBeCloseTo(31.4, 0)
    expect(targetsDiffer({ calorieTarget: 1800, proteinTargetG: 160 }, { calorieTarget: 1950, proteinTarget: 200 })).toBe(false)
    expect(targetsDiffer({ calorieTarget: 1800, proteinTargetG: 160 }, { calorieTarget: 1951, proteinTarget: 160 })).toBe(true)
  })
})