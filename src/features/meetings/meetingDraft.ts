import type { MeetingLocationPin } from '../../types/domain'
import { meetingRegionFields, meetingLocationPinForValues, meetingLocationText, meetingPrefillIdentity, type MeetingFormValues, type MeetingPrefill } from './meetingFormModel'

/** 로그아웃 정책(ieum.draft.* 전체 제거)을 유지하고, 로그인 사용자와 작성 경로별로 격리합니다. */
import { isMenuPhotoMockUrl } from './menuPhotoImage'
import { parseMeetingLocationPin } from './meetingLocationPin'

// Pin-first: while official region selection is pending, retain only a canonical
// independent pin/ID in this user's tab draft. The submit path still validates region.
const draftPin = (values: MeetingFormValues, value: unknown) =>
  !values.region && !values.regionCode ? parseMeetingLocationPin(value) : meetingLocationPinForValues(values, value)

const DRAFT_PREFIX = 'ieum.draft.'

export function meetingDraftKey(userId: string, meetingId?: string, prefill?: MeetingPrefill | null): string {
  const scope = meetingId ? ['edit', meetingId] : prefill ? ['prefill', meetingPrefillIdentity(prefill)] : ['new']
  return `${DRAFT_PREFIX}meeting.v2.${JSON.stringify([userId, ...scope])}`
}

/** Phase 1 일반 작성/수정 초안은 소유자 확인 후 같은 경로에서만 이전합니다. */
export function legacyMeetingDraftKey(meetingId?: string): string {
  return meetingId ? `${DRAFT_PREFIX}edit-meeting.${meetingId}` : `${DRAFT_PREFIX}create-meeting`
}

export interface MeetingDraftSnapshot {
  values: MeetingFormValues
  prefillDetached: boolean
  /** undefined = 이전 버전 초안(핀 미지원), null = 사용자가 연결을 해제함. */
  locationPin?: MeetingLocationPin | null
  /** Local sanitized sample only; undefined preserves saved photo, null removes. */
  menuPhotoData?: string | null
}

interface StoredDraft extends MeetingDraftSnapshot {
  userId: string
  /** 사용자가 핀을 지정할 때의 지역/장소 문구. 다르면 핀을 다시 확인해야 합니다. */
  pinLocation?: string
}

function readStored(key: string): Partial<StoredDraft> | null {
  try {
    const raw = sessionStorage.getItem(key)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    return parsed && typeof parsed === 'object' ? parsed as Partial<StoredDraft> : null
  } catch {
    return null
  }
}

/** 현재 사용자와 경로에 해당하는 유효한 초안만 복원합니다. */
export function loadMeetingDraft(
  key: string,
  userId: string,
  base: MeetingFormValues,
  legacyKey?: string,
): MeetingDraftSnapshot | null {
  const stored = readStored(key) ?? (legacyKey ? readStored(legacyKey) : null)
  if (!stored || stored.userId !== userId || typeof stored.values !== 'object' || !stored.values) return null
  const input = stored.values as unknown as Record<string, unknown>
  const values = { ...base }
  for (const field of Object.keys(base) as (keyof MeetingFormValues)[]) {
    if (typeof input[field] !== 'string') {
      // Older v2 drafts have neither a menu detail nor a region code. Retain text.
      if (field === 'menuName' || field === 'regionCode') continue
      return null
    }
    values[field] = input[field]
  }
  const oldPinLocation = meetingLocationText(values)
  if (typeof input.regionCode !== 'string' && (base.regionCode || base.region !== values.region || base.place !== values.place)) {
    const known = meetingRegionFields(values.region)
    if (known.regionCode) Object.assign(values, known)
    else values.regionCode = ''
  }
  const snapshot: MeetingDraftSnapshot = { values, prefillDetached: stored.prefillDetached === true }
  if (stored.menuPhotoData === null || isMenuPhotoMockUrl(stored.menuPhotoData)) snapshot.menuPhotoData = stored.menuPhotoData
  if (Object.hasOwn(stored, 'locationPin')) {
    snapshot.locationPin = (stored.pinLocation === oldPinLocation || stored.pinLocation === meetingLocationText(values))
      ? draftPin(values, stored.locationPin)
      : null
  }
  return snapshot
}

function removeOwnedLegacyDraft(legacyKey: string | undefined, userId: string) {
  if (legacyKey && readStored(legacyKey)?.userId === userId) sessionStorage.removeItem(legacyKey)
}

export function saveMeetingDraft(
  key: string, userId: string, snapshot: MeetingDraftSnapshot, legacyKey?: string,
) {
  try {
    const stored: StoredDraft = { userId, values: snapshot.values, prefillDetached: snapshot.prefillDetached }
    if (snapshot.menuPhotoData === null || isMenuPhotoMockUrl(snapshot.menuPhotoData)) stored.menuPhotoData = snapshot.menuPhotoData
    if (Object.hasOwn(snapshot, 'locationPin')) {
      stored.locationPin = draftPin(snapshot.values, snapshot.locationPin)
      if (stored.locationPin) stored.pinLocation = meetingLocationText(snapshot.values)
    }
    sessionStorage.setItem(key, JSON.stringify(stored))
    // 새 저장 성공을 확인한 후에만 이전 형식을 제거합니다.
    removeOwnedLegacyDraft(legacyKey, userId)
    return true
  } catch {
    // 저장소가 막혔거나 용량을 넘은 경우 기존 초안은 보존합니다.
    return false
  }
}

export function removeMeetingDraft(key: string, userId: string, legacyKey?: string) {
  try {
    if (readStored(key)?.userId === userId) sessionStorage.removeItem(key)
    removeOwnedLegacyDraft(legacyKey, userId)
  } catch {
    // no-op
  }
}
