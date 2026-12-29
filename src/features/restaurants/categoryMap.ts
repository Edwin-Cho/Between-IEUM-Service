import type { MenuCategory } from '../../types/domain'

export interface RestaurantItem {
  id: string
  name: string
  category: MenuCategory
  rawCategory: string
  roadAddress: string
  region: string
  phone: string | null
  distanceMeters: number
  lat: number
  lng: number
  placeUrl: string
  highlight?: string
}

/** 카카오 Places category_name 또는 상호명을 IEUM 8종 MenuCategory 로 매핑합니다. */
export function mapKakaoCategory(categoryName: string, placeName = ''): MenuCategory {
  // Prefer the most specific leaf category (e.g. 족발 beneath 육류,고기).
  const categoryParts = categoryName.split('>').map((part) => part.trim()).reverse()
  const patterns: readonly [RegExp, MenuCategory][] = [
    [/닭갈비|춘천닭|철판닭/, '닭갈비'],
    [/보쌈|족발|수육/, '보쌈'],
    [/중식|중국|마라|짬뽕|짜장|딤섬|양꼬치|훠궈/, '중식'],
    [/일식|초밥|스시|오마카세|라멘|돈까스|돈카츠|우동|이자카야|생선회|횟집|회전초밥/, '일식'],
    [/양식|파스타|피자|스테이크|브런치|버거|이탈리안|프렌치/, '양식'],
    [/전골|찌개|부대|샤브|나베/, '전골'],
    [/삼겹살|목살|돼지갈비/, '삼겹살'],
  ]
  // Explicit cuisine beats generic words like '탕', '구이' or '고기'.
  for (const text of [...categoryParts, placeName]) {
    const match = patterns.find(([pattern]) => pattern.test(text))
    if (match) return match[1]
  }
  if (/돼지|갈비|화로|육류|고기|숯불구이/.test([...categoryParts, placeName].join(' '))) return '삼겹살'
  return '기타'
}

/** 도로명/지번 주소에서 MeetingForm 지역 입력용 시·구(· 없이)를 추출합니다. */
export function extractRegionFromAddress(address: string, fallback = '서울 강남'): string {
  const tokens = address.replace(/·/g, ' ').trim().split(/\s+/).filter(Boolean)
  if (tokens.length >= 2) return `${tokens[0]} ${tokens[1]}`
  return tokens[0] ?? fallback
}

/** 두 위경도 좌표 사이 직선 거리(m) 계산 (Haversine) */
export function distanceBetweenMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const R = 6_371_000
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)))
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return ''
  if (meters < 1000) return `${Math.round(meters)}m`
  return `${(Math.round(meters / 100) / 10).toFixed(1)}km`
}

export const SEARCH_RADIUS_METERS = 1500

/** Only canonical Kakao map hosts; legacy Places HTTP URLs are upgraded to HTTPS. */
export function normalizeKakaoPlaceUrl(value: string): string | null {
  try {
    const url = new URL(value)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return null
    if (url.hostname !== 'place.map.kakao.com' && url.hostname !== 'map.kakao.com') return null
    url.protocol = 'https:'
    return url.href
  } catch {
    return null
  }
}

/**
 * 카카오 검색 응답은 표시용이며 모집글이나 URL에 장소명·주소·메뉴·좌표를 넘기지 않습니다.
 * 공식 Kakao Places ID만 연결하고, 샘플은 앱에 내장된 고정 ID로만 참조합니다.
 */
export function buildMeetingLinkFromRestaurant(item: RestaurantItem, source: 'kakao' | 'sample' = 'kakao'): string {
  const params = new URLSearchParams({ from: 'restaurant' })
  if (source === 'sample' && /^sample-[a-z]+-\d+$/.test(item.id)) {
    params.set('sampleId', item.id)
  } else if (source === 'kakao' && /^\d{1,64}$/.test(item.id)) {
    params.set('placeId', item.id)
  }
  return `/meetings/new?${params.toString()}`
}
