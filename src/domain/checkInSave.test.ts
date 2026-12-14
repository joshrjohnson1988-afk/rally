import { describe, expect, it } from 'vitest'
import { restoreSummaryText } from '../data/backup.ts'
import { averageCaptureCost } from '../capture/client.ts'
import { checkInBlockReason } from './checkInSave.ts'

describe('check-in save', () => {
  it('refuses an empty form and allows a photo with no weight', () => {
    expect(checkInBlockReason({ weight: '', photoCount: 0, details: [''] })).toMatch(/photo/)
    expect(checkInBlockReason({ weight: '0', photoCount: 0, details: [] })).toMatch(/photo/)
    expect(checkInBlockReason({ weight: '', photoCount: 1, details: [] })).toBeNull()
    expect(checkInBlockReason({ weight: '', photoCount: 0, details: ['32'] })).toBeNull()
    expect(checkInBlockReason({ weight: '160', photoCount: 0, details: [] })).toBeNull()
  })

  it('summarizes a restore as file counts against what landed on the phone', () => {
    expect(restoreSummaryText({ weights: 2, photos: 1, foods: 0 }, { weights: 2, photos: 1, foods: 0 })).toBe('Restored: weights 2/2, photos 1/1')
  })

  it('averages capture cost only when captures exist', () => {
    expect(averageCaptureCost(0.42, 3)).toBeCloseTo(0.14)
    expect(averageCaptureCost(0.42, 0)).toBeNull()
  })
})
