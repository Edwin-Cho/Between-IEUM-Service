import type { MeetingLocationPin } from '../../types/domain'
import type { KakaoMapMouseEvent, KakaoMapsNamespace, KakaoPlaceResult } from '../restaurants/kakaoMapLoader'

export interface PlaceLinkCandidate {
  placeId: string
  name: string
  address: string
}

export const isKakaoPlaceId = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{1,64}$/.test(value)

export function makePlaceLink(placeId: string): MeetingLocationPin | null {
  return isKakaoPlaceId(placeId) ? { provider: 'kakao', kind: 'place-link', placeId } : null
}

/** Coordinates originate only from an independent user-selected point, never a Places search. */
export function makeManualPin(lat: number, lng: number): MeetingLocationPin | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  return { provider: 'kakao', kind: 'manual-pin', lat, lng }
}

export function pinFromMapEvent(event: KakaoMapMouseEvent): MeetingLocationPin | null {
  try {
    if (!event?.latLng) return null
    return makeManualPin(event.latLng.getLat(), event.latLng.getLng())
  } catch {
    return null
  }
}

/** Preserve ONLY necessary search display fields in memory for this interaction. */
export function transientPlaceCandidates(data: readonly KakaoPlaceResult[]): PlaceLinkCandidate[] {
  const seen = new Set<string>()
  const candidates: PlaceLinkCandidate[] = []
  for (const place of data) {
    if (!place || typeof place !== 'object' || !isKakaoPlaceId(place.id) || seen.has(place.id)) continue
    const name = typeof place.place_name === 'string' ? place.place_name.trim().slice(0, 200) : ''
    if (!name) continue
    const address = typeof place.road_address_name === 'string' && place.road_address_name.trim()
      ? place.road_address_name.trim()
      : typeof place.address_name === 'string' ? place.address_name.trim() : ''
    candidates.push({ placeId: place.id, name, address: address.slice(0, 300) })
    seen.add(place.id)
  }
  return candidates
}

export function queryPlaceLinks(
  maps: KakaoMapsNamespace,
  query: string,
  signal: AbortSignal,
  timeoutMs = 10_000,
): Promise<PlaceLinkCandidate[]> {
  const keyword = query.trim()
  if (!keyword) return Promise.resolve([])
  return new Promise((resolve, reject) => {
    let finished = false
    const cleanup = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
    }
    const fail = (reason: Error) => {
      if (finished) return
      finished = true
      cleanup()
      reject(reason)
    }
    const abort = () => fail(new DOMException('장소 검색이 취소됐어요.', 'AbortError'))
    const timer = setTimeout(() => fail(new Error('장소 검색에 시간이 오래 걸려요. 다시 시도해 주세요.')), timeoutMs)
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) return abort()
    try {
      const places = new maps.services.Places()
      places.keywordSearch(keyword, (data, status) => {
        if (finished) return
        if (status !== maps.services.Status.OK && status !== maps.services.Status.ZERO_RESULT) {
          fail(new Error('카카오 장소 검색에 실패했어요. 다시 시도해 주세요.'))
          return
        }
        try {
          const candidates = status === maps.services.Status.OK && Array.isArray(data) ? transientPlaceCandidates(data) : []
          finished = true
          cleanup()
          resolve(candidates)
        } catch {
          fail(new Error('장소 검색 응답을 처리하지 못했어요. 다시 시도해 주세요.'))
        }
      }, { size: 10 })
    } catch {
      fail(new Error('카카오 장소 검색을 시작하지 못했어요. 다시 시도해 주세요.'))
    }
  })
}
