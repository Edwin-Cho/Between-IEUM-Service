import type { MenuCategory } from '../../types/domain'
import { distanceBetweenMeters, SEARCH_RADIUS_METERS, type RestaurantItem } from './categoryMap'

export interface SeoulDistrictPreset {
  id: string
  label: string
  region: string
  lat: number
  lng: number
  summary: string
}

export const SEOUL_DISTRICTS: readonly SeoulDistrictPreset[] = [
  { id: 'gangnam', label: '강남', region: '서울 강남구', lat: 37.4979, lng: 127.0276, summary: '강남역·역삼 직장인 저녁 모임 밀집' },
  { id: 'seongsu', label: '성수', region: '서울 성동구', lat: 37.5445, lng: 127.0561, summary: '연무장길·성수역 인근 인기 식당가' },
  { id: 'euljiro', label: '을지로', region: '서울 중구', lat: 37.5663, lng: 126.9911, summary: '을지로3가 노포·전골·보쌈 골목' },
  { id: 'hongdae', label: '홍대', region: '서울 마포구', lat: 37.5572, lng: 126.9245, summary: '홍대입구·연남동 파스타·중식·일식' },
  { id: 'sinchon', label: '신촌', region: '서울 서대문구', lat: 37.5551, lng: 126.9368, summary: '신촌역 인근 가성비 닭갈비·한식' },
] as const

interface SampleRestaurantSeed {
  id: string
  districtId: string
  name: string
  category: MenuCategory
  rawCategory: string
  roadAddress: string
  region: string
  phone: string | null
  lat: number
  lng: number
  highlight: string
}

const SAMPLE_SEEDS: readonly SampleRestaurantSeed[] = [
  {
    id: 'sample-gn-1',
    districtId: 'gangnam',
    name: '강남 화로 숙성 삼겹',
    category: '삼겹살',
    rawCategory: '음식점 > 한식 > 육류,고기 > 삼겹살',
    roadAddress: '서울 강남구 테헤란로4길 28',
    region: '서울 강남구',
    phone: '02-558-8821',
    lat: 37.4968,
    lng: 127.0294,
    highlight: '2인분부터 주문 가능한 숙성 삼겹살 전문점이에요.',
  },
  {
    id: 'sample-gn-2',
    districtId: 'gangnam',
    name: '역삼 마라공방 본점',
    category: '중식',
    rawCategory: '음식점 > 중식 > 마라샹궈',
    roadAddress: '서울 강남구 강남대로96길 19',
    region: '서울 강남구',
    phone: '02-561-2044',
    lat: 37.4996,
    lng: 127.0285,
    highlight: '여럿이 재료를 골라 1/N으로 나눠 먹기 좋은 마라샹궈 집이에요.',
  },
  {
    id: 'sample-gn-3',
    districtId: 'gangnam',
    name: '강남 스시코우 런치',
    category: '일식',
    rawCategory: '음식점 > 일식 > 초밥,롤',
    roadAddress: '서울 강남구 봉은사로2길 14',
    region: '서울 강남구',
    phone: '02-539-4410',
    lat: 37.5011,
    lng: 127.0262,
    highlight: '2~4인 점심 세트 구성이 깔끔한 초밥집이에요.',
  },
  {
    id: 'sample-ss-1',
    districtId: 'seongsu',
    name: '성수 연무장 돼지집',
    category: '삼겹살',
    rawCategory: '음식점 > 한식 > 육류,고기 > 삼겹살',
    roadAddress: '서울 성동구 연무장길 41',
    region: '서울 성동구',
    phone: '02-462-1180',
    lat: 37.5432,
    lng: 127.0558,
    highlight: '성수역 도보 4분, 퇴근길 고기 모임으로 인기 많아요.',
  },
  {
    id: 'sample-ss-2',
    districtId: 'seongsu',
    name: '성수 오마카세 하루',
    category: '일식',
    rawCategory: '음식점 > 일식 > 오마카세',
    roadAddress: '서울 성동구 서울숲2길 32',
    region: '서울 성동구',
    phone: '02-498-7731',
    lat: 37.5463,
    lng: 127.0439,
    highlight: '4인 런치 코스 예약 시 부담을 나눌 수 있어요.',
  },
  {
    id: 'sample-ss-3',
    districtId: 'seongsu',
    name: '성수 비스트로 올리브',
    category: '양식',
    rawCategory: '음식점 > 양식 > 이탈리안',
    roadAddress: '서울 성동구 성수이로7길 24',
    region: '서울 성동구',
    phone: '02-469-5102',
    lat: 37.5419,
    lng: 127.0566,
    highlight: '파스타와 화덕피자를 쉐어하기 좋은 양식당이에요.',
  },
  {
    id: 'sample-ej-1',
    districtId: 'euljiro',
    name: '을지로 골목 부대전골',
    category: '전골',
    rawCategory: '음식점 > 한식 > 찌개,전골',
    roadAddress: '서울 중구 을지로 112-3',
    region: '서울 중구',
    phone: '02-2274-3390',
    lat: 37.5661,
    lng: 126.9922,
    highlight: '3~4인이 전골 중/대자를 나눠 먹기 딱 좋아요.',
  },
  {
    id: 'sample-ej-2',
    districtId: 'euljiro',
    name: '을지로 보쌈 마당',
    category: '보쌈',
    rawCategory: '음식점 > 한식 > 족발,보쌈',
    roadAddress: '서울 중구 충무로5길 18',
    region: '서울 중구',
    phone: '02-2266-8120',
    lat: 37.5651,
    lng: 126.9942,
    highlight: '김치 보쌈과 막국수 세트가 유명한 노포예요.',
  },
  {
    id: 'sample-ej-3',
    districtId: 'euljiro',
    name: '을지로 만두와 딤섬',
    category: '중식',
    rawCategory: '음식점 > 중식 > 만두,딤섬',
    roadAddress: '서울 중구 을지로14길 9',
    region: '서울 중구',
    phone: null,
    lat: 37.5656,
    lng: 126.9901,
    highlight: '다양한 딤섬을 여러 판 시켜 나눠 먹기 좋아요.',
  },
  {
    id: 'sample-hd-1',
    districtId: 'hongdae',
    name: '홍대 로마 파스타 키친',
    category: '양식',
    rawCategory: '음식점 > 양식 > 파스타',
    roadAddress: '서울 마포구 와우산로21길 19',
    region: '서울 마포구',
    phone: '02-332-4910',
    lat: 37.5529,
    lng: 126.9228,
    highlight: '파스타 2~3종과 샐러드 쉐어 세트가 알차요.',
  },
  {
    id: 'sample-hd-2',
    districtId: 'hongdae',
    name: '연남 훠궈 한상',
    category: '중식',
    rawCategory: '음식점 > 중식 > 훠궈',
    roadAddress: '서울 마포구 동교로 244',
    region: '서울 마포구',
    phone: '02-336-7102',
    lat: 37.5612,
    lng: 126.9254,
    highlight: '홍탕·백탕 반반 훠궈를 3~4명이 나눠 먹기 좋아요.',
  },
  {
    id: 'sample-hd-3',
    districtId: 'hongdae',
    name: '연남 숯불 닭갈비',
    category: '닭갈비',
    rawCategory: '음식점 > 한식 > 닭요리 > 닭갈비',
    roadAddress: '서울 마포구 성미산로 161',
    region: '서울 마포구',
    phone: '02-324-6620',
    lat: 37.5625,
    lng: 126.9233,
    highlight: '초벌 숯불 닭갈비와 막국수 조합이 인기예요.',
  },
  {
    id: 'sample-sc-1',
    districtId: 'sinchon',
    name: '신촌 철판 닭갈비 하우스',
    category: '닭갈비',
    rawCategory: '음식점 > 한식 > 닭요리 > 닭갈비',
    roadAddress: '서울 서대문구 연세로7길 14',
    region: '서울 서대문구',
    phone: '02-313-4820',
    lat: 37.5563,
    lng: 126.9355,
    highlight: '점심 특선 2~3인 닭갈비 + 볶음밥 코스가 든든해요.',
  },
  {
    id: 'sample-sc-2',
    districtId: 'sinchon',
    name: '신촌 손두부 버섯전골',
    category: '전골',
    rawCategory: '음식점 > 한식 > 찌개,전골',
    roadAddress: '서울 서대문구 명물길 31',
    region: '서울 서대문구',
    phone: '02-392-1190',
    lat: 37.5581,
    lng: 126.9384,
    highlight: '따뜻한 버섯전골을 조용하게 나눠 먹기 좋아요.',
  },
  {
    id: 'sample-sc-3',
    districtId: 'sinchon',
    name: '신촌 화덕 카레 & 난',
    category: '기타',
    rawCategory: '음식점 > 아시아음식 > 인도음식',
    roadAddress: '서울 서대문구 연세로5다길 22',
    region: '서울 서대문구',
    phone: '02-322-9085',
    lat: 37.5568,
    lng: 126.9344,
    highlight: '커리 2~3종과 난·탄두리를 여럿이 나눠 먹기 좋아요.',
  },
]

