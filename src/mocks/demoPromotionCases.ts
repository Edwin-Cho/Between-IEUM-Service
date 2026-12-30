import { MENU_CATALOG } from '../features/recommend/menuCatalog'
import { menuSetPhotoUrl } from '../features/recommend/menuSetPhotos'
import { findRegionByCode, regionNameVariants } from '../features/regions/regionCatalog'
import { promotionToday } from '../features/partners/promotionMeeting'
import { PROMOTION_BENEFIT_TYPES, type MenuCategory, type PromotionBenefitType, type PromotionFilter } from '../types/domain'

// These are illustrative cards, NOT RestaurantPromotion records. There are no
// owner IDs, contact details, addresses or actions that can create bookings.
export interface DemoPromotionCase {
  readonly id: string
  readonly restaurantName: string
  readonly regionCode: string
  readonly region: string
  readonly menuCategory: MenuCategory
  readonly menuName: string
  readonly menuPhotoUrl: string
  readonly benefitType: PromotionBenefitType
  readonly benefitTitle: string
  readonly benefitDetail: string
  readonly minParticipants: number
  readonly validUntil: string
}

export const DEMO_PROMOTION_CASE_COUNT = 48

const REGION_CODES = [
  '1168010100', '1144012400', '1120011400', '1114015500', '1121510500', '1154510300', '1120010700',
  '2623010200', '2635010500', '2711010500', '2820010100', '1221012700', '3017011200', '3114010600',
  '3611010700', '4111113000', '4113510300', '4111710500', '5115011000', '4311311400', '4413310800',
  '5211111700', '4713011000', '4812312700',
] as const

const complimentary: Record<MenuCategory, string> = {
  '삼겹살': '된장찌개', '닭갈비': '볶음밥', '전골': '추가 사리', '보쌈': '비빔국수',
  '일식': '미니 우동', '중식': '군만두', '양식': '사이드 샐러드', '기타': '소프트드링크',
}
const storeType: Record<MenuCategory, string> = {
  '삼겹살': '숯불 식탁', '닭갈비': '철판 다이닝', '전골': '전골 식당', '보쌈': '한식 식당',
  '일식': '일식 다이닝', '중식': '중식 식탁', '양식': '캐주얼 비스트로', '기타': '세계 음식점',
}

/** Deterministic dates at Korean civil-day precision, in the following weeks. */
export function createDemoPromotionCases(now: Date | number = new Date()): DemoPromotionCase[] {
  const anchor = new Date(now).getTime()
  return Array.from({ length: DEMO_PROMOTION_CASE_COUNT }, (_, i) => {
    const region = findRegionByCode(REGION_CODES[i % REGION_CODES.length])
    if (!region || region.level !== 'neighborhood') throw new Error('예시 혜택의 법정동 코드를 확인하세요.')
    const menu = MENU_CATALOG[(i * 7) % MENU_CATALOG.length]
    const benefitType = PROMOTION_BENEFIT_TYPES[(i + Math.floor(i / MENU_CATALOG.length)) % PROMOTION_BENEFIT_TYPES.length]
    // Eligibility should be plausible for the illustrated shared menu.
    const minParticipants = benefitType === 'GROUP_SET' ? 3 + i % 2 : 2 + Math.floor(i / 4) % 3
    const percent = [5, 10, 15][Math.floor(i / 3) % 3]
    const freeMenu = complimentary[menu.category]
    const when = ['평일 점심', '평일 저녁', '주말 점심', '저녁 시간'][i % 4]
    let benefitTitle: string
    let benefitDetail: string
    if (benefitType === 'DISCOUNT') {
      benefitTitle = '식사 메뉴 ' + percent + '% 할인'
      benefitDetail = when + ' 식사 세트 주문 금액에 ' + percent + '% 할인을 적용하는 가상 조건이에요. 주류·추가 메뉴에는 할인이 적용되지 않는 설정이에요.'
    } else if (benefitType === 'FREEBIE') {
      benefitTitle = freeMenu + ' 서비스'
      benefitDetail = when + '에 인원에 맞는 식사 메뉴를 주문하면 테이블당 ' + freeMenu + ' 1개를 제공한다는 가상 혜택이에요.'
    } else {
      benefitTitle = '단체 식사 세트 특전'
      benefitDetail = when + '에 함께 먹을 식사 세트 주문 시 ' + freeMenu + '와 음료 2개를 추가 제공하는 가상 구성 예시예요.'
    }
    const serial = String(i + 1).padStart(3, '0')
    return {
      id: 'demo-promotion-' + serial, restaurantName: '가상 매장 ' + serial + ' · ' + storeType[menu.category],
      regionCode: region.code, region: region.name,
      menuCategory: menu.category, menuName: menu.dishName, menuPhotoUrl: menuSetPhotoUrl(menu.id),
      benefitType, benefitTitle, benefitDetail, minParticipants,
      validUntil: promotionToday(new Date(anchor + (7 + (i * 5 % 35)) * 86_400_000)),
    }
  })
}

/** Examples never participate in registered/closed-owner management. The shared
 * category, benefit and keyword filters only narrow this active example set. */
export function filterDemoPromotionCases(
  cases: readonly DemoPromotionCase[], filter: PromotionFilter = {}, now: Date | number = new Date(),
): DemoPromotionCase[] {
  const today = promotionToday(new Date(now))
  const normalize = (text: string) => text.toLowerCase().replace(/\s+/gu, '').normalize('NFC')
  const q = normalize(filter.region ?? '')
  return cases.filter(item => {
    if (item.validUntil < today || (filter.menuCategory && item.menuCategory !== filter.menuCategory) ||
      (filter.benefitType && item.benefitType !== filter.benefitType)) return false
    const region = findRegionByCode(item.regionCode)
    const haystack = normalize([item.restaurantName, item.region, ...(region ? regionNameVariants(region) : []),
      item.benefitTitle, item.menuName, item.menuCategory].join(' '))
    return !q || haystack.includes(q)
  })
}