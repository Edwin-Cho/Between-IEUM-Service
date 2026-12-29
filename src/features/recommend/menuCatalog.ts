import type { MenuCategory } from '../../types/domain'
import type { FoodPhotoSlug } from './foodPhotos'

export type MealTimeOption = 'ANY' | 'LUNCH' | 'DINNER' | 'LATE_NIGHT'
export type PartySizeOption = '2' | '3-4' | '5+'
export type BudgetOption = 'ANY' | 'UNDER_15K' | 'AROUND_20K'

export interface RecommendCriteria {
  mealTime: MealTimeOption
  partySize: PartySizeOption
  budget: BudgetOption
  excludedCategories: readonly MenuCategory[]
}

export interface MenuCandidate {
  id: string
  dishName: string
  /** Named component pictured as an AI example, not a photo of the full set. */
  illustration?: FoodPhotoSlug
  category: MenuCategory
  reason: string
  costRange: string
  mealTimes: readonly Exclude<MealTimeOption, 'ANY'>[]
  partySizes: readonly PartySizeOption[]
  budgets: readonly Exclude<BudgetOption, 'ANY'>[]
}

export const MEAL_TIME_OPTIONS: readonly { value: MealTimeOption; label: string }[] = [
  { value: 'ANY', label: '상관없음' },
  { value: 'LUNCH', label: '점심' },
  { value: 'DINNER', label: '저녁' },
  { value: 'LATE_NIGHT', label: '야식/술안주' },
]

export const PARTY_SIZE_OPTIONS: readonly { value: PartySizeOption; label: string }[] = [
  { value: '2', label: '2명' },
  { value: '3-4', label: '3~4명' },
  { value: '5+', label: '5명 이상' },
]

export const BUDGET_OPTIONS: readonly { value: BudgetOption; label: string }[] = [
  { value: 'ANY', label: '상관없음' },
  { value: 'UNDER_15K', label: '15,000원 이하' },
  { value: 'AROUND_20K', label: '20,000원대' },
]

