import { MENU_CATEGORIES, type Meeting, type MeetingDraft, type MenuCategory, type RestaurantPromotion, type MeetingLocationPin } from '../../types/domain'
import { promotionMeetingRegion, promotionToday } from '../partners/promotionMeeting'
import { sampleRestaurantPrefillById } from '../restaurants/sampleRestaurants'
import { parseMeetingLocationPin } from './meetingLocationPin'
import { findRegionByCode, findRegionByName } from '../regions/regionCatalog'

/** 모집글 폼 입력 상태 (제출 시 MeetingDraft 도메인 타입으로 변환) */
export interface MeetingFormValues {
  title: string
  menuCategory: string
  menuName: string
  regionCode: string
  region: string
  place: string
  maxParticipants: string
  estimatedCost: string
  date: string
  time: string
  description: string
}

export type MeetingFormField = Exclude<keyof MeetingFormValues, 'regionCode'>
export type MeetingFormErrors = Partial<Record<MeetingFormField, string>>

export const TITLE_MAX = 80
export const MENU_NAME_MAX = 60
export const DESCRIPTION_MAX = 1000
export const LOCATION_MAX = 120
export const PARTICIPANTS_MIN = 2
export const PARTICIPANTS_MAX = 10
export const COST_MAX = 1_000_000
export const LOCATION_SEPARATOR = ' · '

/** 카카오 지도 검색 응답과 분리된 사용자의 공개 장소 문구만 관리합니다. */
export function meetingLocationText(values: Pick<MeetingFormValues, 'region' | 'place'>): string {
  return [values.region.trim(), values.place.trim()].filter(Boolean).join(LOCATION_SEPARATOR)
}

export function canSetMeetingLocationPin(values: Pick<MeetingFormValues, 'region' | 'place'>): boolean {
  return Boolean(values.region.trim() && !values.region.includes('·')
    && Array.from(meetingLocationText(values)).length <= LOCATION_MAX)
}

export { sameMeetingLocationPin as isSameMeetingLocationPin } from './meetingLocationPin'

/** 기존 문구에 대해 직접 지정하거나 명시적으로 연결한 핀만 저장합니다. */
export function meetingLocationPinForValues(values: MeetingFormValues, pin: unknown): MeetingLocationPin | null {
  return canSetMeetingLocationPin(values) ? parseMeetingLocationPin(pin) : null
}

/** URL은 핀이 아니라 독립적으로 확인할 후보 장소 ID를 전달할 수 있습니다. */
export function restaurantPlaceIdFromSearchParams(params: URLSearchParams): string | undefined {
  const id = params.get('placeId')?.trim()
  return id && /^\d{1,64}$/.test(id) ? id : undefined
}

