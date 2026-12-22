const SESSION_KEY = 'ieum.sessionId'

/** 브라우저 탭 단위 익명 세션 ID (analytics_events.session_id) */
export function getSessionId(): string {
  let id = sessionStorage.getItem(SESSION_KEY)
  if (!id) {
    id = crypto.randomUUID()
    sessionStorage.setItem(SESSION_KEY, id)
  }
  return id
}
