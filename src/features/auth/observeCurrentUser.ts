import type { AuthRepository } from '../../services/types'
import type { AuthUser } from '../../types/domain'

/** 초기 조회보다 먼저 도착한 인증 변경 이벤트를 우선합니다. */
export function observeCurrentUser(
  auth: Pick<AuthRepository, 'getCurrentUser' | 'onAuthChange'>,
  onUser: (user: AuthUser | null) => void,
): () => void {
  let active = true
  let receivedAuthEvent = false
  const unsubscribe = auth.onAuthChange((user) => {
    if (!active) return
    receivedAuthEvent = true
    onUser(user)
  })

  void auth.getCurrentUser().then(
    (user) => {
      if (active && !receivedAuthEvent) onUser(user)
    },
    () => {
      if (active && !receivedAuthEvent) onUser(null)
    },
  )

  return () => {
    active = false
    unsubscribe()
  }
}