/** 포커스 이동 및 오류 요약 표시에 사용하는 필드 순서 */
export const FIELD_ORDER: { field: MeetingFormField; id: string; label: string }[] = [
  { field: 'title', id: 'meeting-title', label: '모임 제목' },
  { field: 'menuCategory', id: 'meeting-menu', label: '메뉴 분류' },
  { field: 'menuName', id: 'meeting-menu-name', label: '메뉴 이름' },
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
  menuName: '',
  regionCode: '',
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

/** A selection is accepted by ID only, with its exact catalog name. */
export function selectedMeetingRegion(values: Pick<MeetingFormValues, 'regionCode' | 'region'>) {
  const region = findRegionByCode(values.regionCode ?? '')
  return region?.name === values.region ? region : null
}

export function meetingRegionFields(text: string) {
  const selected = findRegionByName(text)
  return { region: selected?.name ?? '', regionCode: selected?.code ?? '' }
}

/** Unknown legacy records stay readable and may be saved unchanged, never guessed. */
export function unchangedLegacyLocation(values: Pick<MeetingFormValues, 'regionCode' | 'region' | 'place'>, original?: string) {
  if (!original || values.regionCode) return false
  const old = splitLocation(original)
  return old.region === values.region && old.place === values.place
}

export function valuesFromMeeting(meeting: Meeting): MeetingFormValues {
  const meetAt = new Date(meeting.meetAt)
  const selected = meeting.regionCode ? findRegionByCode(meeting.regionCode) : null
  const { region, place } = selected && selected.name === meeting.location
    ? { region: selected.name, place: '' } : splitLocation(meeting.location)
  const known = selected && (!meeting.regionCode || selected.name === region) ? selected : null
  return {
    title: meeting.title,
    menuCategory: meeting.menuCategory,
    menuName: meeting.menuName ?? '',
    region: known?.name ?? region,
    regionCode: known?.code ?? '',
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

export function valuesToDraft(
  values: MeetingFormValues,
  locationPin: MeetingLocationPin | null = null,
  legacyLocation?: string,
): MeetingDraft {
  const selected = selectedMeetingRegion(values)
  const legacy = unchangedLegacyLocation(values, legacyLocation)
  if (!selected && !legacy) throw new Error('공식 지역 목록에서 지역을 선택해 주세요.')
  return {
    title: values.title.trim(),
    menuCategory: values.menuCategory as MenuCategory,
    menuName: values.menuName.trim() || null,
    ...(selected ? { regionCode: selected.code } : {}),
    location: legacy ? legacyLocation! : meetingLocationText(values),
    locationPin: meetingLocationPinForValues(values, locationPin),
    meetAt: new Date(`${values.date}T${values.time}`).toISOString(),
    maxParticipants: Number(values.maxParticipants),
    description: values.description.trim(),
    estimatedCost: values.estimatedCost.trim() ? Number(values.estimatedCost) : null,
  }
}

/** 폼 입력값 유효성 검증 (수정 모드에서는 확정 인원 + 호스트를 최소 정원으로 반영) */
export function validateMeetingForm(
  values: MeetingFormValues,
  options: { now?: Date; minParticipants?: number; locationPin?: MeetingLocationPin | null; legacyLocation?: string } = {},
): MeetingFormErrors {
  const now = options.now ?? new Date()
  const errors: MeetingFormErrors = {}

  const title = values.title.trim()
  if (!title) errors.title = '모임 제목을 입력해 주세요.'
  else if (title.length > TITLE_MAX) errors.title = `모임 제목은 ${TITLE_MAX}자 이내로 입력해 주세요.`

  if (!isMenuCategory(values.menuCategory)) errors.menuCategory = '메뉴를 선택해 주세요.'
  if (values.menuName && Array.from(values.menuName.trim()).length > MENU_NAME_MAX) errors.menuName = `메뉴 이름은 ${MENU_NAME_MAX}자 이내로 입력해 주세요.`
  else if (Array.from(values.menuName ?? '').some(c => { const n = c.codePointAt(0)!; return n < 32 || (n >= 127 && n < 160) })) errors.menuName = '메뉴 이름에 줄바꿈이나 제어 문자를 넣을 수 없어요.'
  const legacy = unchangedLegacyLocation(values, options.legacyLocation)
  if (!selectedMeetingRegion(values) && !legacy) errors.region = '공식 지역 목록에서 지역을 선택해 주세요.'
  if (!legacy && Array.from(meetingLocationText(values)).length > LOCATION_MAX) {
    errors.place = `지역과 장소를 합해 ${LOCATION_MAX}자 이내로 입력해 주세요.`
  } else if (options.locationPin && !meetingLocationPinForValues(values, options.locationPin)) {
    errors.place = '지도 위치를 다시 선택하거나 지도 연결을 해제해 주세요.'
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

const FORM_GROUPS: { id: string; label: string; fields: readonly MeetingFormField[] }[] = [
  { id: 'intro', label: '모임 소개', fields: ['title', 'menuCategory', 'menuName', 'description'] },
  { id: 'when', label: '일시 및 장소', fields: ['region', 'place', 'date', 'time'] },
  { id: 'people', label: '인원 및 비용', fields: ['maxParticipants', 'estimatedCost'] },
]

/** 서버 처리나 홍보 보장을 뜻하지 않으며, 실제 클라이언트 입력 검사만 요약합니다. */
export function meetingFormProgress(errors: MeetingFormErrors) {
  return FORM_GROUPS.map(({ id, label, fields }) => ({ id, label, ready: fields.every((field) => !errors[field]) }))
}

export function isSameValues(a: MeetingFormValues, b: MeetingFormValues): boolean {
  return (Object.keys(a) as (keyof MeetingFormValues)[]).every((key) => a[key] === b[key])
}

export type MeetingPrefillSource = 'restaurant' | 'partner' | 'recommend'

export interface MeetingPrefill {
  source: MeetingPrefillSource
  values: MeetingFormValues
  /** 링크의 ID는 조회 단서일 뿐 혜택이나 조건에 대한 인증이 아닙니다. */
  promotionId?: string
  /** 장소 링크 후보. URL에 있다는 이유로 지도 위치를 확정하거나 저장하지 않습니다. */
  restaurantPlaceId?: string
  /** 앱 자체 샘플의 ID. 실제 매장/좌표가 아닙니다. */
  sampleId?: string
  /** Stable pre-009 scope preserves old v2 recommendation/promotion drafts. */
  legacyValues?: Omit<MeetingFormValues, 'menuName' | 'regionCode'>
}

export function normalizeMeetingRegion(region: string): string {
  const clean = region.trim().replace(/·/g, ' ').replace(/\s+/g, ' ').trim()
  return findRegionByName(clean)?.name ?? clean
}

/** 쿼리의 순서/인코딩에 좌우되지 않는 초안 범위. 같은 홍보 ID는 최신 링크에서도 초안을 복원합니다. */
export function meetingPrefillIdentity(prefill: MeetingPrefill | null): string {
  if (!prefill) return ''
  if (prefill.source === 'partner' && prefill.promotionId) {
    return JSON.stringify(['partner', prefill.promotionId])
  }
  if (prefill.source === 'restaurant' && prefill.restaurantPlaceId) {
    return JSON.stringify(['restaurant', 'place', prefill.restaurantPlaceId])
  }
  if (prefill.source === 'restaurant' && prefill.sampleId) {
    return JSON.stringify(['restaurant', 'sample', prefill.sampleId])
  }
  const { menuName: _menuName, regionCode: _code, ...legacyValues } = prefill.values
  void _menuName; void _code
  return JSON.stringify([prefill.source, prefill.legacyValues ?? legacyValues])
}

/**
 * Phase 2 연동 쿼리를 폼 값으로 파싱합니다. 홍보 링크의 note/title은 혜택
 * 확정 문구로 복사하지 않으며 서버에서 현재 홍보 조건을 별도로 확인합니다.
 */
export function prefillFromSearchParams(
  params: URLSearchParams,
  options: { allowSample?: boolean } = {},
): MeetingPrefill | null {
  const rawFrom = params.get('from')?.trim()
  if (rawFrom === 'restaurant') {
    const restaurantPlaceId = restaurantPlaceIdFromSearchParams(params)
    if (restaurantPlaceId) {
      // 로컬 API 응답(name/address/category/coordinates 등)은 URL/초안/DB에 가져오지 않습니다.
      return { source: 'restaurant', restaurantPlaceId, values: { ...EMPTY_VALUES } }
    }
    // Real service must not load a static demo fixture even through a forged URL.
    if (!options.allowSample) return null
    const sampleId = params.get('sampleId')?.trim() ?? ''
    const sample = sampleId ? sampleRestaurantPrefillById(sampleId) : null
    if (!sample) return null // 이전 실시간 검색 프리필 링크의 응답 데이터도 재사용하지 않습니다.
    const region = normalizeMeetingRegion(sample.region)
    const fullPlace = `${sample.name} (${sample.roadAddress})`
    const place = Array.from(region + LOCATION_SEPARATOR + fullPlace).length <= LOCATION_MAX
      ? fullPlace
      : sample.name
    return {
      source: 'restaurant',
      sampleId,
      values: {
        ...EMPTY_VALUES,
        title: `${sample.name} 함께 갈 분`.slice(0, TITLE_MAX),
        menuCategory: sample.category,
        ...meetingRegionFields(region),
        place,
        description: '샘플 맛집 정보입니다. 실제 식당 및 약속 장소는 직접 확인해 주세요.',
      },
    }
  }
  if (rawFrom !== 'partner' && rawFrom !== 'recommend') return null
  const rawTitle = params.get('title')?.trim() ?? ''
  const rawMenu = params.get('menu')?.trim() ?? ''
  const rawRegion = (params.get('region') ?? '').trim().replace(/·/g, ' ').replace(/\s+/g, ' ').trim()
  const rawPlace = params.get('place')?.trim() ?? ''
  const rawNote = params.get('note')?.trim() ?? ''
  const rawMin = params.get('min')?.trim() ?? ''
  const source = rawFrom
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

  const values = {
    ...EMPTY_VALUES,
    title: title.slice(0, TITLE_MAX),
    menuCategory,
    ...meetingRegionFields(rawRegion),
    place: rawPlace,
    maxParticipants,
    description: source === 'partner' ? '' : rawNote.slice(0, DESCRIPTION_MAX),
  }
  const { menuName: _menuName, regionCode: _code, ...legacyValues } = { ...values, region: rawRegion }
  void _menuName; void _code
  return {
    source,
    ...(promotionId ? { promotionId } : {}),
    values,
    legacyValues,
  }
}

/**
 * 현재 URL을 필요한 자체 작성 정보/후보 ID만 남긴 안전한 쿼리로 바꿉니다.
 * 이전 맛집 링크의 Local API 응답은 로그인 복귀 경로에도 복제하지 않습니다.
 */
export function canonicalMeetingSearch(params: URLSearchParams, prefill: MeetingPrefill | null): string {
  const editId = params.get('edit')?.trim()
  const clean = new URLSearchParams()
  if (editId) clean.set('edit', editId)
  else if (prefill) {
    clean.set('from', prefill.source)
    if (prefill.source === 'restaurant') {
      if (prefill.restaurantPlaceId) clean.set('placeId', prefill.restaurantPlaceId)
      else if (prefill.sampleId) clean.set('sampleId', prefill.sampleId)
    } else {
      const fields = prefill.source === 'partner'
        ? ['title', 'menu', 'region', 'place', 'min']
        : ['title', 'menu', 'region', 'place', 'note', 'min']
      if (prefill.promotionId) clean.set('promotion', prefill.promotionId)
      for (const field of fields) {
        const value = params.get(field)?.trim()
        if (value) clean.set(field, value)
      }
    }
  }
  const query = clean.toString()
  return query ? `?${query}` : ''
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
  const officialRegion = promotionMeetingRegion(promotion)
  if (!officialRegion) return '홍보에 등록된 공식 지역을 확인하지 못했어요. 일반 모임으로 전환해 주세요.'
  if (
    selectedMeetingRegion(values)?.name !== officialRegion ||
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
