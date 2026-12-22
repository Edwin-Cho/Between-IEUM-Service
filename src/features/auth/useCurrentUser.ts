import { useEffect, useState } from 'react'
import { repositories } from '../../services'
import type { AuthUser } from '../../types/domain'

interface CurrentUserState {
  user: AuthUser | null
  loading: boolean
}

/** 현재 로그인 사용자 정보를 조회하고 인증 상태 변화를 구독합니다. */
export function useCurrentUser(): CurrentUserState {
  const [state, setState] = useState<CurrentUserState>({ user: null, loading: true })

  useEffect(() => {
    let active = true
    repositories.auth
      .getCurrentUser()
      .then((user) => {
        if (active) setState({ user, loading: false })
      })
      .catch(() => {
        if (active) setState({ user: null, loading: false })
      })

    const unsubscribe = repositories.auth.onAuthChange((user) => {
      if (active) setState({ user, loading: false })
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  return state
}
