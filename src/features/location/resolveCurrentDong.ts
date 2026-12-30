import { findRegionByCode, type RegionChoice } from '../regions/regionCatalog'
import { getKakaoMapKey, loadKakaoMapsSdk } from '../restaurants/kakaoMapLoader'
import type { SessionPoint } from './useSessionLocation'

export function canUseLocation(): boolean {
  return Boolean(getKakaoMapKey() && typeof window !== 'undefined' && window.isSecureContext && navigator.geolocation)
}

/** For the transient Home filter only. Never save or log provider rows or derived location.
 * https://apis.map.kakao.com/web/documentation/#services_Geocoder_coord2RegionCode */
export async function resolveCurrentDong(point: SessionPoint, signal?: AbortSignal): Promise<RegionChoice | null> {
  if (signal?.aborted || !getKakaoMapKey()) return null
  try {
    const maps = await loadKakaoMapsSdk()
    if (signal?.aborted) return null
    return await new Promise<RegionChoice | null>(resolve => {
      const settle = (value: RegionChoice | null) => {
        clearTimeout(timer); signal?.removeEventListener('abort', abort); resolve(value)
      }
      const abort = () => settle(null)
      const timer = setTimeout(abort, 6500)
      signal?.addEventListener('abort', abort, { once: true })
      try {
        new maps.services.Geocoder().coord2RegionCode(point.lng, point.lat, (rows, status) => {
          if (signal?.aborted || status !== maps.services.Status.OK) return settle(null)
          const regions = rows.filter(row => row.region_type === 'B').map(row => findRegionByCode(row.code))
          const unique = new Map(regions.filter((item): item is RegionChoice => item?.level === 'neighborhood').map(item => [item.code, item]))
          settle(unique.size === 1 ? [...unique.values()][0] : null)
        })
      } catch { settle(null) }
    })
  } catch { return null }
}
