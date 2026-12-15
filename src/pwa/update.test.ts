import { describe, expect, it } from 'vitest'
import { shouldApplyServerVersion, shouldReloadOnControllerChange, updateRegistration } from './update.ts'

describe('staging update guard', () => {
  it('reloads once when the server build differs and ignores a repeat of that sha', () => {
    expect(shouldApplyServerVersion('aaa1111', 'bbb2222', null)).toBe(true)
    expect(shouldApplyServerVersion('aaa1111', 'bbb2222', 'bbb2222')).toBe(false)
    expect(shouldApplyServerVersion('aaa1111', 'aaa1111', null)).toBe(false)
    expect(shouldApplyServerVersion('aaa1111', '', null)).toBe(false)
  })

  it('does not call update when the service worker registration is missing', async () => {
    await expect(updateRegistration(null)).resolves.toBeUndefined()
    await expect(updateRegistration(undefined)).resolves.toBeUndefined()
    await expect(updateRegistration({})).resolves.toBeUndefined()
  })

  it('reloads on the first controllerchange only', () => {
    expect(shouldReloadOnControllerChange(false)).toBe(true)
    expect(shouldReloadOnControllerChange(true)).toBe(false)
  })
})