export const MENU_CATALOG: readonly MenuCandidate[] = [
  {
    id: 'rec-samgyeop-1',
    illustration: 'samgyeopsal',
    dishName: '숙성 삼겹살 + 된장찌개 한상',
    category: '삼겹살',
    reason: '혼자 주문하기 어려운 2인분 고기 메뉴를 부담 없이 나눠 먹을 수 있어요.',
    costRange: '1인 약 18,000~22,000원',
    mealTimes: ['DINNER', 'LATE_NIGHT'],
    partySizes: ['2', '3-4', '5+'],
    budgets: ['AROUND_20K'],
  },
  {
    id: 'rec-samgyeop-2',
    dishName: '점심 제육·대패삼겹 정식 세트',
    category: '삼겹살',
    reason: '짧은 점심시간에도 빠르게 구워 1/N으로 깔끔하게 정산하기 좋아요.',
    costRange: '1인 약 12,000~14,000원',
    mealTimes: ['LUNCH', 'DINNER'],
    partySizes: ['2', '3-4'],
    budgets: ['UNDER_15K'],
  },
  {
    id: 'rec-dakgalbi-1',
    dishName: '철판 닭갈비 + 치즈 볶음밥',
    category: '닭갈비',
    reason: '2~3명이 함께 볶아 먹고 마무리 볶음밥까지 나누면 만족도가 높아요.',
    costRange: '1인 약 13,000~15,000원',
    mealTimes: ['LUNCH', 'DINNER'],
    partySizes: ['2', '3-4', '5+'],
    budgets: ['UNDER_15K', 'AROUND_20K'],
  },
  {
    id: 'rec-dakgalbi-2',
    dishName: '숯불 닭갈비 & 막국수 콤보',
    category: '닭갈비',
    reason: '초벌 숯불 향이 살아있어 퇴근 후 가벼운 저녁 동행에 잘 어울려요.',
    costRange: '1인 약 17,000~20,000원',
    mealTimes: ['DINNER', 'LATE_NIGHT'],
    partySizes: ['2', '3-4'],
    budgets: ['AROUND_20K'],
  },
  {
    id: 'rec-jeongol-1',
    dishName: '부대전골 + 라면사리 세트',
    category: '전골',
    reason: '혼밥으로 먹기 힘든 전골 냄비를 3~4명이 모이면 가성비 있게 즐길 수 있어요.',
    costRange: '1인 약 12,000~15,000원',
    mealTimes: ['LUNCH', 'DINNER', 'LATE_NIGHT'],
    partySizes: ['2', '3-4', '5+'],
    budgets: ['UNDER_15K'],
  },
  {
    id: 'rec-jeongol-2',
    dishName: '소고기 버섯전골 & 칼국수',
    category: '전골',
    reason: '따뜻한 국물과 칼국수까지 이어져 첫 만남에서도 대화가 자연스러워요.',
    costRange: '1인 약 18,000~22,000원',
    mealTimes: ['DINNER', 'LATE_NIGHT'],
    partySizes: ['3-4', '5+'],
    budgets: ['AROUND_20K'],
  },
  {
    id: 'rec-bossam-1',
    dishName: '김치 보쌈 정식 2인 세트',
    category: '보쌈',
    reason: '수육과 보쌈김치·막국수를 알차게 나눠 먹는 직장인 점심 인기 메뉴예요.',
    costRange: '1인 약 13,000~15,000원',
    mealTimes: ['LUNCH', 'DINNER'],
    partySizes: ['2', '3-4'],
    budgets: ['UNDER_15K'],
  },
  {
    id: 'rec-bossam-2',
    dishName: '마늘 보쌈 대자 + 쟁반국수',
    category: '보쌈',
    reason: '인원이 많을수록 1인당 부담이 확 줄어드는 대표적인 함께 먹는 한상이에요.',
    costRange: '1인 약 17,000~21,000원',
    mealTimes: ['DINNER', 'LATE_NIGHT'],
    partySizes: ['3-4', '5+'],
    budgets: ['AROUND_20K'],
  },
  {
    id: 'rec-japanese-1',
    illustration: 'nigiri',
    dishName: '모둠 초밥 & 냉모밀 쉐어',
    category: '일식',
    reason: '깔끔하게 먹고 헤어지는 점심·저녁 1회성 동행에 가장 무난해요.',
    costRange: '1인 약 14,000~15,000원',
    mealTimes: ['LUNCH', 'DINNER'],
    partySizes: ['2', '3-4'],
    budgets: ['UNDER_15K'],
  },
  {
    id: 'rec-japanese-2',
    dishName: '이자카야 꼬치 모둠 & 나베',
    category: '일식',
    reason: '여러 종류의 꼬치와 국물 요리를 조금씩 나눠 맛볼 수 있어요.',
    costRange: '1인 약 20,000~25,000원',
    mealTimes: ['DINNER', 'LATE_NIGHT'],
    partySizes: ['2', '3-4', '5+'],
    budgets: ['AROUND_20K'],
  },
  {
    id: 'rec-chinese-1',
    dishName: '마라샹궈 + 꿔바로우 쉐어',
    category: '중식',
    reason: '혼자 시키기 부담스러운 꿔바로우까지 여럿이 모이면 다양하게 즐길 수 있어요.',
    costRange: '1인 약 14,000~18,000원',
    mealTimes: ['LUNCH', 'DINNER', 'LATE_NIGHT'],
    partySizes: ['2', '3-4', '5+'],
    budgets: ['AROUND_20K'],
  },
  {
    id: 'rec-chinese-2',
    dishName: '딤섬 샘플러 & 우육면',
    category: '중식',
    reason: '여러 판을 시켜 한두 피스씩 맛보기 좋아 소규모 식사 메이트에게 딱이에요.',
    costRange: '1인 약 16,000~20,000원',
    mealTimes: ['LUNCH', 'DINNER'],
    partySizes: ['2', '3-4'],
    budgets: ['AROUND_20K'],
  },
  {
    id: 'rec-western-1',
    illustration: 'cream-pasta',
    dishName: '파스타 2종 + 샐러드 쉐어 세트',
    category: '양식',
    reason: '크림·토마토 파스타를 함께 시켜 나눠 먹으면 맛도 비용도 합리적이에요.',
    costRange: '1인 약 17,000~22,000원',
    mealTimes: ['LUNCH', 'DINNER'],
    partySizes: ['2', '3-4'],
    budgets: ['AROUND_20K'],
  },
  {
    id: 'rec-western-2',
    dishName: '화덕피자 + 리조또 파티 세트',
    category: '양식',
    reason: '3~5명이 모이면 피자 한 판과 파스타·리조또를 알차게 구성할 수 있어요.',
    costRange: '1인 약 14,000~19,000원',
    mealTimes: ['LUNCH', 'DINNER'],
    partySizes: ['3-4', '5+'],
    budgets: ['AROUND_20K'],
  },
  {
    id: 'rec-etc-1',
    dishName: '인도 커리 2종 + 갈릭난 & 탄두리',
    category: '기타',
    reason: '혼자서는 한 가지 커리만 먹기 아쉽지만 함께하면 여러 맛을 나눠 먹을 수 있어요.',
    costRange: '1인 약 15,000~19,000원',
    mealTimes: ['LUNCH', 'DINNER'],
    partySizes: ['2', '3-4', '5+'],
    budgets: ['AROUND_20K'],
  },
  {
    id: 'rec-etc-2',
    dishName: '베트남 분짜 & 월남쌈 플래터',
    category: '기타',
    reason: '신선한 채소와 고기를 가볍게 나누기 좋아 부담 없는 점심·저녁 동행에 추천해요.',
    costRange: '1인 약 13,000~15,000원',
    mealTimes: ['LUNCH', 'DINNER'],
    partySizes: ['2', '3-4'],
    budgets: ['UNDER_15K'],
  },
]

