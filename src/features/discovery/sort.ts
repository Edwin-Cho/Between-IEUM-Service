import type { Meeting } from '../../types/domain'

/**
 * 피드 정렬 순서:
 *   0) 모집 중(OPEN) + 아직 오지 않은 일정 — 가까운 일정 먼저
 *   1) 정원 마감(FULL)
 *   2) 모집 중이지만 일정이 지난 모임
 *   3) 모집 종료(CLOSED)
 * 같은 묶음 안에서는 meetAt 오름차순.
 */
function rankOf(meeting: Meeting, now: number): number {
  if (meeting.status === 'CLOSED') return 3
  if (meeting.status === 'FULL') return 1
  return new Date(meeting.meetAt).getTime() <= now ? 2 : 0
}

export function compareMeetings(a: Meeting, b: Meeting, now: Date = new Date()): number {
  const t = now.getTime()
  const rank = rankOf(a, t) - rankOf(b, t)
  if (rank !== 0) return rank
  return new Date(a.meetAt).getTime() - new Date(b.meetAt).getTime()
}

/** 원본은 바꾸지 않고 정렬된 새 배열을 돌려줌 */
export function sortMeetings(meetings: readonly Meeting[], now: Date = new Date()): Meeting[] {
  return [...meetings].sort((a, b) => compareMeetings(a, b, now))
}
