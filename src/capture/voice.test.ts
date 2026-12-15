import { describe, expect, it } from 'vitest'
import type { CaptureItem } from './protocol.ts'
import { browserSpeechAvailable, draftFollowUp, mergeRecognized, recordingMime } from './voice.ts'
import { applyCorrection } from '../nutrition/engine.ts'

function food(partial: Partial<CaptureItem> & { name: string }): CaptureItem {
  return { recordType: 'food', basis: 'estimate', confidence: 0.8, quantity: 1, ...partial }
}

const eggs = [food({ name: 'eggs', quantity: 2, unit: 'each', calories: 156, protein: 12 })]

describe('voice corrections', () => {
  it('applies the spoken edits in code', () => {
    const half = applyCorrection('I only ate half', eggs)
    expect(half.items[0]?.quantity).toBe(1)
    expect(half.note).toMatch(/Updated|Halved/)

    const added = applyCorrection('add another egg', eggs)
    expect(added.items.find((item) => /egg/i.test(item.name))?.quantity).toBe(3)

    const peanut = applyCorrection('I forgot the peanut butter', eggs)
    expect(peanut.items.some((item) => /peanut/i.test(item.name))).toBe(true)
    expect(peanut.items.find((item) => /peanut/i.test(item.name))?.unit).toBe('tbsp')

    const moved = applyCorrection("that was yesterday's lunch", eggs, null, '2026-12-14')
    expect(moved.items[0]?.date).toBe('2026-12-13')
    expect(moved.items[0]?.meal).toBe('lunch')

    const bowl = applyCorrection('use my usual yogurt bowl', [], null, '2026-12-14', [{
      name: 'My usual yogurt bowl',
      items: [
        { name: 'Greek yogurt', quantity: 1, unit: 'cup', calories: 130, protein: 20 },
        { name: 'granola', quantity: 0.25, unit: 'cup', calories: 140 },
      ],
    }])
    expect(bowl.items.map((item) => item.name)).toEqual(['Greek yogurt', 'granola'])
    expect(bowl.items.every((item) => item.nutritionSource === 'saved')).toBe(true)
    expect(applyCorrection('use my usual yogurt bowl', []).note).toMatch(/No saved yogurt bowl/)

    const walk = applyCorrection('I also walked 30 minutes', eggs)
    expect(walk.items.find((item) => item.recordType === 'workout')).toMatchObject({ minutes: 30, workoutType: 'walk' })
  })

  it('leaves an unresolved correction for the model instead of editing part of the draft', () => {
    const plate = [
      food({ name: 'scrambled eggs', quantity: 2, unit: 'each', calories: 180 }),
      food({ name: 'toast', quantity: 1, unit: 'slice', calories: 80 }),
    ]
    const local = draftFollowUp('Actually make that three eggs, and rearrange the plate.', plate, null)
    expect(local.handled).toBe(false)
    expect(local.items.map((item) => item.quantity)).toEqual([2, 1])
  })

  it('answers a toast question without another model call', () => {
    const toast = [food({ name: 'toast', quantity: 1, unit: 'slice', calories: 80 })]
    const answered = draftFollowUp('wheat and a teaspoon of butter', toast, 'Was the toast white or wheat, and about how much butter?')
    expect(answered.handled).toBe(true)
    expect(answered.items.some((item) => /wheat toast/i.test(item.name))).toBe(true)
    const butter = answered.items.find((item) => /^butter$/i.test(item.name))
    expect(butter?.unit).toBe('tsp')
    expect(butter?.calories ?? 0).toBeGreaterThan(20)
  })

  it('merges a follow-up recognition into the open draft', () => {
    const merged = mergeRecognized(
      [food({ name: 'toast', calories: 80 })],
      [food({ name: 'wheat toast', calories: 90 }), food({ name: 'butter', calories: 36, unit: 'tsp' })],
    )
    expect(merged.map((item) => item.name)).toEqual(['wheat toast', 'butter'])
  })

  it('does not treat an installed iPhone as having speech recognition', () => {
    expect(browserSpeechAvailable({ userAgent: 'iPhone', standalone: true, hasRecognizer: true })).toBe(false)
    expect(browserSpeechAvailable({ userAgent: 'Chrome', standalone: false, hasRecognizer: true })).toBe(true)
    expect(recordingMime(() => false)).toBe('audio/mp4')
  })
})
