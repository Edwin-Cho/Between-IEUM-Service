import { parseMeetingLocationPin } from '../meetings/meetingLocationPin'

const KAKAO_MAP = 'https://map.kakao.com'

// Official coordinate/place-ID URLs, not a provider-supplied URL.
// A fixed directions label avoids name delimiters altering a coordinate path.
export function getMeetingLocationLinks(value: unknown): { map: string; directions: string } | null {
  const pin = parseMeetingLocationPin(value)
  if (!pin) return null
  if (pin.kind === 'place-link') {
    return {
      map: `${KAKAO_MAP}/link/map/${pin.placeId}`,
      directions: `${KAKAO_MAP}/link/to/${pin.placeId}`,
    }
  }
  const point = `${pin.lat},${pin.lng}`
  return {
    map: `${KAKAO_MAP}/link/map/${point}`,
    directions: `${KAKAO_MAP}/link/to/${encodeURIComponent('모임 장소')},${point}`,
  }
}

/** The authored meeting location, never a saved Kakao response. */
export function meetingLocationQuery(location: string): string {
  return location.trim().replace(/\s+·\s+/g, ' ')
}

/** Legacy location text only: a query, never a guessed map pin. */
export function getLegacyLocationSearchLink(location: string): string | null {
  const query = meetingLocationQuery(location)
  if (!query || query === '.' || query === '..') return null
  try {
    return `${KAKAO_MAP}/link/search/${encodeURIComponent(query)}`
  } catch {
    // A malformed Unicode sequence in imported older text must not crash details.
    return null
  }
}
