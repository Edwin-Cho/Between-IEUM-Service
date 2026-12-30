import { observeCurrentUser } from '../auth/observeCurrentUser'
import { repositories } from '../../services'

/** Device opt-in only. The key and its literal boolean contain no account or location identifier. */
export const LOCATION_DEFAULT_KEY = 'ieum.location.default.v1'
const listeners = new Set<() => void>()
let stopAuth: (() => void) | undefined
let started = false
export const readLocationDefault = () => {
  try { return localStorage.getItem(LOCATION_DEFAULT_KEY) === 'true' } catch { return false }
}
export function subscribeLocationDefault(fn: () => void) {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
function changed() {
  if (readLocationDefault() && !stopAuth) {
    let identity: string | null | undefined
    stopAuth = observeCurrentUser(repositories.auth, user => {
      const next = user?.id ?? null
      if (identity !== undefined && next !== identity) { writeLocationDefault(false); return }
      identity = next
    })
  } else if (!readLocationDefault() && stopAuth) {
    stopAuth(); stopAuth = undefined
  }
  listeners.forEach(fn => fn())
}
export function writeLocationDefault(enabled: boolean) {
  try {
    if (enabled) localStorage.setItem(LOCATION_DEFAULT_KEY, 'true')
    else localStorage.removeItem(LOCATION_DEFAULT_KEY)
  } catch { /* Storage blocked: the checked preference remains false. A one-time request still works. */ }
  changed()
}
// Called during app bootstrap, including visits to /profile without opening the map.
export function initializeLocationPreference() {
  if (started) return
  started = true
  window.addEventListener('storage', e => {
    if (e.storageArea === localStorage && (e.key === LOCATION_DEFAULT_KEY || e.key === null)) changed()
  })
  changed()
}
