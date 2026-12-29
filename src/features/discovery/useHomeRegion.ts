import { useCallback, useEffect, useRef, useState } from 'react'
import { canUseLocation, resolveCurrentDong } from '../location/resolveCurrentDong'
import { useSessionLocation, type SessionPoint } from '../location/useSessionLocation'

type Intent = 'automatic' | 'requested' | 'manual'
type Lookup = { point: SessionPoint; name: string | null }

/** A consent-derived legal dong is a short-lived filter, never a URL, draft or saved meeting field. */
export function useHomeRegion(manualRegion: string, changeRegion: (value: string) => void) {
  const available = canUseLocation()
  const [intent, setIntent] = useState<Intent>('automatic')
  const { point, status, request, cancel, clear, defaultEnabled, setDefaultEnabled } = useSessionLocation({
    auto: available && intent === 'automatic' && !manualRegion,
  })
  const intention = useRef<Intent>('automatic')
  const [lookup, setLookup] = useState<Lookup | null>(null)
  const manual = useRef(manualRegion)
  useEffect(() => { manual.current = manualRegion }, [manualRegion])
  const changeIntent = useCallback((next: Intent) => {
    intention.current = next
    setIntent(next)
  }, [])
  const automatic = available && (intent === 'requested' || (intent === 'automatic' && !manualRegion))
  const settled = Boolean(point && lookup?.point === point)
  const automaticRegion = automatic && settled ? lookup?.name ?? '' : ''
  const region = automaticRegion || manualRegion
  const busy = automatic && (status === 'requesting' || (status === 'ready' && Boolean(point) && !settled))

  useEffect(() => {
    // Expiry/clear from the shared external store invalidates this lookup.
    // Drop the stale point reference on the next microtask, without clobbering a newer lookup.
    if (point || !lookup) return
    let mounted = true
    queueMicrotask(() => { if (mounted) setLookup(current => current === lookup ? null : current) })
    return () => { mounted = false }
  }, [point, lookup])

  useEffect(() => {
    if (!automatic || !point || settled) return
    const controller = new AbortController()
    void resolveCurrentDong(point, controller.signal).then(choice => {
      if (controller.signal.aborted || intention.current === 'manual') return
      setLookup({ point, name: choice?.name ?? null })
      // Keep an existing manual search if permission or the resolver fails.
      // On success remove only the previous manually authored region from the URL;
      // the newly derived dong itself stays in transient UI memory.
      if (choice && intention.current === 'requested') {
        if (manual.current) changeRegion('')
        changeIntent('automatic')
      }
    })
    return () => controller.abort()
  }, [automatic, point, settled, changeIntent, changeRegion])

  const useLocation = () => {
    if (!available) return
    changeIntent('requested')
    setLookup(null)
    request()
  }
  const selectRegion = (next: string) => {
    changeIntent('manual')
    cancel()
    setLookup(null)
    changeRegion(next)
  }
  const stopLocation = () => {
    changeIntent('manual')
    clear()
    setLookup(null)
  }
  const chooseDefault = (enabled: boolean) => {
    changeIntent(enabled ? 'requested' : 'manual')
    setLookup(null)
    setDefaultEnabled(enabled)
  }
  const pausePending = () => {
    if (busy) {
      changeIntent('manual')
      cancel()
      setLookup(null)
    }
  }
  const resetAutomatic = () => {
    changeIntent('manual')
    cancel()
    setLookup(null)
  }

  const message = !available
    ? '현재 위치 확인을 사용할 수 없어요. 지역명을 검색해 주세요.'
    : busy ? '현재 위치의 공식 법정동을 확인하는 중이에요.'
    : automaticRegion ? '내 위치 기준 · ' + automaticRegion
    : automatic && (status === 'denied' || status === 'unavailable' || (settled && !lookup?.name))
      ? '위치를 확인하지 못했어요. 지역명을 직접 검색할 수 있어요.'
      : manualRegion ? '선택한 지역 · ' + manualRegion : '지역을 선택하거나 내 위치 기준으로 찾아요.'

  return { region, automaticRegion, available, busy, message, useLocation, selectRegion, stopLocation, resetAutomatic, defaultEnabled, chooseDefault, pausePending }
}
