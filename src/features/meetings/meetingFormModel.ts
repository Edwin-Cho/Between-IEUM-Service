import { MENU_CATEGORIES, type Meeting, type MeetingDraft, type MenuCategory, type RestaurantPromotion } from '../../types/domain'
import { promotionToday } from '../partners/promotionMeeting'

/** 모집글 폼 입력 상태 (제출 시 MeetingDraft 도메인 타입으로 변환) */
export interface MeetingFormValues {
  title: string
  menuCategory: string
  region: string
  place: string
  maxParticipants: string
  estimatedCost: string
  date: string
  time: string
  description: string
}

export type MeetingFormField = keyof MeetingFormValues
export type MeetingFormErrors = Partial<Record<MeetingFormField, string>>

export const TITLE_MAX = 80
export const DESCRIPTION_MAX = 1000
export const LOCATION_MAX = 120
export const PARTICIPANTS_MIN = 2
export const PARTICIPANTS_MAX = 10
export const COST_MAX = 1_000_000
export const LOCATION_SEPARATOR = ' · '

/** 포커스 이동 및 오류 요약 표시에 사용하는 필드 순서 */
export const FIELD_ORDER: { field: MeetingFormField; id: string; label: string }[] = [
  { field: 'title', id: 'meeting-title', label: '모임 제목' },
  { field: 'menuCategory', id: 'meeting-menu', label: '메뉴' },
  { field: 'description', id: 'meeting-description', label: '모임 소개' },
  { field: 'region', id: 'meeting-region', label: '지역' },
  { field: 'place', id: 'meeting-place', label: '장소' },
  { field: 'date', id: 'meeting-date', label: '날짜' },
  { field: 'time', id: 'meeting-time', label: '시간' },
  { field: 'maxParticipants', id: 'meeting-max', label: '최대 인원' },
  { field: 'estimatedCost', id: 'meeting-cost', label: '예상 비용' },
]

export const EMPTY_VALUES: MeetingFormValues = {
  title: '',
  menuCategory: '',
  region: '',
  place: '',
  maxParticipants: '4',
  estimatedCost: '',
  date: '',
  time: '',
  description: '',
}

const padTwoDigits = (n: number) => String(n).padStart(2, '0')

export function toLocalDate(date: Date): string {
  return `${date.getFullYear()}-${padTwoDigits(date.getMonth() + 1)}-${padTwoDigits(date.getDate())}`
}

/** 저장된 location 문자열을 지역과 상세 장소로 분리합니다. */
export function splitLocation(location: string): { region: string; place: string } {
  const sepIndex = location.indexOf(LOCATION_SEPARATOR)
  if (sepIndex >= 0) {
    return {
      region: location.slice(0, sepIndex).trim(),
      place: location.slice(sepIndex + LOCATION_SEPARATOR.length).trim(),
    }
  }
  const tokens = location.trim().split(/\s+/).filter(Boolean)
  return { region: tokens.slice(0, 2).join(' '), place: tokens.slice(2).join(' ') }
}

export function valuesFromMeeting(meeting: Meeting): MeetingFormValues {
  const meetAt = new Date(meeting.meetAt)
  const { region, place } = splitLocation(meeting.location)
  return {
    title: meeting.title,
    menuCategory: meeting.menuCategory,
    region,
    place,
    maxParticipants: String(meeting.maxParticipants),
    estimatedCost: meeting.estimatedCost == null ? '' : String(meeting.estimatedCost),
    date: Number.isNaN(meetAt.getTime()) ? '' : toLocalDate(meetAt),
    time: Number.isNaN(meetAt.getTime())
      ? ''
      : `${padTwoDigits(meetAt.getHours())}:${padTwoDigits(meetAt.getMinutes())}`,
    description: meeting.description,
  }
}

function isMenuCategory(value: string): value is MenuCategory {
  return (MENU_CATEGORIES as readonly string[]).includes(value)
}

export function valuesToDraft(values: MeetingFormValues): MeetingDraft {
  return {
    title: values.title.trim(),
    menuCategory: values.menuCategory as MenuCategory,
    location: `${values.region.trim()}${LOCATION_SEPARATOR}${values.place.trim()}`,
    meetAt: new Date(`${values.date}T${values.time}`).toISOString(),
    maxParticipants: Number(values.maxParticipants),
    description: values.description.trim(),
    estimatedCost: values.estimatedCost.trim() ? Number(values.estimatedCost) : null,
  }
}

