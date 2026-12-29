import type { Meeting, MeetingStatus } from '../../types/domain'

/** Status filters, summary and visible cards agree about elapsed time and the host's seat. */
export function feedStatus(m: Pick<Meeting, 'status' | 'meetAt' | 'confirmedCount' | 'maxParticipants'>, now: number): MeetingStatus {
  if (Date.parse(m.meetAt) <= now) return 'CLOSED'
  if (m.status === 'OPEN' && m.confirmedCount + 1 >= m.maxParticipants) return 'FULL'
  return m.status
}
