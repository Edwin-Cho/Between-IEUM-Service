import type { RestaurantPromotion } from '../../types/domain'
import { findRegionByName } from '../regions/regionCatalog'

export const DEFAULT_PROMOTION_GUIDE = '방문 전에 매장의 공식 연락처로 혜택 적용 조건을 확인해 주세요.'

/** 혜택 유효기간은 한국 시간 기준 날짜로 통일 (DB 005와 동일). */
export function promotionToday(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date)
  const get = (type: string) => parts.find((part) => part.type === type)?.value
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** 게시 정보일 뿐 확인된 혜택이 아님을 명시하고 개인 연락처/임의 안내를 URL에 복제하지 않음. */
export function formatPromotionMeetingNote(promo: RestaurantPromotion): string {
  return [
    `[이용자 등록 혜택·미확인] ${promo.benefitTitle}`,
    `최소 ${promo.minParticipants}명, ${promo.validUntil}까지 (한국 시간).`,
    'IEUM은 혜택을 보장하지 않아요. 실제 방문 인원과 적용 조건을 방문 전에 매장에 직접 확인해 주세요.',
  ].join('\n')
}

/** Older promotions contain colloquial region labels. Match only an exact official
 * name/alias or an explicit official address prefix from the saved address. */
export function promotionMeetingRegion(promo: RestaurantPromotion): string {
  const label = findRegionByName(promo.region.replace(/·/g, ' ').replace(/\s+/g, ' ').trim())
  const tokens = promo.address.trim().split(/\s+/)
  let address = null as ReturnType<typeof findRegionByName>
  for (let end = Math.min(tokens.length, 6); end >= 2; end--) {
    address = findRegionByName(tokens.slice(0, end).join(' '))
    if (address) break
  }
  if (label && address && (label.code.slice(0, 5) !== address.code.slice(0, 5) ||
    (label.level === 'neighborhood' && address.level === 'neighborhood' && label.code !== address.code))) return ''
  return label?.name ?? address?.name ?? ''
}

export function promotionMeetingPlace(promo: RestaurantPromotion): string {
  const full = `${promo.restaurantName} (${promo.address})`
  const location = `${promotionMeetingRegion(promo)} · ${full}`
  return [...location].length <= 120 ? full : promo.restaurantName
}

export function buildMeetingLinkFromPromotion(promo: RestaurantPromotion): string {
  const params = new URLSearchParams({
    from: 'partner', promotion: promo.id,
    title: `${promo.restaurantName} 식사 모임`,
    menu: promo.menuCategory, region: promotionMeetingRegion(promo),
    place: promotionMeetingPlace(promo),
    min: String(promo.minParticipants), validUntil: promo.validUntil,
    note: formatPromotionMeetingNote(promo),
  })
  return `/meetings/new?${params.toString()}`
}
