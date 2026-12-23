import type { MeetingDraft, MeetingParticipant, ParticipantStatus } from '../src/types/domain'
import type { Meal, Request, Snapshot } from './contracts'

// Checks shared by the mock and the server store, so both give the same answer before anything is sent.
// They keep the screens honest. They are not security: a database has to enforce its own rules.

export type ReviewDraft = MeetingDraft & Pick<Meal, 'venue' | 'area'>

export const isActive = (p: MeetingParticipant) => p.status !== 'CANCELLED'
export function seats(m: Meal) { return m.maxParticipants - m.confirmedCount - 1 }

export function current(m: Meal, now: number): Meal {
  const closed = m.status === 'CLOSED' || Date.parse(m.meetAt) <= now
  return { ...m, status: closed ? 'CLOSED' : seats(m) <= 0 ? 'FULL' : 'OPEN' }
}

export function memberOf({ user, requests }: Pick<Snapshot, 'user' | 'requests'>, m: Meal) {
  return !!user && (m.hostId === user || requests.some(p => p.meetingId === m.id && p.userId === user && p.status === 'CONFIRMED'))
}

export function checkDraft(draft: MeetingDraft, count = 0) {
  if (!draft.title.trim() || !draft.location.trim() || !(Date.parse(draft.meetAt) > Date.now()))
    throw Error('제목, 만날 장소와 앞으로의 일시를 확인해 주세요.')
  if (Date.parse(draft.meetAt) > Date.now() + 365 * 864e5) throw Error('1년 안의 일시를 선택해 주세요.')
  if (!Number.isInteger(draft.maxParticipants) || draft.maxParticipants < Math.max(2, count + 1) || draft.maxParticipants > 8)
    throw Error('확정된 인원보다 정원을 줄일 수 없어요.')
  if (draft.estimatedCost != null && (!Number.isSafeInteger(draft.estimatedCost) || draft.estimatedCost < 0))
    throw Error('예상 비용을 확인해 주세요.')
}

export function checkEdit(m: Meal, draft: MeetingDraft) {
  if (m.status === 'CLOSED') throw Error('지난 모임은 수정할 수 없어요.')
  checkDraft(draft, m.confirmedCount)
}

export function checkDecision(m: Meal, p: Request, status: ParticipantStatus) {
  if (m.status === 'CLOSED' || status === 'PENDING' || status === p.status) throw Error('이미 처리했거나 종료된 모임이에요.')
  if (status === 'CONFIRMED' && seats(m) <= 0) throw Error('정원이 가득 찼어요.')
}

export function checkCancel(m: Meal, people: number, reason: string) {
  if (m.status === 'CLOSED') throw Error('이미 종료된 모임이에요.')
  if (people && (!reason.trim() || reason.trim().length > 60)) throw Error('참여자에게 알릴 취소 이유를 적어 주세요.')
}

export function checkMessage(m: Meal, content: string) {
  if (!content.trim() || content.length > 500 || m.status === 'CLOSED') throw Error('메시지와 모임 시간을 확인해 주세요.')
}
