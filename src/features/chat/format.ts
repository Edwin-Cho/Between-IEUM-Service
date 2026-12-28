import type { MeetingStatus, ParticipantStatus } from '../../types/domain'
import type { BadgeVariant } from '../../components/ui'

const dateFormatter = new Intl.DateTimeFormat('ko-KR', { month: '2-digit', day: '2-digit' })
const weekdayFormatter = new Intl.DateTimeFormat('ko-KR', { weekday: 'short' })
const timeFormatter = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** 시:분 — 예) 18:12 */
export function formatTime(iso: string): string {
  return timeFormatter.format(new Date(iso))
}

/** 월.일 (요일) 시:분 — 예) 12.23 (수) 19:00 */
export function formatMeetingDateTime(iso: string): string {
  const date = new Date(iso)
  const parts = dateFormatter.formatToParts(date)
  const month = parts.find((p) => p.type === 'month')?.value ?? ''
  const day = parts.find((p) => p.type === 'day')?.value ?? ''
  return `${month}.${day} (${weekdayFormatter.format(date)}) ${formatTime(iso)}`
}

/** 월.일 시:분 — 예) 12.23 19:00 (목록 오른쪽 짧은 일시) */
export function formatShortDateTime(iso: string): string {
  const date = new Date(iso)
  return `${date.getMonth() + 1}.${date.getDate()} ${formatTime(iso)}`
}

const fullDateFormatter = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'full' })

/** 연월일 요일 — 예) 2026년 12월 22일 화요일 */
export function formatFullDate(value: Date | string | number): string {
  return fullDateFormatter.format(new Date(value))
}

/** 이름·제목의 첫 글자 (아바타 원) — 비어 있으면 "?" */
export function initialOf(text: string): string {
  return Array.from(text.trim())[0] ?? '?'
}

/** 로컬 날짜 YYYY-MM-DD — 채팅에서 날짜가 바뀌는지 비교하고 <time dateTime> 에 씀 */
export function dayKey(iso: string): string {
  const date = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 채팅 날짜 구분선 — 예) 12월 18일 (금) */
export function formatChatDay(iso: string): string {
  const date = new Date(iso)
  return `${date.getMonth() + 1}월 ${date.getDate()}일 (${weekdayFormatter.format(date)})`
}

/** 지역 = "<지역> · <장소>" 면 " · " 앞부분 (예: "성수 · 연무장길 식당" → "성수"), 아니면 앞 두 단어 (예: "서울 성수 성수역 2번 출구" → "서울 성수") */
export function regionOf(location: string): string {
  const separator = location.indexOf(' · ')
  if (separator >= 0) return location.slice(0, separator).trim()
  return location.trim().split(/\s+/).slice(0, 2).join(' ')
}

export const PARTICIPANT_BADGE: Record<ParticipantStatus, { label: string; variant: BadgeVariant }> = {
  PENDING: { label: '승인 대기', variant: 'pending' },
  CONFIRMED: { label: '참여 확정', variant: 'confirmed' },
  CANCELLED: { label: '취소됨', variant: 'closed' },
}

export const MEETING_BADGE: Record<MeetingStatus, { label: string; variant: BadgeVariant }> = {
  OPEN: { label: '모집 중', variant: 'open' },
  FULL: { label: '정원 마감', variant: 'full' },
  CLOSED: { label: '모집 종료', variant: 'closed' },
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}
