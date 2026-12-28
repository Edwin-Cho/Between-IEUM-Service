import type { AnalyticsEventName, AnalyticsSummary, Meeting } from '../../types/domain'

/** 비율(%) — 분모가 0 이면 null */
export function rate(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null
  return (numerator / denominator) * 100
}

/** 소수점 한 자리 % — null 이면 "—" */
export function formatRate(value: number | null): string {
  return value === null ? '—' : `${value.toFixed(1)}%`
}

/** 매칭 채팅 활성률 — 확정 모임 중 채팅이 1건 이상 있는 모임 비율. 예전 응답(필드 없음)은 0, 분모 0 이면 0% */
export function chatActivation(summary: Partial<Pick<AnalyticsSummary, 'confirmedMatches' | 'chattedConfirmedMatches'>>): {
  confirmed: number
  chatted: number
  rate: number
} {
  const confirmed = summary.confirmedMatches ?? 0
  const chatted = summary.chattedConfirmedMatches ?? 0
  return { confirmed, chatted, rate: rate(chatted, confirmed) ?? 0 }
}

/** 매칭 성사율 — 전체 모임 중 확정 매칭(CONFIRMED 참여)이 1건 이상 생긴 모임 비율. 분모 0 이면 rate null */
export function matchSuccess(summary: Partial<Pick<AnalyticsSummary, 'totalMeetings' | 'confirmedMatches'>>): {
  meetings: number
  matched: number
  rate: number | null
} {
  const meetings = summary.totalMeetings ?? 0
  const matched = summary.confirmedMatches ?? 0
  return { meetings, matched, rate: rate(matched, meetings) }
}

export const FUNNEL_DEFINITION: { event: AnalyticsEventName; label: string }[] = [
  { event: 'page_view', label: '방문' },
  { event: 'filter_applied', label: '필터' },
  { event: 'meeting_viewed', label: '상세' },
  { event: 'join_requested', label: '신청' },
  { event: 'chat_message_sent', label: '채팅' },
]

export interface FunnelStep {
  event: AnalyticsEventName
  label: string
  /** 이벤트 건수 (한 세션이 여러 번 남기면 여러 건) — 참고용, 전환율 계산에 쓰지 않음 */
  count: number
  /** 이 단계 이벤트를 남긴 고유 세션 수 — 세션 집계가 없으면 null */
  sessions: number | null
  /** 직전 단계 대비 전환율(%) = 두 단계를 모두 거친 세션 ÷ 직전 단계 세션 (≤ 100). 첫 단계·분모 0·세션 집계 없음이면 null */
  rateFromPrevious: number | null
  /** 첫 단계 대비 막대 너비(0~100) — 세션 수 기준, 세션 집계가 없으면 이벤트 건수 기준 */
  widthPercent: number
}

/** 세션 집계(funnelSessions)가 깔때기 모든 단계에 대해 있는지 — 예전 RPC 응답이면 빈 배열 */
export function hasSessionFunnel(summary: Pick<AnalyticsSummary, 'funnelSessions'>): boolean {
  const sessions = summary.funnelSessions ?? []
  return FUNNEL_DEFINITION.every(({ event }) => sessions.some((step) => step.event === event))
}

export function funnelSteps(summary: Pick<AnalyticsSummary, 'eventCounts' | 'funnelSessions'>): FunnelStep[] {
  const { eventCounts } = summary
  const bySession = hasSessionFunnel(summary)
    ? new Map(summary.funnelSessions.map((step) => [step.event as AnalyticsEventName, step]))
    : null
  const firstEvent = FUNNEL_DEFINITION[0].event
  const firstSize = bySession ? (bySession.get(firstEvent)?.sessions ?? 0) : (eventCounts[firstEvent] ?? 0)

  return FUNNEL_DEFINITION.map(({ event, label }, index) => {
    const count = eventCounts[event] ?? 0
    const session = bySession?.get(event) ?? null
    const previous = index > 0 ? (bySession?.get(FUNNEL_DEFINITION[index - 1].event) ?? null) : null
    const conversion = session && previous ? rate(session.fromPrevious, previous.sessions) : null
    const size = bySession ? (session?.sessions ?? 0) : count
    return {
      event,
      label,
      count,
      sessions: session ? session.sessions : null,
      // 데이터가 어긋나도 100% 를 넘기지 않음
      rateFromPrevious: conversion === null ? null : Math.min(100, conversion),
      widthPercent: firstSize > 0 ? Math.min(100, (size / firstSize) * 100) : 0,
    }
  })
}

/** 직전 대비 전환율이 가장 낮은 단계 — 예) { from: '상세', to: '신청', event: 'join_requested' }. 세션 집계가 없으면 null */
export function weakestStep(
  steps: FunnelStep[],
): { from: string; to: string; event: AnalyticsEventName; rate: number } | null {
  let weakest: { from: string; to: string; event: AnalyticsEventName; rate: number } | null = null
  for (let index = 1; index < steps.length; index += 1) {
    const value = steps[index].rateFromPrevious
    if (value !== null && (weakest === null || value < weakest.rate)) {
      weakest = { from: steps[index - 1].label, to: steps[index].label, event: steps[index].event, rate: value }
    }
  }
  return weakest
}

/** 상세 → 신청 전환율(세션 기준) — 세션 집계가 없으면 null */
export function detailToJoinRate(steps: FunnelStep[]): number | null {
  return steps.find((step) => step.event === 'join_requested')?.rateFromPrevious ?? null
}

/** 지역 = "<지역> · <장소>" 면 " · " 앞부분, 아니면 location 의 앞 두 단어 */
export function regionOf(location: string): string {
  const separator = location.indexOf(' · ')
  if (separator >= 0) return location.slice(0, separator).trim()
  return location.trim().split(/\s+/).slice(0, 2).join(' ')
}

/** 지역별 모임 수 상위 n개 (같으면 이름순) */
export function regionCounts(meetings: Pick<Meeting, 'location'>[], limit = 3): { region: string; count: number }[] {
  const counts = new Map<string, number>()
  meetings.forEach((m) => {
    const region = regionOf(m.location)
    if (region) counts.set(region, (counts.get(region) ?? 0) + 1)
  })
  return Array.from(counts, ([region, count]) => ({ region, count }))
    .sort((a, b) => b.count - a.count || a.region.localeCompare(b.region, 'ko'))
    .slice(0, limit)
}

export type SeatLevel = 'low' | 'mid' | 'high'

/**
 * 정원 남은 모임 — 모집 중(OPEN)이고 아직 열리지 않은 모임을 가까운 순으로 limit 개.
 * 남은 자리 = 정원 − (확정 참여자 + 호스트). 정원(maxParticipants)은 호스트 포함, confirmedCount 는 호스트 제외
 */
export function openSeatMeetings(
  meetings: Meeting[],
  now: number,
  limit = 6,
): { meeting: Meeting; remaining: number; total: number; ratio: number; level: SeatLevel }[] {
  return meetings
    .filter((m) => m.status === 'OPEN' && Date.parse(m.meetAt) >= now)
    .sort((a, b) => Date.parse(a.meetAt) - Date.parse(b.meetAt))
    .slice(0, limit)
    .map((meeting) => {
      const total = Math.max(1, meeting.maxParticipants)
      const remaining = Math.max(0, total - (meeting.confirmedCount + 1))
      const ratio = remaining / total
      const level: SeatLevel = ratio <= 0.25 ? 'low' : ratio <= 0.5 ? 'mid' : 'high'
      return { meeting, remaining, total, ratio, level }
    })
}
