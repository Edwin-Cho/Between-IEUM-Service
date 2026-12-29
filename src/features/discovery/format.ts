import type { BadgeVariant } from '../../components/ui'
import type { MeetingStatus } from '../../types/domain'
import { displayRegionName, findRegionByName } from '../regions/regionCatalog'

export const STATUS_BADGE: Record<MeetingStatus, { variant: BadgeVariant; label: string }> = {
  OPEN: { variant: 'open', label: '모집 중' },
  FULL: { variant: 'full', label: '정원 마감' },
  CLOSED: { variant: 'closed', label: '모집 종료' },
}

export const STATUS_OPTIONS = (Object.keys(STATUS_BADGE) as MeetingStatus[]).map((value) => ({
  value,
  label: STATUS_BADGE[value].label,
}))

const REGION_SEPARATOR = ' · '

/** 지역 = " · " 앞부분 (예: "성수 · 연무장길 식당" → "성수"), 구분자가 없는 기존 데이터는 앞 두 단어 */
export function regionOf(location: string): string {
  const at = location.indexOf(REGION_SEPARATOR)
  const wholeRegion = at < 0 ? findRegionByName(location) : null
  if (wholeRegion) return displayRegionName(wholeRegion.name)
  const label = at >= 0 ? location.slice(0, at).trim() : location.trim().split(/\s+/).slice(0, 2).join(' ')
  return displayRegionName(label)
}

/** 지역 뒤의 장소 (없으면 전체 location) */
export function placeOf(location: string): string {
  const at = location.indexOf(REGION_SEPARATOR)
  if (at >= 0) return location.slice(at + REGION_SEPARATOR.length).trim() || location
  // Optional detail: use the complete official region, not its last word as a fake venue.
  if (findRegionByName(location)) return location
  return location.trim().split(/\s+/).slice(2).join(' ') || location
}

/** 1인 예상 비용: "1인 약 18,000원", 없으면 "미정" */
export function formatCost(cost: number | null | undefined): string {
  return cost == null ? '미정' : `1인 약 ${cost.toLocaleString('ko-KR')}원`
}

function parts(date: Date, options: Intl.DateTimeFormatOptions) {
  const map: Record<string, string> = {}
  for (const p of new Intl.DateTimeFormat('ko-KR', options).formatToParts(date)) map[p.type] = p.value
  return map
}

/** "12.23 (수)" */
export function formatDay(date: Date): string {
  const p = parts(date, { month: 'numeric', day: '2-digit', weekday: 'short' })
  return `${p.month}.${p.day} (${p.weekday})`
}

/** "12.23 (수) 19:00" */
export function formatMeetAt(iso: string): string {
  const date = new Date(iso)
  const p = parts(date, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return `${formatDay(date)} ${p.hour}:${p.minute}`
}

/** "12월 23일 (수) 19:00" */
export function formatMeetAtLong(iso: string): string {
  const date = new Date(iso)
  const p = parts(date, { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return `${p.month}월 ${p.day}일 (${p.weekday}) ${p.hour}:${p.minute}`
}
