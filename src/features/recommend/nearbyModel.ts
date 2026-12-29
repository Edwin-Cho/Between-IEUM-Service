import { distanceBetweenMeters, SEARCH_RADIUS_METERS } from '../restaurants/categoryMap'
import type { KakaoMapsNamespace, KakaoPlaceResult } from '../restaurants/kakaoMapLoader'

export interface NearbyChoice {
  id: string
  name: string
  address: string
  cuisine: string
  meters: number
}
export type Origin = { lat: number; lng: number }

const clean = (value: unknown): string => typeof value === 'string' ? value.trim() : ''
function coordinate(value: unknown) {
  const raw = clean(value)
  return /^-?\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN
}

function validPoint({ lat, lng }: Origin) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
}

/** Return display data only; neither restaurant coordinates nor the user's origin leave this operation. */
export function rankNearby(rows: readonly KakaoPlaceResult[], center: Origin): NearbyChoice[] {
  if (!validPoint(center)) throw new Error('Invalid origin')
  const choices: NearbyChoice[] = []
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !/^\d{1,64}$/.test(row.id) || !clean(row.place_name)) continue
    const point = { lat: coordinate(row.y), lng: coordinate(row.x) }
    if (!validPoint(point)) continue
    const meters = distanceBetweenMeters(center.lat, center.lng, point.lat, point.lng)
    if (meters > SEARCH_RADIUS_METERS) continue
    choices.push({
      id: row.id, name: clean(row.place_name),
      address: clean(row.road_address_name) || clean(row.address_name),
      cuisine: clean(row.category_name).split('>').pop()?.trim() || '음식점',
      meters,
    })
  }
  choices.sort((a, b) => a.meters - b.meters || a.id.localeCompare(b.id))
  const seen = new Set<string>()
  return choices.filter(({ id }) => {
    if (seen.has(id)) return false
    seen.add(id)
    return true
  }).slice(0, 3)
}

export function requestNearby(maps: KakaoMapsNamespace, center: Origin, signal: AbortSignal): Promise<NearbyChoice[]> {
  return new Promise((resolve, reject) => {
    if (signal.aborted || !validPoint(center)) { reject(new Error('Invalid or cancelled request')); return }
    let settled = false
    const finish = (action: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      signal.removeEventListener('abort', cancel)
      action()
    }
    const cancel = () => finish(() => reject(new Error('Cancelled')))
    const timeout = setTimeout(() => finish(() => reject(new Error('Search timeout'))), 10000)
    signal.addEventListener('abort', cancel, { once: true })
    try {
      new maps.services.Places().categorySearch('FD6', (rows, status) => {
        if (settled) return
        if (status === maps.services.Status.ZERO_RESULT) { finish(() => resolve([])); return }
        if (status !== maps.services.Status.OK || !Array.isArray(rows)) { finish(() => reject(new Error('Search unavailable'))); return }
        try { const choices = rankNearby(rows, center); finish(() => resolve(choices)) }
        catch { finish(() => reject(new Error('Invalid result'))) }
      }, { location: new maps.LatLng(center.lat, center.lng), radius: SEARCH_RADIUS_METERS, size: 15, sort: maps.services.SortBy.DISTANCE })
    } catch { finish(() => reject(new Error('Search unavailable'))) }
  })
}
