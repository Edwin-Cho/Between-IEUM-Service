import { useEffect, useState } from 'react'
import { repositories } from '../../services'
import type { AuthUser } from '../../types/domain'
import { observeCurrentUser } from './observeCurrentUser'

interface CurrentUserState {
  user: AuthUser | null
  loading: boolean
}

/** 모든 화면이 동일한 초기 조회 및 인증 변경 순서 보장을 사용합니다. */
export function useCurrentUser(): CurrentUserState {
  const [state, setState] = useState<CurrentUserState>({ user: null, loading: true })

  useEffect(
    () => observeCurrentUser(repositories.auth, (user) => setState({ user, loading: false })),
    [],
  )

  return state
}
