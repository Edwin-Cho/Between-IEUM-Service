import { useCurrentUser as useAuthCurrentUser } from '../auth/useCurrentUser'

/** 탐색 화면의 기존 ready 인터페이스를 유지합니다. */
export function useCurrentUser() {
  const { user, loading } = useAuthCurrentUser()
  return { user, ready: !loading }
}
