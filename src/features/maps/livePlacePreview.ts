/** Transient data for a single detail view. Do not persist or forward this result. */
export interface LivePlace {
  name: string
  address: string
}

export interface LivePlacePreview extends LivePlace {
  lat: number
  lng: number
}

function coordinate(raw: unknown, limit: number): number | null {
  // Kakao returns decimal coordinate strings. Reject blanks and other representations.
  if (typeof raw !== 'string' || !/^[+-]?\d+(?:\.\d+)?$/.test(raw)) return null
  const value = Number(raw)
  return Number.isFinite(value) && Math.abs(value) <= limit ? value : null
}

export function findExactLivePlace(items: unknown[], placeId: string): LivePlacePreview | null {
  for (const item of items) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    if (record.id !== placeId) continue
    const lat = coordinate(record.y, 90)
    const lng = coordinate(record.x, 180)
    if (lat === null || lng === null) return null
    return {
      lat, lng,
      name: typeof record.place_name === 'string' ? record.place_name : '',
      address: typeof record.road_address_name === 'string' && record.road_address_name
        ? record.road_address_name
        : typeof record.address_name === 'string' ? record.address_name : '',
    }
  }
  return null
}
