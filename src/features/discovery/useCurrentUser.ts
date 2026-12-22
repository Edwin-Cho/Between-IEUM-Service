import { useEffect, useState } from 'react'
import { repositories } from '../../services'
import type { AuthUser } from '../../types/domain'

/** 현재 로그인 사용자 — ready 가 false 면 아직 확인 중 */
export function useCurrentUser(): { user: AuthUser | null; ready: boolean } {
  const [state, setState] = useState<{ user: AuthUser | null; ready: boolean }>({ user: null, ready: false })

  useEffect(() => {
    let active = true
    let receivedAuthEvent = false
    repositories.auth
      .getCurrentUser()
      .then((user) => active && !receivedAuthEvent && setState({ user, ready: true }))
      .catch(() => active && !receivedAuthEvent && setState({ user: null, ready: true }))
    const unsubscribe = repositories.auth.onAuthChange((user) => {
      receivedAuthEvent = true
      if (active) setState({ user, ready: true })
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  return state
}