/** 폼 입력값 유효성 검증 (수정 모드에서는 확정 인원 + 호스트를 최소 정원으로 반영) */
export function validateMeetingForm(
  values: MeetingFormValues,
  options: { now?: Date; minParticipants?: number } = {},
): MeetingFormErrors {
  const now = options.now ?? new Date()
  const errors: MeetingFormErrors = {}

  const title = values.title.trim()
  if (!title) errors.title = '모임 제목을 입력해 주세요.'
  else if (title.length > TITLE_MAX) errors.title = `모임 제목은 ${TITLE_MAX}자 이내로 입력해 주세요.`

  if (!isMenuCategory(values.menuCategory)) errors.menuCategory = '메뉴를 선택해 주세요.'
  if (!values.region.trim()) errors.region = '지역을 입력해 주세요.'
  else if (values.region.includes('·')) errors.region = '지역에는 · 기호를 사용할 수 없어요.'
  if (!values.place.trim()) errors.place = '장소를 입력해 주세요.'
  else if (Array.from(values.region.trim() + LOCATION_SEPARATOR + values.place.trim()).length > LOCATION_MAX) {
    errors.place = `지역과 장소를 합해 ${LOCATION_MAX}자 이내로 입력해 주세요.`
  }

  const maxSeats = Number(values.maxParticipants)
  if (
    !values.maxParticipants.trim() ||
    !Number.isInteger(maxSeats) ||
    maxSeats < PARTICIPANTS_MIN ||
    maxSeats > PARTICIPANTS_MAX
  ) {
    errors.maxParticipants = `최대 인원은 ${PARTICIPANTS_MIN}~${PARTICIPANTS_MAX}명 사이의 정수로 입력해 주세요.`
  } else if (options.minParticipants && maxSeats < options.minParticipants) {
    errors.maxParticipants = `이미 확정된 참여자가 있어 최대 인원은 ${options.minParticipants}명 이상이어야 해요.`
  }

  const costText = values.estimatedCost.trim()
  if (costText) {
    const costValue = Number(costText)
    if (!Number.isInteger(costValue) || costValue < 0 || costValue > COST_MAX) {
      errors.estimatedCost = `예상 비용은 0~${COST_MAX.toLocaleString('ko-KR')}원 사이의 정수로 입력해 주세요.`
    }
  }

  if (!values.date) errors.date = '날짜를 선택해 주세요.'
  if (!values.time) errors.time = '시간을 선택해 주세요.'
  if (values.date && values.time) {
    const meetAt = new Date(`${values.date}T${values.time}`)
    if (Number.isNaN(meetAt.getTime()) || toLocalDate(meetAt) !== values.date) {
      errors.date = '날짜와 시간을 다시 확인해 주세요.'
    } else if (meetAt.getTime() <= now.getTime()) {
      if (values.date < toLocalDate(now)) errors.date = '오늘 이후 날짜를 선택해 주세요.'
      else errors.time = '현재 시각 이후의 시간을 선택해 주세요.'
    }
  }

  if (values.description.length > DESCRIPTION_MAX) {
    errors.description = `모임 소개는 ${DESCRIPTION_MAX}자 이내로 입력해 주세요.`
  }

  return errors
}

export function isSameValues(a: MeetingFormValues, b: MeetingFormValues): boolean {
  return (Object.keys(a) as MeetingFormField[]).every((key) => a[key] === b[key])
}

export type MeetingPrefillSource = 'restaurant' | 'partner' | 'recommend'

export interface MeetingPrefill {
  source: MeetingPrefillSource
  values: MeetingFormValues
  /** 링크의 ID는 조회 단서일 뿐 혜택이나 조건에 대한 인증이 아닙니다. */
  promotionId?: string
}

export function normalizeMeetingRegion(region: string): string {
  return region.trim().replace(/·/g, ' ').replace(/\s+/g, ' ').trim()
}

/** 쿼리의 순서/인코딩에 좌우되지 않는 초안 범위. 같은 홍보 ID는 최신 링크에서도 초안을 복원합니다. */
export function meetingPrefillIdentity(prefill: MeetingPrefill | null): string {
  if (!prefill) return ''
  if (prefill.source === 'partner' && prefill.promotionId) {
    return JSON.stringify(['partner', prefill.promotionId])
  }
  return JSON.stringify([prefill.source, prefill.values])
}

