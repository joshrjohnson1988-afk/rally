import { describe, expect, it } from 'vitest'
import { billedOutputTokens, calorieGaps, DEFAULT_GEMINI_MODEL, estimateCostUsd, itemFingerprint, nextStepTotal, scaleItem, signToken, spendAllows, TRANSCRIBE_MODEL, validateCapture, verifyToken } from './protocol.ts'
import type { CaptureItem } from './protocol.ts'

const food: CaptureItem = {
  recordType: 'food',
  name: 'Eggs',
  basis: 'estimate',
  confidence: 0.7,
  calories: 200,
  protein: 12,
  quantity: 2,
}

describe('capture protocol', () => {
  it('accepts a structured result and rejects junk', () => {
    const ok = validateCapture({ format: 'rally-capture', kind: 'food', confidence: 0.8, items: [food] })
    expect(ok.ok).toBe(true)
    const bad = validateCapture({ format: 'rally-capture', kind: 'unknown', confidence: 0.2, items: [food] })
    expect(bad.ok).toBe(false)
    const broken = validateCapture({ hello: true })
    expect(broken.ok).toBe(false)
    const zeroed = validateCapture({
      format: 'rally-capture', kind: 'food', confidence: 0.8,
      items: [{ ...food, weightLb: 0, minutes: 0 }],
    })
    expect(zeroed.ok).toBe(true)
    if (zeroed.ok) {
      expect(zeroed.value.items[0]?.weightLb).toBeUndefined()
      expect(zeroed.value.items[0]?.minutes).toBeUndefined()
    }
  })

  it('rescales an estimate when the portion changes and keeps a fingerprint', () => {
    const scaled = scaleItem(food, 3)
    expect(scaled.calories).toBe(300)
    expect(scaled.protein).toBe(18)
    expect(scaled.basis).toBe('estimate')
    expect(itemFingerprint(food)).toContain('eggs')
  })

  it('signs a short-lived token and enforces the spend cap', async () => {
    const token = await signToken('test-secret', Date.now() + 1000)
    expect(await verifyToken('test-secret', token)).toBe(true)
    expect(await verifyToken('other', token)).toBe(false)
    expect(spendAllows(9.9, 0.2).ok).toBe(false)
    expect(spendAllows(1, 0.01).ok).toBe(true)
    expect(estimateCostUsd(1500, 600)).toBeGreaterThan(0)
    expect(estimateCostUsd(1500, 600)).toBeLessThan(0.01)
    expect(DEFAULT_GEMINI_MODEL).toBe('gemini-3.5-flash-lite')
    expect(TRANSCRIBE_MODEL).toBe(DEFAULT_GEMINI_MODEL)
    expect(estimateCostUsd(1_000_000, 0, TRANSCRIBE_MODEL)).toBe(estimateCostUsd(1_000_000, 0))
    expect(estimateCostUsd(1_000_000, 0, 'gemini-3.1-flash-lite')).toBeCloseTo(0.25)
    expect(estimateCostUsd(0, 1_000_000, 'gemini-3.5-flash')).toBeCloseTo(9)
    expect(estimateCostUsd(1_000_000, 1_000_000, 'gemini-9-unknown')).toBeCloseTo(1.5 + 9)
    expect(billedOutputTokens(400, 50)).toBe(450)
    const thin = validateCapture({
      format: 'rally-capture', kind: 'multiple', confidence: 0.6,
      items: [{ recordType: 'food', name: 'Eggs', basis: 'estimate', confidence: 0.6, quantity: 3 }],
    })
    expect(thin.ok && calorieGaps(thin.value).length).toBe(0)
    const label = validateCapture({
      format: 'rally-capture', kind: 'label', confidence: 0.9,
      items: [{ recordType: 'food', name: 'Yogurt', basis: 'extracted', confidence: 0.9 }],
    })
    expect(label.ok && calorieGaps(label.value).length).toBe(1)
    const full = validateCapture({
      format: 'rally-capture', kind: 'food', confidence: 0.8,
      items: [{ ...food, protein: 12, carbs: 1, fat: 10 }],
    })
    expect(full.ok && calorieGaps(full.value)).toEqual([])
    const zero = validateCapture({
      format: 'rally-capture', kind: 'drink', confidence: 0.9,
      items: [{ recordType: 'drink', name: 'Coke Zero', basis: 'estimate', confidence: 0.9, drinkKind: 'soda-zero' }],
    })
    expect(zero.ok).toBe(true)
    if (zero.ok) {
      expect(zero.value.items[0]?.calories).toBe(0)
      expect(calorieGaps(zero.value)).toEqual([])
    }
    expect(nextStepTotal(7200, 8420, true)).toBe(8420)
    expect(nextStepTotal(1000, 500, false)).toBe(1500)
  })
})
