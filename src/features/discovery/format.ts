import type { BadgeVariant } from '../../components/ui'
import type { MeetingStatus } from '../../types/domain'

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
  if (at >= 0) return location.slice(0, at).trim()
  return location.trim().split(/\s+/).slice(0, 2).join(' ')
}

/** 지역 뒤의 장소 (없으면 전체 location) */
export function placeOf(location: string): string {
  const at = location.indexOf(REGION_SEPARATOR)
  if (at >= 0) return location.slice(at + REGION_SEPARATOR.length).trim() || location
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

/** 로컬 시간 기준 YYYY-MM-DD */
export function toDateKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 잘못된 공유 링크의 2월 31일 등이 다른 날로 표시되지 않게 합니다. */
export function validDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  return toDateKey(new Date(year, month - 1, day)) === value
}

/** 오늘, 내일, 이후 5일 */
export function buildDateOptions(now: Date = new Date()): { value: string; label: string }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)
    const label = i === 0 ? '오늘' : i === 1 ? '내일' : formatDay(d)
    return { value: toDateKey(d), label }
  })
}
