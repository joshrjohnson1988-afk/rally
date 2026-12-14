import { describe, expect, it } from 'vitest'
import { shouldApplyServerVersion, shouldReloadOnControllerChange } from './update.ts'

describe('staging update guard', () => {
  it('reloads once when the server build differs and ignores a repeat of that sha', () => {
    expect(shouldApplyServerVersion('aaa1111', 'bbb2222', null)).toBe(true)
    expect(shouldApplyServerVersion('aaa1111', 'bbb2222', 'bbb2222')).toBe(false)
    expect(shouldApplyServerVersion('aaa1111', 'aaa1111', null)).toBe(false)
    expect(shouldApplyServerVersion('aaa1111', '', null)).toBe(false)
  })

  it('reloads on the first controllerchange only', () => {
    expect(shouldReloadOnControllerChange(false)).toBe(true)
    expect(shouldReloadOnControllerChange(true)).toBe(false)
  })
})
