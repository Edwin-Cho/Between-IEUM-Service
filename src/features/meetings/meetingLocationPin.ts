import type { MeetingLocationPin } from '../../types/domain'

/**
 * Only independent user-clicked points or Kakao IDs for linking may persist.
 * Search results (coordinates, labels, address, URL and other metadata) must
 * stay transient. A schema validates shape; it cannot prove click provenance.
 */
export function parseMeetingLocationPin(value: unknown): MeetingLocationPin | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const pin = value as Record<string, unknown>
  const exact = (...keys: string[]) =>
    Object.keys(pin).length === keys.length && keys.every((key) => Object.hasOwn(pin, key))
  if (pin.provider !== 'kakao') return null
  if (pin.kind === 'manual-pin' && exact('provider', 'kind', 'lat', 'lng')) {
    if (typeof pin.lat !== 'number' || !Number.isFinite(pin.lat) || pin.lat < -90 || pin.lat > 90 ||
        typeof pin.lng !== 'number' || !Number.isFinite(pin.lng) || pin.lng < -180 || pin.lng > 180) return null
    return { provider: 'kakao', kind: 'manual-pin', lat: pin.lat, lng: pin.lng }
  }
  if (pin.kind === 'place-link' && exact('provider', 'kind', 'placeId')) {
    if (typeof pin.placeId !== 'string' || pin.placeId.length < 1 ||
        pin.placeId.length > 64 || /[^0-9]/.test(pin.placeId)) return null
    return { provider: 'kakao', kind: 'place-link', placeId: pin.placeId }
  }
  return null
}

/** Reject invalid writes; omission and explicit null are handled by the caller. */
export function validateMeetingLocationPin(value: unknown): MeetingLocationPin | null {
  if (value == null) return null
  const result = parseMeetingLocationPin(value)
  if (!result) throw new Error('저장할 지도 위치 정보가 올바르지 않아요.')
  return result
}

/** Value equality, independent of JSON key order; mirrors PostgreSQL JSONB equality. */
export function sameMeetingLocationPin(a: MeetingLocationPin | null, b: MeetingLocationPin | null): boolean {
  if (!a || !b) return a === b
  if (a.kind === 'manual-pin' && b.kind === 'manual-pin') return a.lat === b.lat && a.lng === b.lng
  if (a.kind === 'place-link' && b.kind === 'place-link') return a.placeId === b.placeId
  return false
}