export interface RecommendPoolResult {
  candidates: MenuCandidate[]
  relaxed: boolean
}

/**
 * 조건에 맞는 메뉴 후보를 필터링합니다.
 * 제외 메뉴와 예산은 항상 존중하며, 후보가 0건일 때만 시간·인원 조건을 완화합니다.
 */
export function filterMenuCandidates(criteria: RecommendCriteria): RecommendPoolResult {
  const excluded = new Set(criteria.excludedCategories)
  const allowed = MENU_CATALOG.filter((item) =>
    !excluded.has(item.category) && (criteria.budget === 'ANY' || item.budgets.includes(criteria.budget)),
  )
  if (allowed.length === 0) return { candidates: [], relaxed: false }

  const strict = allowed.filter((item) => {
    if (criteria.mealTime !== 'ANY' && !item.mealTimes.includes(criteria.mealTime)) return false
    if (!item.partySizes.includes(criteria.partySize)) return false
    return true
  })

  if (strict.length > 0) return { candidates: strict, relaxed: false }
  return { candidates: allowed, relaxed: true }
}

/** 직전 추천(recentIds)과의 연속 중복을 피해서 다음 메뉴를 선택합니다. */
export function pickNextMenu(
  candidates: readonly MenuCandidate[],
  recentIds: readonly string[],
  random: () => number = Math.random,
): MenuCandidate | null {
  if (candidates.length === 0) return null
  const lastId = recentIds[0]
  const recentSet = new Set(recentIds)
  const fresh = candidates.filter((c) => !recentSet.has(c.id))
  const nonConsecutive = candidates.filter((c) => c.id !== lastId)
  const pool = fresh.length > 0 ? fresh : nonConsecutive.length > 0 ? nonConsecutive : candidates
  const index = Math.floor(random() * pool.length) % pool.length
  return pool[index] ?? pool[0]
}

export function buildMeetingLinkFromRecommendation(item: MenuCandidate): string {
  const params = new URLSearchParams()
  params.set('from', 'recommend')
  params.set('menu', item.category)
  params.set('title', `${item.dishName} 함께 드실 분`)
  params.set('note', `${item.reason}\n예상 비용: ${item.costRange}`)
  return `/meetings/new?${params.toString()}`
}
