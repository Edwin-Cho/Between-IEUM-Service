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
  const text = `${categoryName} ${placeName}`
  if (/삼겹살|목살|돼지|고기|갈비|화로|구이|육류/.test(text) && !/닭갈비/.test(text)) return '삼겹살'
  if (/닭갈비|춘천닭|철판닭/.test(text)) return '닭갈비'
  if (/전골|찌개|부대|샤브|탕|국물|나베/.test(text)) return '전골'
  if (/보쌈|족발|수육/.test(text)) return '보쌈'
  if (/일식|초밥|스시|오마카세|라멘|돈까스|돈카츠|우동|이자카야|회/.test(text)) return '일식'
  if (/중식|중국|마라|짬뽕|짜장|딤섬|양꼬치|훠궈/.test(text)) return '중식'
  if (/양식|파스타|피자|스테이크|브런치|버거|이탈리안|프렌치/.test(text)) return '양식'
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

/** 맛집 카드에서 /meetings/new 프리필 URL 생성 */
export function buildMeetingLinkFromRestaurant(item: RestaurantItem): string {
  const params = new URLSearchParams()
  params.set('from', 'restaurant')
  params.set('title', `${item.name} 함께 갈 분`)
  params.set('menu', item.category)
  params.set('region', item.region.replace(/·/g, ' ').trim())
  params.set('place', `${item.name} (${item.roadAddress})`)
  const noteParts = [
    item.highlight ? item.highlight : `${item.name}에서 함께 식사할 분을 찾아요.`,
    item.placeUrl ? `카카오맵: ${item.placeUrl}` : '',
  ].filter(Boolean)
  params.set('note', noteParts.join('\n'))
  return `/meetings/new?${params.toString()}`
}