/** Exact app-authored fixture only; no arbitrary URL strings or fake Kakao IDs. */
export function sampleRestaurantPrefillById(id: string): Pick<SampleRestaurantSeed, 'name' | 'category' | 'roadAddress' | 'region' | 'highlight'> | null {
  const item = SAMPLE_SEEDS.find(seed => seed.id === id)
  if (!item) return null
  const { name, category, roadAddress, region, highlight } = item
  return { name, category, roadAddress, region, highlight }
}

export function querySampleRestaurants(options: {
  centerLat: number
  centerLng: number
  districtId?: string | null
  keyword?: string
  category?: MenuCategory | ''
}): RestaurantItem[] {
  const q = options.keyword?.trim().toLowerCase() ?? ''
  return SAMPLE_SEEDS.filter((seed) => {
    if (options.districtId && seed.districtId !== options.districtId) return false
    if (options.category && seed.category !== options.category) return false
    if (q) {
      const hay = `${seed.name} ${seed.category} ${seed.rawCategory} ${seed.roadAddress} ${seed.highlight}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
    .map((seed) => ({
      id: seed.id,
      name: seed.name,
      category: seed.category,
      rawCategory: seed.rawCategory,
      roadAddress: seed.roadAddress,
      region: seed.region,
      phone: seed.phone,
      distanceMeters: distanceBetweenMeters(options.centerLat, options.centerLng, seed.lat, seed.lng),
      lat: seed.lat,
      lng: seed.lng,
      placeUrl: `https://map.kakao.com/link/search/${encodeURIComponent(seed.name)}`,
      highlight: seed.highlight,
    }))
    .filter((item) => Number.isFinite(item.distanceMeters) && item.distanceMeters <= SEARCH_RADIUS_METERS)
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
}
