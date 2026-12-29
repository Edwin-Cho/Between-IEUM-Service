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

/** 맛집 카드에서 /meetings/new 프리필 URL 생성 */
export function buildMeetingLinkFromRestaurant(item: RestaurantItem): string {
  const params = new URLSearchParams()
  params.set('from', 'restaurant')
  params.set('title', `${item.name} 함께 갈 분`)
  params.set('menu', item.category)
  params.set('region', item.region.replace(/·/g, ' ').trim())
  params.set('place', `${item.name} (${item.roadAddress})`)
  const placeUrl = normalizeKakaoPlaceUrl(item.placeUrl)
  const noteParts = [
    item.id.startsWith('sample-') ? '샘플 맛집 정보입니다. 실제 식당 및 약속 장소는 확인해 주세요.' : '',
    item.highlight ? item.highlight : `${item.name}에서 함께 식사할 분을 찾아요.`,
    placeUrl ? `카카오맵: ${placeUrl}` : '',
  ].filter(Boolean)
  params.set('note', noteParts.join('\n'))
  return `/meetings/new?${params.toString()}`
}