/**
 * Phase 2 연동 쿼리를 폼 값으로 파싱합니다. 홍보 링크의 note/title은 혜택
 * 확정 문구로 복사하지 않으며 서버에서 현재 홍보 조건을 별도로 확인합니다.
 */
export function prefillFromSearchParams(params: URLSearchParams): MeetingPrefill | null {
  const rawTitle = params.get('title')?.trim() ?? ''
  const rawMenu = params.get('menu')?.trim() ?? ''
  const rawRegion = normalizeMeetingRegion(params.get('region') ?? '')
  const rawPlace = params.get('place')?.trim() ?? ''
  const rawNote = params.get('note')?.trim() ?? ''
  const rawMin = params.get('min')?.trim() ?? ''
  const rawFrom = params.get('from')?.trim()
  const source: MeetingPrefillSource =
    rawFrom === 'restaurant' || rawFrom === 'partner' || rawFrom === 'recommend' ? rawFrom : 'restaurant'
  const rawPromotionId = params.get('promotion')?.trim() ?? ''
  const promotionId = source === 'partner' && /^[a-z0-9_-]{1,128}$/i.test(rawPromotionId)
    ? rawPromotionId
    : undefined

  const menuCategory = isMenuCategory(rawMenu) ? rawMenu : ''
  const minCount = Number(rawMin)
  const maxParticipants =
    rawMin && Number.isInteger(minCount) && minCount >= PARTICIPANTS_MIN && minCount <= PARTICIPANTS_MAX
      ? String(minCount)
      : EMPTY_VALUES.maxParticipants

  const hasAny = Boolean(rawTitle || menuCategory || rawRegion || rawPlace || rawNote || promotionId)
  if (!hasAny) return null

  const restaurantName = rawPlace.split(' (')[0].trim()
  const title = source === 'partner'
    ? (restaurantName ? `${restaurantName}에서 함께 식사해요` : '함께 식사할 모임')
    : rawTitle

  return {
    source,
    ...(promotionId ? { promotionId } : {}),
    values: {
      ...EMPTY_VALUES,
      title: title.slice(0, TITLE_MAX),
      menuCategory,
      region: rawRegion,
      place: rawPlace,
      maxParticipants,
      description: source === 'partner' ? '' : rawNote.slice(0, DESCRIPTION_MAX),
    },
  }
}

/** 이미 조회한 홍보를 모임 입력과 비교합니다. 링크에 담긴 유효기간/최소 인원은 신뢰하지 않습니다. */
export function promotionMeetingIssue(
  values: MeetingFormValues,
  promotion: RestaurantPromotion | null,
  today: string,
  expectedPlace: string,
): string | null {
  if (!promotion || promotion.status !== 'ACTIVE' || promotion.validUntil < today) {
    return '현재 적용 가능한 식당 홍보를 확인할 수 없어요. 일반 모임으로 전환해 주세요.'
  }
  if (
    normalizeMeetingRegion(values.region) !== normalizeMeetingRegion(promotion.region) ||
    values.place.trim() !== expectedPlace ||
    values.menuCategory !== promotion.menuCategory
  ) {
    return '홍보에 기재된 메뉴·지역·장소와 달라요. 장소 정보를 맞추거나 일반 모임으로 전환해 주세요.'
  }
  const participants = Number(values.maxParticipants)
  if (!Number.isInteger(participants) || participants < promotion.minParticipants) {
    return `최대 인원은 매장 방문 조건인 ${promotion.minParticipants}명 이상이어야 해요. 일반 모임으로 전환할 수도 있어요.`
  }
  const meetAt = values.date && values.time ? new Date(`${values.date}T${values.time}`) : null
  const meetingDay = meetAt && !Number.isNaN(meetAt.getTime()) ? promotionToday(meetAt) : values.date
  if (meetingDay && (meetingDay < today || meetingDay > promotion.validUntil)) {
    return `모임 일자는 홍보 유효기간(${today}~${promotion.validUntil}, 한국 시간) 안이어야 해요. 일반 모임으로 전환할 수도 있어요.`
  }
  return null
}

/** 사용자 소개에 최신 홍보 조건을 별도 안내로 덧붙입니다. */
export function descriptionWithPromotion(description: string, notice: string): string {
  return [notice.trim(), description.trim()].filter(Boolean).join('\n\n')
}
