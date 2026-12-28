/**
 * 팀 과제 시연용 더미 데이터 — 실제 이용 기록이 아님.
 * Mock 모드에서만 표시하고 실제 데이터 모드에서는 항상 숨깁니다.
 *   (표시 줄 찾기: git grep -n DEMO-DUMMY)
 *
 * 담긴 것: 대화방 목록의 "안 읽은 메시지" 숫자 (모임 id 로 정해지는 0~4, 방을 열면 이 탭 동안 0).
 * 지난 방 · 참여 취소 · 승인 대기 방에는 MatchesPage 가 0 을 넘겨 숫자를 그리지 않음.
 */
import { dataSourceMode } from '../../../services'

// 실데이터 및 연결 설정 오류 화면에는 예시 데이터를 섞지 않습니다.
export const SHOW_DEMO_DATA = dataSourceMode === 'mock'

const READ_KEY = (meetingId: string) => `ieum.demo.read.${meetingId}`

/** 모임 id 로 정해지는 0~4 (렌더마다 같은 값) */
function seededCount(meetingId: string): number {
  let hash = 0
  for (const char of meetingId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash % 5
}

function isRead(meetingId: string): boolean {
  try {
    return sessionStorage.getItem(READ_KEY(meetingId)) === '1'
  } catch {
    return false
  }
}

/** 안 읽은 메시지 수 (예시). openId = 지금 열려 있는 방 → 0 */
export function demoUnreadCount(meetingId: string, openId: string | null): number {
  if (!SHOW_DEMO_DATA || meetingId === openId || isRead(meetingId)) return 0
  return seededCount(meetingId)
}

/** 방을 열었을 때 — 이 탭이 닫힐 때까지 읽음으로 둠 */
export function markDemoRead(meetingId: string | null): void {
  if (!SHOW_DEMO_DATA || !meetingId) return
  try {
    sessionStorage.setItem(READ_KEY(meetingId), '1')
  } catch {
    // 저장소를 못 쓰면 열려 있는 동안만 0 (demoUnreadCount 의 openId 검사)
  }
}
