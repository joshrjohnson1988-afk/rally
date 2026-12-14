import { describe, expect, it } from 'vitest'
import { basisFromText, isDuplicateFingerprint, isDuplicateImage, mergeScaleItems, missingCaptureFields, resolvedWeightKg, reviewCaptureDate, servingSummary, settleCaptureDate, settleFutureDate, showMealSelector } from './save.ts'
import type { CaptureItem } from './protocol.ts'

const weight: CaptureItem = {
  recordType: 'weight', name: 'Scale', basis: 'extracted', confidence: 0.9, weightLb: 160, date: '2026-12-14',
}
const fat: CaptureItem = {
  recordType: 'measurement', name: 'Body fat', basis: 'extracted', confidence: 0.9, bodyFatPct: 22.4, date: '2026-12-14',
}

describe('capture save', () => {
  it('flags a repeated image hash and fingerprint', () => {
    expect(isDuplicateImage('abc', [])).toBe(false)
    expect(isDuplicateImage('abc', ['abc'])).toBe(true)
    expect(isDuplicateImage('', ['abc'])).toBe(false)
    expect(isDuplicateFingerprint('food|eggs', ['food|eggs'])).toBe(true)
  })

  it('merges a scale weight and body fat without inventing a zero weight', () => {
    const merged = mergeScaleItems([weight, fat, { ...fat, weightLb: 0, recordType: 'measurement' }], 'us')
    expect(merged.scales).toHaveLength(1)
    expect(merged.scales[0]?.weight).toBe(160)
    expect(merged.scales[0]?.bodyFatPct).toBe(22.4)
    const fatOnly = mergeScaleItems([fat], 'us')
    expect(fatOnly.scales[0]?.weight).toBeUndefined()
  })

  it('never resolves a non-positive request into a stored weight', () => {
    expect(resolvedWeightKg(70, 0, 'metric')).toBe(70)
    expect(resolvedWeightKg(70, undefined, 'metric')).toBe(70)
    expect(resolvedWeightKg(undefined, 0, 'us')).toBeUndefined()
    expect(resolvedWeightKg(undefined, 160, 'us')).toBeGreaterThan(70)
  })

  it('labels free text as an estimate unless the number was typed', () => {
    const eggs: CaptureItem = { recordType: 'food', name: 'Eggs', basis: 'extracted', confidence: 0.5, calories: 280 }
    expect(basisFromText(eggs, 'I ate three scrambled eggs')).toBe('estimate')
    const typed: CaptureItem = { recordType: 'weight', name: 'Weight', basis: 'extracted', confidence: 0.9, weightLb: 211.4 }
    expect(basisFromText(typed, 'My weight this morning was 211.4 pounds')).toBe('extracted')
  })

  it('names the required field instead of treating it as optional', () => {
    expect(missingCaptureFields({ recordType: 'workout', name: 'Walk', basis: 'extracted', confidence: 0.9 })).toEqual(['minutes'])
    expect(missingCaptureFields({ recordType: 'workout', name: 'Walk', basis: 'extracted', confidence: 0.9, minutes: 30 })).toEqual([])
    expect(missingCaptureFields({ recordType: 'food', name: 'Eggs', basis: 'estimate', confidence: 0.5 })).toEqual(['calories'])
    expect(missingCaptureFields({ recordType: 'steps', name: 'Steps', basis: 'extracted', confidence: 0.9 })).toEqual(['steps'])
    expect(missingCaptureFields({ recordType: 'weight', name: 'Scale', basis: 'extracted', confidence: 0.9, weightLb: 0 })).toEqual(['weight'])
    expect(missingCaptureFields({ recordType: 'weight', name: 'Scale', basis: 'extracted', confidence: 0.9, weightLb: 160 })).toEqual([])
  })

  it('defaults a future date to today and remembers the original', () => {
    const settled = settleFutureDate({ ...weight, date: '2026-12-20' }, '2026-12-14')
    expect(settled.item.date).toBe('2026-12-14')
    expect(settled.futureDate).toBe('2026-12-20')
    expect(settleFutureDate(weight, '2026-12-14').futureDate).toBeUndefined()
    const stale = settleCaptureDate({ ...weight, date: '2024-12-14' }, '2026-12-14')
    expect(stale.item.date).toBe('2026-12-14')
    expect(stale.staleDate).toBe('2024-12-14')
    expect(settleCaptureDate({ ...weight, date: '2026-12-01' }, '2026-12-14').staleDate).toBeUndefined()
  })

  it('keeps an extracted scale date in the selector and flags a future one', () => {
    const future = reviewCaptureDate({ ...weight, date: '2026-12-20' }, '2026-12-14', false)
    expect(future.date).toBe('2026-12-20')
    expect(future.fromScreenshot).toBe(true)
    expect(future.futureDate).toBe('2026-12-20')
    const printed = reviewCaptureDate(weight, '2026-12-14', false)
    expect(printed.date).toBe('2026-12-14')
    expect(printed.fromScreenshot).toBe(true)
    expect(printed.assumedToday).toBe(false)
    expect(reviewCaptureDate({ basis: 'estimate' }, '2026-12-14', false).assumedToday).toBe(true)
  })

  it('states quantity times per-serving calories and hides meal for a scale', () => {
    expect(servingSummary({ portion: '3 eggs', quantity: 3, perCalories: 73.333, calories: 220 })).toBe('3 servings × 73 cal = 220 cal (3 eggs)')
    expect(servingSummary({ portion: 'about 3 eggs', quantity: 2, perCalories: 210, calories: 420 })).toBe('2 servings × 210 cal = 420 cal (about 3 eggs)')
    expect(showMealSelector([{ recordType: 'weight' }, { recordType: 'measurement' }])).toBe(false)
    expect(showMealSelector([{ recordType: 'steps' }])).toBe(false)
    expect(showMealSelector([{ recordType: 'food' }])).toBe(true)
  })
})
