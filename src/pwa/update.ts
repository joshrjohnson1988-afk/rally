export const BUILD_SHA = typeof __RALLY_SHA__ === 'string' ? __RALLY_SHA__ : 'dev'
const ATTEMPT_KEY = 'rally-version-reload'
const CONTROL_KEY = 'rally-sw-reload'

/** A different server build reloads once. The same server SHA is not tried again. */
export function shouldApplyServerVersion(appSha: string, serverSha: string, attemptedSha: string | null): boolean {
  if (!serverSha || serverSha === appSha) return false
  return attemptedSha !== serverSha
}

/** controllerchange reloads once per page. A second event in the same document does not loop. */
export function shouldReloadOnControllerChange(alreadyReloading: boolean): boolean {
  return !alreadyReloading
}

/** A missing registration must not throw. Service workers are unavailable in some browsers. */
export async function updateRegistration(registration: { update?: () => Promise<void> } | null | undefined): Promise<void> {
  if (!registration || typeof registration.update !== 'function') return
  await registration.update()
}

export async function registerAppUpdates(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  const base = import.meta.env.BASE_URL || '/'
  let reloading = sessionStorage.getItem(CONTROL_KEY) === '1'
  sessionStorage.removeItem(CONTROL_KEY)
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!shouldReloadOnControllerChange(reloading)) return
    reloading = true
    sessionStorage.setItem(CONTROL_KEY, '1')
    window.location.reload()
  })
  const registration = await navigator.serviceWorker.register(`${base}sw.js`, { scope: base, updateViaCache: 'none' }).catch(() => null)
  if (!registration) return
  await updateRegistration(registration)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void updateRegistration(registration)
  })
  await checkForUpdate()
}

export async function checkForUpdate(): Promise<'current' | 'updated' | 'unavailable'> {
  if (typeof window === 'undefined') return 'unavailable'
  const base = import.meta.env.BASE_URL || '/'
  let serverSha = ''
  try {
    const response = await fetch(`${base}version`, { cache: 'no-store' })
    if (!response.ok) return 'unavailable'
    const body = await response.json() as { sha?: string }
    serverSha = body.sha ?? ''
  } catch {
    return 'unavailable'
  }
  const attempted = sessionStorage.getItem(ATTEMPT_KEY)
  if (!shouldApplyServerVersion(BUILD_SHA, serverSha, attempted)) return 'current'
  sessionStorage.setItem(ATTEMPT_KEY, serverSha)
  if ('serviceWorker' in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations()
    await Promise.all(registrations.map((registration) => registration.unregister()))
  }
  if ('caches' in window) {
    const keys = await caches.keys()
    await Promise.all(keys.map((key) => caches.delete(key)))
  }
  window.location.reload()
  return 'updated'
}
