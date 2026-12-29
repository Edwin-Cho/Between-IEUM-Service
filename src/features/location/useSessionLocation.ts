import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'

import { UNSAFE_DataRouterContext, useLocation } from 'react-router-dom'
import { observeCurrentUser } from '../auth/observeCurrentUser'
import { repositories } from '../../services'
import { readLocationDefault, subscribeLocationDefault, writeLocationDefault } from './locationPreference'
import { canUseLocation } from './resolveCurrentDong'

export interface SessionPoint { readonly lat: number; readonly lng: number }
type State = { point: SessionPoint | null; status: 'idle' | 'requesting' | 'ready' | 'denied' | 'unavailable' }
const empty: State = { point: null, status: 'idle' }
const MAX_AGE = 5 * 60_000
let state = empty
let sequence = 0
let owner: symbol | null = null
let expiry: ReturnType<typeof setTimeout> | undefined
let expiresAt = 0
let stopObservingAccount: (() => void) | undefined
const subscribers = new Set<() => void>()
const publish = (next: State) => { state = next; subscribers.forEach(fn => fn()) }
const reset = () => {
  stopObservingAccount?.(); stopObservingAccount = undefined
  ++sequence; owner = null; clearTimeout(expiry); expiresAt = 0
  if (state !== empty) publish(empty)
}
const expire = () => { if (expiresAt && Date.now() >= expiresAt) reset() }
// A bfcache restore must not bring the previous user's coordinates back.
if (typeof window !== 'undefined') {
  let previouslyDefault = readLocationDefault()
  subscribeLocationDefault(() => {
    const next = readLocationDefault()
    if (previouslyDefault && !next) reset()
    previouslyDefault = next
  })
  window.addEventListener('pagehide', reset)
  document.addEventListener('visibilitychange', expire)
}
const subscribe = (fn: () => void) => { subscribers.add(fn); return () => { subscribers.delete(fn) } }
const snapshot = () => state

/** One-time click, or explicit device preference + previously granted browser permission. */
export function useSessionLocation({ auto = false }: { auto?: boolean } = {}) {
  const defaultEnabled = useSyncExternalStore(subscribeLocationDefault, readLocationDefault, () => false)
  const attemptedVisit = useRef(false)
  const generation = useRef(0)
  const value = useSyncExternalStore(subscribe, snapshot, () => empty)
  const token = useRef(Symbol())
  const router = useContext(UNSAFE_DataRouterContext)?.router
  const routeKey = useLocation().key
  // One mounted visit, not one history entry: feed filters change location.key.
  const [preferenceAtEntry] = useState(readLocationDefault)
  const cancelPending = useCallback(() => {
    ++generation.current
    if (owner === token.current) reset()
  }, [])
  const cancel = useCallback(() => { attemptedVisit.current = true; cancelPending() }, [cancelPending])
  const clear = useCallback(() => { attemptedVisit.current = true; ++generation.current; reset() }, [])
  useEffect(() => { expire(); return cancelPending }, [cancelPending])
  useLayoutEffect(() => router?.subscribe(next => {
    if (next.location.key !== routeKey || next.navigation.state !== 'idle') cancel()
  }), [router, routeKey, cancel])
  const request = useCallback(() => {
    attemptedVisit.current = true
    ++generation.current
    if (!canUseLocation() || (router && (router.state.location.key !== routeKey || router.state.navigation.state !== 'idle'))) return
    reset()
    const id = ++sequence
    owner = token.current
    let account: string | null | undefined
    stopObservingAccount = observeCurrentUser(repositories.auth, next => {
      if (sequence !== id) return
      const nextId = next?.id ?? null
      if (account !== undefined && nextId !== account) { reset(); return }
      account = nextId
    })
    const finish = (next: State) => {
      if (id !== sequence || owner !== token.current) return
      owner = null; clearTimeout(expiry)
      if (next.point) {
        expiresAt = Date.now() + MAX_AGE
        expiry = setTimeout(reset, MAX_AGE)
      } else {
        stopObservingAccount?.(); stopObservingAccount = undefined
      }
      publish(next)
    }
    if (!navigator.geolocation) return finish({ point: null, status: 'unavailable' })
    publish({ point: null, status: 'requesting' })
    expiry = setTimeout(() => finish({ point: null, status: 'unavailable' }), 12_000)
    try {
      navigator.geolocation.getCurrentPosition(pos => {
        const { latitude: lat, longitude: lng } = pos.coords
        if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) return finish({ point: null, status: 'unavailable' })
        finish({ point: { lat, lng }, status: 'ready' })
      }, err => finish({ point: null, status: err.code === 1 ? 'denied' : 'unavailable' }),
      { enableHighAccuracy: false, maximumAge: 30_000, timeout: 10_000 })
    } catch { finish({ point: null, status: 'unavailable' }) }
  }, [router, routeKey])
  useEffect(() => {
    if (!auto || !defaultEnabled || !preferenceAtEntry || attemptedVisit.current || !canUseLocation()) return
    if (state.point || state.status === 'requesting') { attemptedVisit.current = true; return }
    let mounted = true
    const current = generation.current
    const restore = async () => {
      try {
        // Never ask for permission in this path. Unknown, denied, unsupported and stale all mean manual only.
        const permission = await navigator.permissions?.query({ name: 'geolocation' })
        if (!mounted || generation.current !== current || !readLocationDefault()) return
        attemptedVisit.current = true
        if (permission?.state === 'granted' && !state.point && state.status !== 'requesting') request()
      } catch {
        if (mounted && generation.current === current) attemptedVisit.current = true
      }
    }
    void restore()
    return () => { mounted = false }
  }, [auto, defaultEnabled, preferenceAtEntry, routeKey, request])
  const setDefaultEnabled = useCallback((enabled: boolean) => {
    attemptedVisit.current = true
    if (!enabled) { clear(); writeLocationDefault(false); return }
    if (!canUseLocation()) return
    writeLocationDefault(true)
    if (!state.point && state.status !== 'requesting') request()
  }, [clear, request])
  return { ...value, request, cancel, clear, defaultEnabled, setDefaultEnabled }
}
