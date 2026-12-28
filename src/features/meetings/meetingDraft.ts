import type { MeetingFormValues } from './meetingFormModel'

/** 로그아웃 시 일괄 삭제되는 sessionStorage 초안 키 접두사 */
const DRAFT_PREFIX = 'ieum.draft.'

export function meetingDraftKey(meetingId?: string): string {
  return meetingId ? `${DRAFT_PREFIX}edit-meeting.${meetingId}` : `${DRAFT_PREFIX}create-meeting`
}

interface StoredDraft {
  userId: string
  values: MeetingFormValues
}

/** 동일 사용자의 유효한 작성 초안이 있을 때만 복원합니다. */
export function loadMeetingDraft(key: string, userId: string, base: MeetingFormValues): MeetingFormValues | null {
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredDraft> | null
    if (!parsed || parsed.userId !== userId || typeof parsed.values !== 'object' || !parsed.values) return null

    const stored = parsed.values as unknown as Record<string, unknown>
    const restored = { ...base }
    for (const field of Object.keys(base) as (keyof MeetingFormValues)[]) {
      if (typeof stored[field] !== 'string') return null
      restored[field] = stored[field]
    }
    return restored
  } catch {
    return null
  }
}

export function saveMeetingDraft(key: string, userId: string, values: MeetingFormValues) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ userId, values } satisfies StoredDraft))
  } catch {
    // 스토리지 용량 부족 또는 접근 차단 시 초안 저장 생략
  }
}

export function removeMeetingDraft(key: string) {
  try {
    sessionStorage.removeItem(key)
  } catch {
    // 무시
  }
}
