import { describe, expect, it } from 'vitest'
import { basisFromText, captureFlags, confirmHint, confirmLabel, drinkSummary, foodBaseFromTotal, isDuplicateFingerprint, isDuplicateImage, macroMismatch, mergeScaleItems, missingCaptureFields, previewFit, resolvedWeightKg, reviewCaptureDate, servingSummary, settleCaptureDate, settleFutureDate, showMealSelector, summedCalories, totalsFromBase, unrecognizedCaptureMessage } from './save.ts'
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
    expect(servingSummary({ portion: '3 eggs', quantity: 3, perCalories: 73.333, calories: 220, portionFor: 3 })).toBe('3 servings × 73 cal = 220 cal (3 eggs)')
    expect(servingSummary({ portion: 'about 3 eggs', quantity: 2, perCalories: 210, calories: 420, portionFor: 1 })).toBe('2 servings × 210 cal = 420 cal (about 6 eggs)')
    expect(servingSummary({ portion: 'a bowl', quantity: 2, perCalories: 200, calories: 400, portionFor: 1 })).toBe('2 servings × 200 cal = 400 cal')
    expect(servingSummary({ portion: '1/8 cup', quantity: 2, unit: 'cup', calories: 144 })).toBe('2 × 1/8 cup · 144 kcal')
    expect(servingSummary({ portion: '1/8 cup', quantity: 0.125, unit: 'cup', calories: 72 })).toBe('1/8 cup · 72 kcal')
    expect(previewFit([{ recordType: 'food' }])).toBe('cover')
    expect(previewFit([{ recordType: 'steps' }])).toBe('contain')
    expect(showMealSelector([{ recordType: 'weight' }, { recordType: 'measurement' }])).toBe(false)
    expect(showMealSelector([{ recordType: 'steps' }])).toBe(false)
    expect(showMealSelector([{ recordType: 'food' }])).toBe(true)
  })

  it('shows a drink amount and calories, and names the confirm button from how many records are ready', () => {
    expect(drinkSummary({ quantity: 1, unit: 'cup', calories: 2.4 })).toBe('1 cup · 2 kcal')
    expect(drinkSummary({ amountMl: 355, calories: 140 })).toBe('355 ml · 140 kcal')
    expect(drinkSummary({ calories: 0, amountMl: 500 })).toBe('500 ml · 0 kcal')
    expect(drinkSummary({})).toBe('')
    expect(drinkSummary({})).not.toBe('drink')
    expect(confirmLabel(1, 0)).toBe('Confirm and log')
    expect(confirmLabel(2, 1)).toBe('Save ready records')
    expect(confirmHint([{ needsDate: true }])).toBe('Pick a date')
    expect(confirmHint([{ futureDate: '2026-12-20' }])).toBe('Choose a date above before logging.')
    expect(confirmHint([{ needsDate: false }])).toBeNull()
    expect(unrecognizedCaptureMessage('unknown', 0, false)).toBe("Couldn't find food, a scale, or a workout in this image.")
    expect(unrecognizedCaptureMessage('food', 1, false)).toBeNull()
  })

  it('treats model calories for 3 eggs as a total, then scales from the per-serving base', () => {
    const base = foodBaseFromTotal({ calories: 220, protein: 18, carbs: 2, fat: 15, quantity: 3 })
    expect(base.perCalories).toBeCloseTo(220 / 3)
    expect(totalsFromBase(base, 3).calories).toBe(220)
    expect(totalsFromBase(base, 6).calories).toBe(440)
    expect(totalsFromBase(base, 6).calories).not.toBe(1320)
    const doubled = totalsFromBase(base, 2)
    expect(summedCalories([doubled, { calories: 100 }])).toBe((doubled.calories ?? 0) + 100)
  })

  it('flags low confidence, disagreeing macros, and more than one date', () => {
    expect(macroMismatch({ calories: 220, protein: 18, carbs: 2, fat: 15 })).toBe(false)
    expect(macroMismatch({ calories: 500, protein: 1, carbs: 1, fat: 1 })).toBe(true)
    expect(captureFlags([
      { confidence: 0.4, date: '2026-12-14', recordType: 'food', calories: 500, protein: 1, carbs: 1, fat: 1 },
      { confidence: 0.9, date: '2026-12-01', recordType: 'steps' },
    ]).length).toBe(3)
  })
})
