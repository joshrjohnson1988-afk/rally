import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { decodePayload, encodePayload } from './payload.ts'
import { parseSetup } from './setup.ts'

const example = JSON.parse(readFileSync(new URL('../../examples/josh-family-challenge.json', import.meta.url), 'utf8')) as unknown

describe('import payloads', () => {
  it('round-trips a meal plan and compresses a long one', () => {
    const parsed = parseSetup(JSON.stringify(example))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.mealPlan).toBeUndefined()
    expect(parsed.value.profile.name).toBe('Josh')

    const withPlan = {
      version: 1 as const,
      profile: parsed.value.profile,
      mealPlan: {
        weekStart: '2026-12-14',
        days: [
          {
            date: '2026-12-14',
            meals: [
              {
                slot: 'breakfast' as const,
                name: 'Eggs',
                portion: '2 eggs',
                calories: 140,
                protein: 12,
              },
              {
                slot: 'lunch' as const,
                name: 'Chicken rice bowl',
                portion: '6 oz grilled chicken, 1 cup rice, 2 cups roasted vegetables',
                calories: 560,
                protein: 48,
              },
            ],
          },
          {
            date: '2026-12-15',
            meals: [
              {
                slot: 'dinner' as const,
                name: 'Salmon',
                portion: '5 oz salmon',
                calories: 300,
                protein: 34,
              },
            ],
          },
        ],
      },
    }
    const encoded = encodePayload(withPlan)
    const again = parseSetup(encoded)
    expect(again.ok).toBe(true)
    if (!again.ok) return
    expect(again.value.mealPlan?.days[0]?.meals[1]?.portion).toContain('6 oz grilled chicken')
    expect(again.value.mealPlan?.weekStart).toBe('2026-12-14')
    expect(again.value.mealPlan?.days).toHaveLength(2)

    const bulky = {
      version: 1 as const,
      profile: parsed.value.profile,
      mealPlan: {
        weekStart: '2026-12-14',
        days: Array.from({ length: 7 }, (_, index) => ({
          date: `2026-12-${String(14 + index).padStart(2, '0')}`,
          meals: Array.from({ length: 4 }, (__, meal) => ({
            slot: 'dinner' as const,
            name: `Meal ${index}-${meal} with a long household name`,
            portion: '6 oz grilled chicken, 1 cup rice, 2 cups roasted vegetables, side salad',
            ingredients: ['chicken', 'rice', 'broccoli', 'peppers', 'olive oil'],
            calories: 560,
            protein: 48,
          })),
        })),
      },
    }
    const compact = encodePayload(bulky)
    expect(compact.startsWith('z.')).toBe(true)
    expect(decodePayload(compact)).toContain('Meal 0-0')
    const restored = parseSetup(compact)
    expect(restored.ok).toBe(true)
  })

  it('matches the encode script', () => {
    const output = execFileSync('node', ['scripts/encode-setup.mjs', 'examples/josh-family-challenge.json', 'https://joshrjohnson1988-afk.github.io/rally/'], {
      encoding: 'utf8',
    })
    const link = output.split('\n').find((line) => line.startsWith('https://'))
    expect(link).toBeTruthy()
    const payload = new URL(link ?? '').hash.replace('#import=', '')
    const parsed = parseSetup(decodeURIComponent(payload))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.value.profile.name).toBe('Josh')
  })
})
