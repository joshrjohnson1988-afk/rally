import { describe, expect, it } from 'vitest'
import { checkInBlockReason } from './checkInSave.ts'

describe('check-in save', () => {
  it('refuses an empty form and allows a photo with no weight', () => {
    expect(checkInBlockReason({ weight: '', photoCount: 0, details: [''] })).toMatch(/photo/)
    expect(checkInBlockReason({ weight: '0', photoCount: 0, details: [] })).toMatch(/photo/)
    expect(checkInBlockReason({ weight: '', photoCount: 1, details: [] })).toBeNull()
    expect(checkInBlockReason({ weight: '', photoCount: 0, details: ['32'] })).toBeNull()
    expect(checkInBlockReason({ weight: '160', photoCount: 0, details: [] })).toBeNull()
  })
})
