/**
 * 브라우저 로컬 저장소 기반 부가 프로필 설정(연락처·알림 설정·평균 도착 지표).
 * 서버 스키마에 포함되지 않은 개인 기기 설정을 localStorage에 분리 저장합니다.
 */
import { dataSourceMode } from '../../../services'

// 실데이터 및 연결 설정 오류 화면에는 예시 데이터를 섞지 않습니다.
export const SHOW_DEMO_DATA = dataSourceMode === 'mock'

export const DEMO_NOTE = '이 기기 브라우저에만 저장돼요'

export const NOTIFY_OPTIONS = [
  { value: 'meetings-comments', label: '새 모임 공고와 댓글만 받기' },
  { value: 'all', label: '모든 알림 받기' },
  { value: 'off', label: '알림 끄기' },
] as const

export type NotifySetting = (typeof NOTIFY_OPTIONS)[number]['value']

export interface DemoProfile {
  phone: string
  notify: NotifySetting
}

/** 일반 번호(010-1234-5678)와 마스킹 번호(010-****-4183) 모두 허용 */
const PHONE_PATTERN = /^01[016789]-[\d*]{3,4}-\d{4}$/

export function phoneError(phone: string): string | undefined {
  if (!PHONE_PATTERN.test(phone.trim())) return '휴대폰 번호 형식이 올바르지 않아요. 예: 010-1234-5678'
  return undefined
}

function hashUserId(text: string) {
  let value = 0
  for (let i = 0; i < text.length; i++) value = (value * 31 + text.charCodeAt(i)) >>> 0
  return value
}

function createDefaultProfile(userId: string): DemoProfile {
  const seed = hashUserId(userId)
  return {
    phone: `010-****-${String(seed % 10000).padStart(4, '0')}`,
    notify: NOTIFY_OPTIONS[seed % NOTIFY_OPTIONS.length].value,
  }
}

const getStorageKey = (userId: string) => `ieum.demo.profile.${userId}`

export function loadDemoProfile(userId: string): DemoProfile {
  const fallback = createDefaultProfile(userId)
  try {
    const raw = localStorage.getItem(getStorageKey(userId))
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<DemoProfile>
    return {
      phone: typeof parsed.phone === 'string' ? parsed.phone : fallback.phone,
      notify: NOTIFY_OPTIONS.some((option) => option.value === parsed.notify)
        ? (parsed.notify as NotifySetting)
        : fallback.notify,
    }
  } catch {
    return fallback
  }
}

export function saveDemoProfile(userId: string, profile: DemoProfile) {
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(profile))
  } catch {
    // 스토리지 접근이 제한된 환경에서는 현재 세션 상태만 유지
  }
}

export function demoArrival(userId: string) {
  const seed = hashUserId(`${userId}:arrival`)
  return { minutes: (seed % 8) + 1, unit: seed % 3 === 0 ? '분 늦음' : '분 일찍' }
}
